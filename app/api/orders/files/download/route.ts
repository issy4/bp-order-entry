import { NextRequest } from "next/server"
import { authorizedRead, readJson } from "@/lib/auth/authorized-read"
import { getFileDownload } from "@/lib/auth/employee-session-db"
import { prepareS3Download } from "@/lib/auth/s3-download-test"

export const dynamic = "force-dynamic"
export const runtime = "nodejs"
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
export async function GET(request: NextRequest) {
  const response = await authorizedRead(request,"file.read",async session => {
    const params = request.nextUrl.searchParams
    const id = params.get("id") ?? "", orderId = params.get("orderId") ?? ""
    if (!UUID.test(id) || !UUID.test(orderId) || params.getAll("id").length !== 1 || params.getAll("orderId").length !== 1 || [...params.keys()].some(k=>k!=="id"&&k!=="orderId")) return readJson({error:"Invalid ID"},400)
    const result = await getFileDownload(session,id)
    if (result.status === "denied") return readJson({error:"Permission denied"},403)
    if (result.status !== "ok") return readJson({error:"Service unavailable"},503)
    if (!result.file) return readJson({error:"File not found"},404)
    const {path,name} = result.file
    const pieces = path.split("/")
    if (pieces.length!==2 || pieces[0]!==orderId || !pieces[1].startsWith(id+".") || typeof name!=="string") return readJson({error:"File not found"},404)
    const s3 = await prepareS3Download(session,path)
    return readJson({path,name,s3})
  })
  response.headers.set("Cache-Control","private, no-store, max-age=0")
  response.headers.set("CDN-Cache-Control","no-store")
  response.headers.set("Vercel-CDN-Cache-Control","no-store")
  return response
}
