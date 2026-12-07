import { NextRequest } from "next/server"
import { authorizedRead, readJson } from "@/lib/auth/authorized-read"
import { listOrders } from "@/lib/auth/employee-session-db"

export const dynamic = "force-dynamic"

export async function GET(request: NextRequest) {
  return authorizedRead(request, "order.read", async session => {
    const query = (request.nextUrl.searchParams.get("query") ?? "").trim()
    const raw = request.nextUrl.searchParams.get("offset") ?? "0"
    const offset = Number(raw)
    if (query.length > 100 || !/^\d+$/.test(raw) || !Number.isInteger(offset) || offset > 10000)
      return readJson({ error: "Invalid search or offset" }, 400)
    const rows = await listOrders(session, query, offset)
    return readJson({ orders: rows.slice(0, 50), hasMore: rows.length > 50 && offset < 10000 })
  })
}
