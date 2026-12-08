import { notFound } from "next/navigation"
import { authTestConfig } from "@/lib/auth/erp-session"
import { OrderAuthBridge } from "@/components/auth/OrderAuthBridge"
export const dynamic="force-dynamic"
export default async function Page({params}:{params:Promise<{orderNumber:string}>}){
 const config=authTestConfig()
 const {orderNumber}=await params
 if(!config||!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(orderNumber))notFound()
 return <OrderAuthBridge erpOrigin={config.erpOrigin} view="detail" orderId={orderNumber.toLowerCase()}/>
}
