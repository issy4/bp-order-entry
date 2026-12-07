import { notFound } from "next/navigation"
import { authTestConfig } from "@/lib/auth/erp-session"
import { OrderAuthBridge } from "@/components/auth/OrderAuthBridge"

export const dynamic = "force-dynamic"

export default function AuthTestPage() {
  const config = authTestConfig()
  if (!config) notFound()
  return <main className="min-h-screen px-4 py-16"><OrderAuthBridge erpOrigin={config.erpOrigin} /></main>
}
