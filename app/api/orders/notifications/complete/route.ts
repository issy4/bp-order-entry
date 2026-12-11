import { NextRequest } from "next/server"
import { authTestConfig } from "@/lib/auth/erp-session"
import { authorizedRead, readJson } from "@/lib/auth/authorized-read"
import { completeTestOrderNotification } from "@/lib/auth/employee-session-db"
import { drainNotifications } from "@/lib/notifications/production-worker"
export const dynamic="force-dynamic"
export const runtime="nodejs"
export const maxDuration=60
export async function POST(request:NextRequest){
 const config=authTestConfig()
 if(!config||request.headers.get("origin")!==config.appOrigin||request.headers.get("sec-fetch-site")==="cross-site")return readJson({error:"Access denied"},403)
 if(request.headers.get("content-type")?.split(";")[0].trim().toLowerCase()!=="application/json")return readJson({error:"Unsupported media type"},415)
 return authorizedRead(request,"order.create",async session=>{
  const raw=await request.text()
  if(raw.length>256)return readJson({error:"Request too large"},413)
  let body:unknown
  try{body=JSON.parse(raw)}catch{return readJson({error:"Invalid JSON"},400)}
  if(!body||typeof body!=="object"||Array.isArray(body)||Object.keys(body).length!==1)return readJson({error:"Invalid input"},400)
  const id=(body as Record<string,unknown>).orderId
  if(typeof id!=="string"||!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id))return readJson({error:"Invalid ID"},400)
  const result=await completeTestOrderNotification(session,id)
  if(result.status==="denied")return readJson({error:"Permission denied"},403)
  if(!["awaiting_attachments","pending","sent","needs_review"].includes(result.status))return readJson({error:"Service unavailable"},503)
  if(result.status==="awaiting_attachments"||result.status==="pending")await drainNotifications()
  const latest=await completeTestOrderNotification(session,id)
  return readJson({status:latest.status})
 })
}
