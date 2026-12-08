import { notFound } from "next/navigation"
import { authTestConfig } from "@/lib/auth/erp-session"
import { OrderAuthBridge } from "@/components/auth/OrderAuthBridge"
export const dynamic="force-dynamic"
export default function Page(){
 const config=authTestConfig()
 if(!config)notFound()
 return <OrderAuthBridge erpOrigin={config.erpOrigin} view="registration"/>
}
