import { NextRequest } from "next/server"
import { authorizedRead, readJson } from "@/lib/auth/authorized-read"
import { listSalespeople } from "@/lib/auth/employee-session-db"

export const dynamic = "force-dynamic"

export async function GET(request: NextRequest) {
  return authorizedRead(request, "salesperson.read", async session =>
    readJson({ users: await listSalespeople(session) }))
}
