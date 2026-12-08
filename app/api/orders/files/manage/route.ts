import { NextRequest } from "next/server"
import { authTestConfig } from "@/lib/auth/erp-session"
import { authorizedRead, readJson } from "@/lib/auth/authorized-read"
import { changeFileTrash, recoverFileUpload } from "@/lib/auth/employee-session-db"

export const dynamic = "force-dynamic"
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

export async function POST(request: NextRequest) {
  const config = authTestConfig()
  if (!config || request.headers.get("origin") !== config.appOrigin || request.headers.get("sec-fetch-site") === "cross-site")
    return readJson({error:"Access denied"},403)
  if (request.headers.get("content-type")?.split(";")[0].trim().toLowerCase() !== "application/json")
    return readJson({error:"Unsupported media type"},415)
  const raw = await request.text()
  if (raw.length > 4096) return readJson({error:"Request too large"},413)
  let body: unknown
  try { body = JSON.parse(raw) } catch { return readJson({error:"Invalid JSON"},400) }
  if (!body || typeof body !== "object" || Array.isArray(body)) return readJson({error:"Invalid input"},400)
  const {action,orderId,fileId} = body as Record<string,unknown>
  if (Object.keys(body).length!==3 || typeof orderId!=="string" || !UUID.test(orderId) ||
      typeof fileId!=="string" || !UUID.test(fileId) || (action!=="trash" && action!=="restore" && action!=="recover"))
    return readJson({error:"Invalid input"},400)
  return authorizedRead(request,action==="recover"?"file.upload":"file.delete",async session=>{
    const result = action==="recover" ? await recoverFileUpload(session,orderId,fileId) : await changeFileTrash(session,orderId,fileId,action)
    if (result.status==="ok" && result.id===fileId) return readJson({success:true,id:fileId})
    if (result.status==="unchanged") return readJson({success:true,unchanged:true})
    const status=result.status==="denied"?403:result.status==="invalid"?400:
      ["missing","expired","not_uploaded","size_mismatch"].includes(result.status)?409:503
    return readJson({error:result.status},status)
  })
}
