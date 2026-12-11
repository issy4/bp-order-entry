import { NextRequest, NextResponse } from "next/server"
import { createHash, timingSafeEqual } from "node:crypto"
import { drainNotifications } from "@/lib/notifications/production-worker"
export const runtime="nodejs"
export const dynamic="force-dynamic"
export const maxDuration=60
const digest=(s:string)=>createHash("sha256").update(s).digest()
export async function GET(request:NextRequest){
 const secret=process.env.CRON_SECRET
 if(!secret||secret.length<32||!timingSafeEqual(digest(request.headers.get("authorization")??""),digest("Bearer "+secret)))return NextResponse.json({error:"Unauthorized"},{status:401,headers:{"Cache-Control":"no-store"}})
 const result=await drainNotifications()
 return NextResponse.json(result,{status:result.status==="review"?503:200,headers:{"Cache-Control":"no-store"}})
}
