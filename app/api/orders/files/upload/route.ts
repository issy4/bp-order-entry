import { NextRequest } from "next/server"
import { authTestConfig } from "@/lib/auth/erp-session"
import { authorizedRead, readJson } from "@/lib/auth/authorized-read"
import { reserveFileUpload, finalizeFileUpload } from "@/lib/auth/employee-session-db"

export const dynamic = "force-dynamic"
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const PATH = /^[0-9a-f-]{36}\/[0-9a-f-]{36}\.(pdf|ai|eps|zip|jpg|jpeg|png)$/i
export async function POST(request: NextRequest) {
  const config = authTestConfig()
  if (!config || request.headers.get("origin") !== config.appOrigin) return readJson({error:"Access denied"},403)
  if (request.headers.get("content-type")?.split(";")[0].trim().toLowerCase() !== "application/json") return readJson({error:"Unsupported media type"},415)
  return authorizedRead(request,"file.upload",async session => {
    const raw = await request.text()
    if (raw.length > 4096) return readJson({error:"Request too large"},413)
    let body: Record<string,unknown>
    try { body = JSON.parse(raw) } catch { return readJson({error:"Invalid JSON"},400) }
    if (!body || typeof body !== "object" || Array.isArray(body)) return readJson({error:"Invalid input"},400)
    if (body.action === "reserve" && Object.keys(body).length === 4) {
      const {orderId,name,size} = body
      if (typeof orderId !== "string" || !UUID.test(orderId) || typeof name !== "string" || name.length > 255 ||
          !name.trim() || typeof size !== "number" || !Number.isSafeInteger(size) || size < 1 || size > 50*1024*1024 ||
          !/\.(pdf|ai|eps|zip|jpg|jpeg|png)$/i.test(name)) return readJson({error:"Invalid file"},400)
      const result = await reserveFileUpload(session,orderId,name,size)
      if (result.status === "reserved" && typeof result.id === "string" && UUID.test(result.id) &&
          typeof result.path === "string" && PATH.test(result.path) && result.path.startsWith(orderId+"/")) return readJson({id:result.id,path:result.path},201)
      const status = result.status === "denied" ? 403 : result.status === "invalid" ? 400 : result.status === "limit" ? 429 : 503
      return readJson({error:result.status},status)
    }
    if (body.action === "finalize" && Object.keys(body).length === 2 && typeof body.id === "string" && UUID.test(body.id)) {
      const result = await finalizeFileUpload(session,body.id)
      if (result.status === "finalized" && result.id === body.id) return readJson({success:true,id:result.id})
      const status = result.status === "denied" ? 403 : ["expired","not_uploaded","size_mismatch"].includes(result.status) ? 409 : 503
      return readJson({error:result.status},status)
    }
    return readJson({error:"Invalid action"},400)
  })
}
