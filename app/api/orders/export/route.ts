import { NextRequest, NextResponse } from "next/server"
import { authorizedRead, readJson, noStore } from "@/lib/auth/authorized-read"
import { exportTestOrders } from "@/lib/auth/employee-session-db"

export const dynamic = "force-dynamic"
// Escape CSV delimiters and neutralize spreadsheet formula prefixes.
function cell(value: unknown) {
  let s = value == null ? "" : String(value)
  if (/^[\s\u0000-\u001f]*[=+\-@＝＋－＠]/u.test(s) || /^[\t\r\n]/.test(s)) s = "'" + s
  return '"' + s.replace(/"/g,'""') + '"'
}
export async function GET(request: NextRequest) {
  return authorizedRead(request,"order.export",async session=>{
    const query=(request.nextUrl.searchParams.get("query")??"").trim()
    if(query.length>100)return readJson({error:"Invalid search"},400)
    const rows=await exportTestOrders(session,query)
    if(rows.length>1000)return readJson({error:"検索条件を絞り込んでください（上限1000件）"},422)
    const header=["受注番号","顧客コード","顧客名","品名","営業担当者コード","受注日","案件UUID"]
    const lines=[header.map(cell).join(","),...rows.map(r=>[r.order_number,r.customer_code,r.customer_name,r.product_name,r.sales_user_code,r.order_date,r.id].map(cell).join(","))]
    return new NextResponse("\uFEFF"+lines.join("\r\n")+"\r\n",{headers:{...noStore,"Content-Type":"text/csv; charset=utf-8","Content-Disposition":'attachment; filename="order-test.csv"',"X-Content-Type-Options":"nosniff"}})
  })
}
