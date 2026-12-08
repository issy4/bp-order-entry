import { NextRequest } from "next/server"
import { authorizedRead,readJson } from "@/lib/auth/authorized-read"
import { pageTestOrders } from "@/lib/auth/employee-session-db"
import { parseOrderFilters } from "@/lib/order-filters"
export const dynamic="force-dynamic"
export async function GET(request:NextRequest){
  return authorizedRead(request,"order.read",async session=>{
    const params=Object.fromEntries(request.nextUrl.searchParams)
    const pageRaw=params.page??"1"
    delete params.page
    const filters=parseOrderFilters(params)
    const page=Number(pageRaw)
    if(!filters||!/^\d+$/.test(pageRaw)||!Number.isInteger(page)||page<1||page>5000)return readJson({error:"Invalid filter"},400)
    const result=await pageTestOrders(session,filters,page)
    if(result.status==="denied")return readJson({error:"Permission denied"},403)
    if(result.status!=="ok"||!Array.isArray(result.orders)||!Array.isArray(result.salespeople)||!Number.isSafeInteger(result.total))return readJson({error:"Service unavailable"},503)
    return readJson({orders:result.orders,total:result.total,salespeople:result.salespeople})
  })
}
