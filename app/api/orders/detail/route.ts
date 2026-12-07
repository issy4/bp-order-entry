import { NextRequest } from "next/server"
import { authorizedRead, readJson } from "@/lib/auth/authorized-read"
import { getOrderDetail } from "@/lib/auth/employee-session-db"

export const dynamic = "force-dynamic"
export async function GET(request: NextRequest) {
  return authorizedRead(request, "order.read", async session => {
    const id = request.nextUrl.searchParams.get("id") ?? ""
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id))
      return readJson({ error: "Invalid ID" }, 400)
    const order = await getOrderDetail(session,id)
    return order ? readJson({ order }) : readJson({ error: "Order not found" },404)
  })
}
