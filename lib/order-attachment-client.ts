// Browser-only helper: binary data goes directly to private Storage.
export const MAX_ORDER_FILE=50*1024*1024
export const ORDER_FILE_EXT=/\.(pdf|ai|eps|zip|jpg|jpeg|png)$/i
const PATH=/^[0-9a-f-]{36}\/[0-9a-f-]{36}\.(pdf|ai|eps|zip|jpg|jpeg|png)$/i
export function validOrderFile(file:File){
  return ORDER_FILE_EXT.test(file.name)&&file.size>0&&file.size<=MAX_ORDER_FILE&&file.name.length<=255
}
async function callUpload(body:object,signal:AbortSignal){
  const response=await fetch("/api/orders/files/upload",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(body),cache:"no-store",credentials:"same-origin",signal})
  if(!response.ok)throw new Error("file operation failed")
  return response.json()
}
export async function uploadOrderAttachment(orderId:string,file:File,getAccessToken:()=>string|null,signal:AbortSignal,transferOnly=false){
  if(!validOrderFile(file))throw new Error("invalid file")
  const result=await callUpload({action:"reserve",orderId,name:file.name,size:file.size},signal)
  if(typeof result.id!=="string"||typeof result.path!=="string"||!PATH.test(result.path)||
     !result.path.startsWith(orderId+"/")||!result.path.split("/")[1].startsWith(result.id+"."))throw new Error("invalid upload path")
  const origin=process.env.NEXT_PUBLIC_SUPABASE_URL
  const apiKey=process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
  const token=getAccessToken()
  if(!token||!origin||!/^https:\/\/[a-z0-9]+\.supabase\.co$/.test(origin)||!apiKey)throw new Error("upload unavailable")
  const response=await fetch(origin+"/storage/v1/object/order-files/"+result.path,{
    method:"POST",headers:{apikey:apiKey,Authorization:"Bearer "+token,"Content-Type":"application/octet-stream","x-upsert":"false"},
    body:file,credentials:"omit",redirect:"error",signal,
  })
  if(!response.ok)throw new Error("transfer failed")
  if(!transferOnly){
    const done=await callUpload({action:"finalize",id:result.id},signal)
    if(done.success!==true||done.id!==result.id)throw new Error("finalize failed")
  }
  return result.id as string
}
