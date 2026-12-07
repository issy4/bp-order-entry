import { NextRequest } from "next/server"
import { authorizedRead, readJson } from "@/lib/auth/authorized-read"
import { searchCustomers } from "@/lib/auth/employee-session-db"

export const dynamic = "force-dynamic"

export async function GET(request: NextRequest) {
  return authorizedRead(request, "customer.search", async session => {
    const query = (request.nextUrl.searchParams.get("query") ?? "").trim()
    if (query.length > 100) return readJson({ error: "Invalid search" }, 400)
    if (!query) return readJson({ customers: [] })
    return readJson({ customers: await searchCustomers(session, query) })
  })
}
