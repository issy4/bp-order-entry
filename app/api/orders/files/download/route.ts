import { NextRequest } from "next/server"
import { cookies } from "next/headers"
import { createClient } from "@supabase/supabase-js"
import { authTestConfig, ERP_SESSION_COOKIE } from "@/lib/auth/erp-session"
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
    const config = authTestConfig()
    const token = (await cookies()).get(ERP_SESSION_COOKIE)?.value
    if (!config || !token) return readJson({error:"Authentication required"},401)
    const client = createClient(config.supabaseOrigin,config.key,{
      global:{headers:{Authorization:"Bearer "+token}},
      auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false},
    })
    const {data,error} = await client.storage.from("order-files").createSignedUrl(path,60,{download:name})
    if (error || !data?.signedUrl) return readJson({error:"Download unavailable"},503)
    const url = new URL(data.signedUrl)
    if (url.origin !== config.supabaseOrigin || !url.pathname.startsWith("/storage/v1/object/sign/order-files/")) return readJson({error:"Invalid download URL"},503)
    return readJson({url:url.href,expiresIn:60})
  })
}
