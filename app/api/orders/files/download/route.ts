import { NextRequest } from "next/server"
import { authorizedRead, readJson } from "@/lib/auth/authorized-read"
import { getFileDownload } from "@/lib/auth/employee-session-db"

export const dynamic = "force-dynamic"
export async function GET(request: NextRequest) {
  return authorizedRead(request,"file.read",async session => {
    const id = request.nextUrl.searchParams.get("id") ?? ""
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)) return readJson({error:"Invalid ID"},400)
    const result = await getFileDownload(session,id)
    if (result.status === "denied") return readJson({error:"Permission denied"},403)
    if (result.status !== "ok") return readJson({error:"Service unavailable"},503)
    if (!result.file) return readJson({error:"File not found"},404)
    const {path,name} = result.file
    if (!/^[0-9a-f-]{36}\/[0-9a-f-]{36}\.(pdf|ai|eps|zip|jpg|jpeg|png|xlsx)$/i.test(path) || typeof name !== "string") return readJson({error:"Invalid file"},503)
    if(!path.split("/")[1].toLowerCase().startsWith(id.toLowerCase()+"."))return readJson({error:"Invalid file"},503)
    // The client must use the authenticated Storage endpoint with its live ERP token.
    // Never issue bearer-style signed download URLs.
    return readJson({path,name})
  })
}
