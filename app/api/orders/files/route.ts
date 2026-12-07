import { NextRequest } from "next/server"
import { authorizedRead, readJson } from "@/lib/auth/authorized-read"
import { listOrderFiles } from "@/lib/auth/employee-session-db"

export const dynamic = "force-dynamic"
export async function GET(request: NextRequest) {
  return authorizedRead(request,"file.read",async session => {
    const id = request.nextUrl.searchParams.get("orderId") ?? ""
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)) return readJson({error:"Invalid ID"},400)
    const result = await listOrderFiles(session,id)
    if (result.status === "denied") return readJson({error:"Permission denied"},403)
    if (result.status !== "ok" || !Array.isArray(result.files) || !Array.isArray(result.pending)) return readJson({error:"Service unavailable"},503)
    return readJson({ready:result.ready === true,files:result.files,pending:result.pending})
  })
}
