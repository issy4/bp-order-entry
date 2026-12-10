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
    // Exception rows remain visible only after the existing authorized read.
    // Never pass through legacy URLs or storage paths from the file-list result.
    const files = result.files.map(file => {
      const row = file as typeof file & {source_kind?: string; trashed_at?: string|null; can_manage?: boolean}
      const exception = row.source_kind === "preserved_exception"
      return {id:row.id,file_name:row.file_name,file_size:row.file_size,created_at:row.created_at,
        source_kind:row.source_kind,available:!exception&&row.available===true,
        trashed_at:exception?null:row.trashed_at??null,can_manage:!exception&&row.can_manage===true}
    })
    const exceptionIds = new Set(files.filter(file=>file.source_kind==="preserved_exception").map(file=>file.id))
    const pending = result.pending.filter(row=>!exceptionIds.has(row.id)).map(row=>({
      id:row.id,original_name:row.original_name,expected_size:row.expected_size,
      expires_at:row.expires_at,uploaded:row.uploaded===true,
      expired:(row as typeof row & {expired?: boolean}).expired===true,
    }))
    return readJson({ready:result.ready === true,files,pending})
  })
}
