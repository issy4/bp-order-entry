import "server-only"
import { createHash } from "node:crypto"
import postgres from "postgres"
import nodemailer from "nodemailer"
import type SMTPTransport from "nodemailer/lib/smtp-transport"
import { renderOrderNotice } from "./render-order-notice.mjs"

const REF="xkxbkqdmwinynbsgbffp"
const ROLE="order_entry_notify_test"
const ERP="https://mqdriven-pro-test-m95fzufdl-bp-5f70f10d.vercel.app"
const DEST={google_chat:"570af1ffea1d067a5ce3dec0d3d498ee403003ff69f831ba370688489065bd90",gmail:"3ad681d9ccac57851bd922271853f326fa885d3cd7f738636cf8a05c9f076f35"} as const
type Channel=keyof typeof DEST
type Payload={id:string;orderNumber:string;productName:string;salespersonName:string;files:string[]}
type Claim={state:string;id?:string;channel?:Channel;claim_token?:string;attempt?:number;lease_until?:string;payload?:Payload}
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const digest=(v:string)=>createHash("sha256").update(v,"utf8").digest("hex")
let db:ReturnType<typeof postgres>|undefined
function config(erpOrigin:string,supabaseOrigin:string){
 if(process.env.ORDER_ENTRY_AUTO_NOTIFICATION_TEST_ENABLED!=="true")return null
 const webhook=process.env.ORDER_ENTRY_AUTO_NOTIFICATION_TEST_CHAT_WEBHOOK
 const smtpUser=process.env.ORDER_ENTRY_AUTO_NOTIFICATION_TEST_SMTP_USER
 const smtpPass=process.env.ORDER_ENTRY_AUTO_NOTIFICATION_TEST_SMTP_PASS
 const password=process.env.ORDER_ENTRY_AUTO_NOTIFICATION_TEST_DB_PASSWORD
 const host=process.env.ORDER_ENTRY_AUTH_DB_HOST
 const ca=process.env.ORDER_ENTRY_AUTH_DB_CA
 if(erpOrigin!==ERP||supabaseOrigin!=="https://"+REF+".supabase.co"||
 process.env.ORDER_ENTRY_NOTIFICATIONS_ENABLED!=="false"||
 !webhook||!/^https:\/\/chat\.googleapis\.com\/v1\/spaces\/AAQADr3DjP0\/messages\?key=[A-Za-z0-9_.%-]+&token=[A-Za-z0-9_.%-]+$/.test(webhook)||
 !smtpUser||!smtpPass||!password||!host||!/^aws-\d+-ap-northeast-1\.pooler\.supabase\.com$/.test(host)||!ca?.includes("-----BEGIN CERTIFICATE-----"))throw new Error("test configuration unavailable")
 if(digest(JSON.stringify(["google_chat",webhook]))!==DEST.google_chat||
 digest(JSON.stringify(["gmail","smtp-v1","smtp.gmail.com",465,smtpUser,"orders@b-p.co.jp","ishino@b-p.co.jp"]))!==DEST.gmail)throw new Error("destination mismatch")
 if(!db)db=postgres({host,port:6543,database:"postgres",username:ROLE+"."+REF,password,ssl:{ca,rejectUnauthorized:true,servername:host},prepare:false,fetch_types:false,max:2,connect_timeout:5,idle_timeout:10,max_lifetime:60})
 return {db,webhook,smtpUser,smtpPass}
}
async function sendOne(c:NonNullable<ReturnType<typeof config>>,orderId:string,channel:Channel){
 const rows=await c.db<{result:Claim|null}[]>`select case when current_user::text=${ROLE} and session_user::text=${ROLE} then order_entry_notifications_test.claim_auto_test_delivery(${orderId}::uuid,${channel},${DEST[channel]}) else null end as result`
 if(rows.length!==1)throw new Error("claim response")
 const j=rows[0].result
 if(!j)return "not_approved"
 if(j.state!=="claimed_now")return ["sent_test","uncertain","dead","claimed","pending"].includes(j.state)?j.state:"review"
 const p=j.payload
 if(!j.id||!uuid.test(j.id)||!j.claim_token||!uuid.test(j.claim_token)||j.channel!==channel||j.attempt!==1||!p||p.id!==orderId||p.orderNumber!=="TEST-NOTIFY-AUTO-001"||p.productName!=="架空自動通知総合試験（実案件ではありません）"||p.salespersonName!=="TEST 一般社員"||JSON.stringify(p.files)!=='["notification-auto-test.zip"]')throw new Error("unexpected claim; review")
 let outcome="definitely_not_sent",receipt:string|null=null
 if(Date.parse(j.lease_until??"")-Date.now()>90000){
  const n=renderOrderNotice(p,{erpOrigin:ERP,mode:"test"})
  outcome="unknown"
  try{
   if(channel==="google_chat"){
    const response=await fetch(c.webhook+"&messageReplyOption=REPLY_MESSAGE_FALLBACK_TO_NEW_THREAD",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({...n.chat,thread:{threadKey:"order-test-"+orderId}}),redirect:"error",cache:"no-store",signal:AbortSignal.timeout(15000)})
    if(response.ok){const body=await response.json();if(typeof body.name==="string"&&body.name.length<=512&&/^spaces\/AAQADr3DjP0\/messages\/[A-Za-z0-9_.-]+$/.test(body.name)){outcome="success";receipt=body.name}}
   }else{
    const messageId="<"+j.id+"@b-p.co.jp>"
    const t=nodemailer.createTransport({host:"smtp.gmail.com",port:465,secure:true,auth:{user:c.smtpUser,pass:c.smtpPass},tls:{rejectUnauthorized:true,minVersion:"TLSv1.2"},connectionTimeout:10000,greetingTimeout:10000,socketTimeout:15000,logger:false,debug:false} satisfies SMTPTransport.Options)
    try{
     const info=await t.sendMail({from:{name:"受注通知システム（テスト）",address:"orders@b-p.co.jp"},to:"ishino@b-p.co.jp",subject:n.gmail.subject,text:n.gmail.text,messageId,disableFileAccess:true,disableUrlAccess:true})
     if(info.messageId===messageId&&info.accepted.length===1&&String(info.accepted[0]).toLowerCase()==="ishino@b-p.co.jp"&&info.rejected.length===0&&/^250[ -]/.test(info.response)){outcome="success";receipt="smtp_"+digest(JSON.stringify([info.messageId,info.response]))}
    }finally{t.close()}
   }
  }catch{/* uncertain: never resend automatically */}
 }
 const done=await c.db<{result:string}[]>`select case when current_user::text=${ROLE} and session_user::text=${ROLE} then order_entry_notifications_test.finish_approved_test_delivery(${j.id}::uuid,${j.claim_token}::uuid,${outcome},${receipt}::text) else 'denied' end as result`
 const expected=outcome==="success"?"sent_test":outcome==="unknown"?"uncertain":"dead"
 if(done.length!==1||done[0].result!==expected)throw new Error("receipt uncertain; review")
 return expected
}
export async function dispatchAutoTest(orderId:string,erpOrigin:string,supabaseOrigin:string){
 if(!uuid.test(orderId))return "review"
 try{
  const c=config(erpOrigin,supabaseOrigin)
  if(!c)return "disabled"
  const r=await Promise.allSettled([sendOne(c,orderId,"google_chat"),sendOne(c,orderId,"gmail")])
  return r.every(x=>x.status==="fulfilled"&&x.value==="sent_test")?"sent_test":r.every(x=>x.status==="fulfilled"&&x.value==="not_approved")?"not_approved":"review"
 }catch{return "review"}
}
