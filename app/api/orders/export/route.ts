import { NextRequest, NextResponse } from "next/server"
import { authorizedRead, readJson, noStore } from "@/lib/auth/authorized-read"
import { exportTestOrders, exportFilteredTestOrders } from "@/lib/auth/employee-session-db"
import { authTestConfig } from "@/lib/auth/erp-session"
import { parseOrderFilters } from "@/lib/order-filters"

export const dynamic = "force-dynamic"
// Escape CSV delimiters and neutralize spreadsheet formula prefixes.
function cell(value: unknown) {
  let s = value == null ? "" : String(value)
  if (/^[\s\u0000-\u001f]*[=+\-@＝＋－＠]/u.test(s) || /^[\t\r\n]/.test(s)) s = "'" + s
  return '"' + s.replace(/"/g,'""') + '"'
}
export async function POST(request: NextRequest) {
  const config=authTestConfig()
  if(!config || request.headers.get("origin")!==config.appOrigin || request.headers.get("sec-fetch-site")==="cross-site")
    return readJson({error:"Access denied"},403)
  if(request.headers.get("content-type")?.split(";")[0].trim().toLowerCase()!=="application/json")
    return readJson({error:"Unsupported media type"},415)
  return authorizedRead(request,"order.export",async session=>{
    const raw=await request.text()
    if(raw.length>4096)return readJson({error:"Request too large"},413)
    let body:unknown
    try{body=JSON.parse(raw)}catch{return readJson({error:"Invalid JSON"},400)}
    if(!body||typeof body!=="object"||Array.isArray(body))
      return readJson({error:"Invalid search"},400)
    const input=body as Record<string,unknown>
    const filters=parseOrderFilters(input)
    const legacy=Object.keys(input).length===1&&typeof input.query==="string"&&input.query.trim().length<=100
    if(!filters&&!legacy)return readJson({error:"Invalid search"},400)
    const rows=filters?await exportFilteredTestOrders(session,filters):await exportTestOrders(session,(input.query as string).trim())
    if(rows.length>5000)return readJson({error:"検索条件を絞り込んでください（上限5,000件）"},422)
    // Keep the existing operational CSV format for the new list.
    const header=filters?["受注番号","顧客名","案件名","担当者コード","担当者名","受注日"]:["受注番号","顧客コード","顧客名","品名","営業担当者コード","受注日","案件UUID"]
    const lines=[header.map(cell).join(","),...rows.map(r=>(filters?
      [r.order_number,r.customer_name,r.product_name,r.sales_user_code,"salesperson_name" in r?r.salesperson_name:"",r.order_date]:
      [r.order_number,r.customer_code,r.customer_name,r.product_name,r.sales_user_code,r.order_date,r.id]).map(cell).join(","))]
    const csv="\uFEFF"+lines.join("\r\n")+"\r\n"
    if(Buffer.byteLength(csv,"utf8")>3*1024*1024)return readJson({error:"CSVサイズが上限を超えています。検索条件を絞り込んでください。"},422)
    return new NextResponse(csv,{headers:{...noStore,"Content-Type":"text/csv; charset=utf-8","Content-Disposition":'attachment; filename="order-test.csv"',"X-Content-Type-Options":"nosniff"}})
  })
}
