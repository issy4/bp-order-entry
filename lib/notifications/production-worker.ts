import "server-only"
import { createHash } from "node:crypto"
import postgres from "postgres"
import nodemailer from "nodemailer"
import type SMTPTransport from "nodemailer/lib/smtp-transport"
import { renderOrderNotice } from "./render-order-notice.mjs"

const REF="pkwajxeegidydalcannz"
const ROLE="order_entry_notify_runtime"
type Channel="google_chat"|"gmail"
type Payload={id:string;orderNumber:string;productName:string;salespersonName:string;files:string[]}
type Claim={id:string;channel:Channel;claim_token:string;lease_until:string;payload:Payload}
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const digest=(v:string)=>createHash("sha256").update(v,"utf8").digest("hex")
const mail=/^[A-Za-z0-9.!#$%&'*+/=?^_`{|}~-]+@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)+$/
let db:ReturnType<typeof postgres>|undefined
function config(){
 if(process.env.ORDER_ENTRY_CUTOVER_ENABLED!=="true"||process.env.ORDER_ENTRY_NOTIFICATIONS_ENABLED!=="true")return null
 const origin=process.env.ORDER_ENTRY_AUTH_SUPABASE_ORIGIN
 const erp=process.env.ORDER_ENTRY_AUTH_ERP_ORIGIN
 const webhook=process.env.ORDER_ENTRY_NOTIFICATION_CHAT_WEBHOOK
 const smtpUser=process.env.ORDER_ENTRY_NOTIFICATION_SMTP_USER
 const smtpPass=process.env.ORDER_ENTRY_NOTIFICATION_SMTP_PASS
 const recipient=process.env.ORDER_ENTRY_NOTIFICATION_GMAIL_TO
 const password=process.env.ORDER_ENTRY_NOTIFICATION_DB_PASSWORD
 const host=process.env.ORDER_ENTRY_AUTH_DB_HOST
 const ca=process.env.ORDER_ENTRY_AUTH_DB_CA
 const from="orders@b-p.co.jp"
 if(origin!=="https://"+REF+".supabase.co"||process.env.NEXT_PUBLIC_SUPABASE_URL!==origin||
 !erp||!/^https:\/\/[a-z0-9][a-z0-9.-]*$/.test(erp)||erp.includes("..")||erp.includes("mqdriven-pro-test")||
 !webhook||webhook.length>2048||!/^https:\/\/chat\.googleapis\.com\/v1\/spaces\/[A-Za-z0-9_-]+\/messages\?key=[A-Za-z0-9_.%-]+&token=[A-Za-z0-9_.%-]+$/.test(webhook)||
 !smtpUser||!mail.test(smtpUser)||!smtpPass||!recipient||recipient.length>254||!mail.test(recipient)||
 !password||!host||!/^aws-\d+-ap-northeast-1\.pooler\.supabase\.com$/.test(host)||!ca?.includes("-----BEGIN CERTIFICATE-----"))throw new Error("notification config unavailable")
 const space=webhook.split("/spaces/")[1].split("/")[0]
 const dest={google_chat:digest(JSON.stringify(["google_chat",webhook])),gmail:digest(JSON.stringify(["gmail","smtp-v1","smtp.gmail.com",465,smtpUser,from,recipient]))}
 if(!db)db=postgres({host,port:6543,database:"postgres",username:ROLE+"."+REF,password,ssl:{ca,rejectUnauthorized:true,servername:host},prepare:false,fetch_types:false,max:2,connect_timeout:5,idle_timeout:10,max_lifetime:60})
 return {db,erp,webhook,space,smtpUser,smtpPass,recipient,from,dest}
}
async function sendOne(c:NonNullable<ReturnType<typeof config>>,channel:Channel){
 const rows=await c.db<{result:Claim|null}[]>`select case when current_user::text=${ROLE} and session_user::text=${ROLE} then order_entry_notifications.claim(${channel},${c.dest[channel]}) else null end as result`
 if(rows.length!==1)throw new Error("claim response")
 const j=rows[0].result
 if(!j)return "idle"
 if(!uuid.test(j.id)||!uuid.test(j.claim_token)||j.channel!==channel||!j.payload||!uuid.test(j.payload.id))throw new Error("claim mismatch")
 let outcome="definitely_not_sent",receipt:string|null=null
 if(Date.parse(j.lease_until)-Date.now()>90000){
  let n:ReturnType<typeof renderOrderNotice>|undefined
  try{n=renderOrderNotice(j.payload,{erpOrigin:c.erp,mode:"production"})}catch{/* invalid input; no send */}
  if(n){
   outcome="unknown"
   try{
    if(channel==="google_chat"){
     const response=await fetch(c.webhook+"&messageReplyOption=REPLY_MESSAGE_FALLBACK_TO_NEW_THREAD",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({...n.chat,thread:{threadKey:"order-"+j.payload.id}}),redirect:"error",cache:"no-store",signal:AbortSignal.timeout(15000)})
     if(response.ok){const body=await response.json();if(typeof body.name==="string"&&body.name.length<=512&&body.name.startsWith("spaces/"+c.space+"/messages/")&&/^spaces\/[A-Za-z0-9_-]+\/messages\/[A-Za-z0-9_.-]+$/.test(body.name)){outcome="success";receipt=body.name}}
    }else{
     const messageId="<"+j.id+"@b-p.co.jp>"
     const t=nodemailer.createTransport({host:"smtp.gmail.com",port:465,secure:true,auth:{user:c.smtpUser,pass:c.smtpPass},tls:{rejectUnauthorized:true,minVersion:"TLSv1.2"},connectionTimeout:10000,greetingTimeout:10000,socketTimeout:15000,logger:false,debug:false} satisfies SMTPTransport.Options)
     try{
      const info=await t.sendMail({from:{name:"受注通知システム",address:c.from},to:c.recipient,subject:n.gmail.subject,text:n.gmail.text,messageId,disableFileAccess:true,disableUrlAccess:true})
      if(info.messageId===messageId&&info.accepted.length===1&&String(info.accepted[0]).toLowerCase()===c.recipient.toLowerCase()&&info.rejected.length===0&&/^250[ -]/.test(info.response)){outcome="success";receipt="smtp_"+digest(JSON.stringify([info.messageId,info.response]))}
     }finally{t.close()}
    }
   }catch{/* unknown delivery is never automatically retried */}
  }
 }
 const done=await c.db<{result:string}[]>`select case when current_user::text=${ROLE} and session_user::text=${ROLE} then order_entry_notifications.finish(${j.id}::uuid,${j.claim_token}::uuid,${outcome},${receipt}::text) else 'denied' end as result`
 const expected=outcome==="success"?"sent":outcome==="unknown"?"uncertain":"dead"
 if(done.length!==1||done[0].result!==expected)throw new Error("receipt uncertain")
 return expected
}
export async function drainNotifications(){
 try{
  const c=config()
  if(!c)return {status:"disabled"}
  const r=await Promise.allSettled([sendOne(c,"google_chat"),sendOne(c,"gmail")])
  return {status:r.some(x=>x.status==="rejected"||x.value==="uncertain"||x.value==="dead")?"review":"ok"}
 }catch{return {status:"review"}}
}
