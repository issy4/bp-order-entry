import "server-only"
import { createHash, createHmac } from "node:crypto"
import { cookies } from "next/headers"
import { ERP_SESSION_COOKIE } from "./erp-session"

// Production candidate; disabled until explicit cutover. No project-wide S3 keys and no signed URLs.
const REF = "pkwajxeegidydalcannz"
const ORIGIN = "https://" + REF + ".supabase.co"
const HOST = REF + ".storage.supabase.co"
const REGION = "ap-northeast-1"
const JWT = /^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/
const UUID = "[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}"
const FILE_PATH = new RegExp("^" + UUID + "/" + UUID + "[.](pdf|ai|eps|zip|jpg|jpeg|png|xlsx)$", "i")
const hash = (value:string) => createHash("sha256").update(value).digest("hex")
const hmac = (key:string|Buffer, value:string) => createHmac("sha256",key).update(value).digest()
function claims(token:string) {
  if (!JWT.test(token)) throw new Error("invalid credential")
  return JSON.parse(Buffer.from(token.split(".")[1],"base64url").toString("utf8"))
}

export async function prepareS3Download(session:{supabaseOrigin:string;userId:string;sessionId:string}, path:string) {
  if (process.env.ORDER_ENTRY_CUTOVER_ENABLED !== "true" || process.env.ORDER_ENTRY_S3_DOWNLOAD_ENABLED !== "true" || session.supabaseOrigin !== ORIGIN || process.env.NEXT_PUBLIC_SUPABASE_URL !== ORIGIN || !FILE_PATH.test(path)) throw new Error("S3 test unavailable")
  const key = process.env.ORDER_ENTRY_S3_LEGACY_ANON_KEY
  if (!key || key.length > 3500) throw new Error("S3 test unavailable")
  const keyClaims = claims(key)
  if (keyClaims.role !== "anon" || keyClaims.ref !== REF) throw new Error("invalid test key")
  // authorizedRead already verified this HttpOnly cookie against Auth and the live employee session.
  const token = (await cookies()).get(ERP_SESSION_COOKIE)?.value
  if (!token || token.length > 3500) throw new Error("missing session")
  const cl = claims(token)
  if (cl.sub !== session.userId || cl.session_id !== session.sessionId || cl.iss !== ORIGIN + "/auth/v1" || cl.role !== "authenticated" || !Number.isSafeInteger(cl.exp) || cl.exp <= Date.now()/1000) throw new Error("session mismatch")
  const uri = "/storage/v1/s3/order-files/" + path
  const date = new Date().toISOString().replace(/[:-]|\.\d{3}/g,"")
  const payloadHash = hash("")
  const headers:Record<string,string> = { host:HOST, "x-amz-content-sha256":payloadHash, "x-amz-date":date, "x-amz-security-token":token }
  const names = Object.keys(headers).sort()
  const signed = names.join(";")
  const canonical = ["GET",uri,"",names.map(n=>n+":"+headers[n].trim()+"\n").join(""),signed,payloadHash].join("\n")
  const day = date.slice(0,8), scope = day+"/"+REGION+"/s3/aws4_request"
  const signing = hmac(hmac(hmac(hmac("AWS4"+key,day),REGION),"s3"),"aws4_request")
  try {
    const sig = hmac(signing,["AWS4-HMAC-SHA256",date,scope,hash(canonical)].join("\n")).toString("hex")
    // Return only the request-specific signature; the browser already has its employee JWT.
    return { authorization:"AWS4-HMAC-SHA256 Credential="+REF+"/"+scope+",SignedHeaders="+signed+",Signature="+sig, date, payloadHash }
  } finally { signing.fill(0) }
}
