"use client"

import { useEffect, useRef, useState } from "react"
import { Button } from "@/components/ui/button"
import { Card, CardHeader, CardTitle, CardContent } from "@/components/ui/card"
import { Table, TableHeader, TableHead, TableBody, TableRow, TableCell } from "@/components/ui/table"
import { Eye, Download, Trash2, Upload, X } from "lucide-react"
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog"
import { uploadOrderAttachment, validOrderFile } from "@/lib/order-attachment-client"

type FileRow = { id:string; file_name:string; file_size:number; created_at:string; available:boolean; trashed_at:string|null; can_manage:boolean; source_kind?:string }
function isPreservedException(file:FileRow){return file.source_kind==="preserved_exception"}
type PendingFile = { id:string; original_name:string; expected_size:number; uploaded:boolean; expired:boolean; expires_at:string }


export function OrderFilesTest({orderId,canUpload,getAccessToken}:{
  orderId:string; canUpload:boolean; getAccessToken:()=>string|null
}) {
  const [files,setFiles] = useState<FileRow[]>([])
  const [pending,setPending] = useState<PendingFile[]>([])
  const [ready,setReady] = useState(false)
  const [loading,setLoading] = useState(true)
  const [busy,setBusy] = useState(false)
  const [dragging,setDragging]=useState(false)
  const [selection,setSelection]=useState<File[]>([])
  const pdfTabs=useRef(new Map<Window,string>())
  useEffect(()=>{
    const tabs=pdfTabs.current
    const timer=window.setInterval(()=>{for(const [tab,url] of tabs){if(tab.closed){URL.revokeObjectURL(url);tabs.delete(tab)}}},5000)
    return ()=>{window.clearInterval(timer);for(const url of tabs.values())URL.revokeObjectURL(url);tabs.clear()}
  },[])
  const [preview,setPreview]=useState<{name:string;url:string;type:string}|null>(null)
  const previewUrl=useRef<string|null>(null)
  function closePreview(){if(previewUrl.current)URL.revokeObjectURL(previewUrl.current);previewUrl.current=null;setPreview(null)}
  useEffect(()=>()=>{if(previewUrl.current)URL.revokeObjectURL(previewUrl.current)},[])
  const [error,setError] = useState("")
  const [notice,setNotice] = useState("")
  const [revision,setRevision] = useState(0)
  const input = useRef<HTMLInputElement>(null)
  const operation = useRef<AbortController|null>(null)

  useEffect(() => {
    const controller = new AbortController()
    let active = true
    setLoading(true)
    setReady(false)
    setFiles([])
    setPending([])
    void fetch("/api/orders/files?"+new URLSearchParams({orderId}),{
      cache:"no-store",credentials:"same-origin",signal:controller.signal,
    }).then(async response => {
      if (!response.ok) throw new Error("file list failed")
      const data = await response.json()
      if (!Array.isArray(data.files) || !Array.isArray(data.pending)) throw new Error("invalid file list")
      if (active) { setFiles(data.files);setPending(data.pending.filter((item:PendingFile)=>!data.files.some((file:FileRow)=>file.id===item.id&&isPreservedException(file))));setReady(data.ready===true) }
    }).catch(() => { if(active) setError("ファイル一覧を取得できません。認証・権限をご確認ください。") })
      .finally(()=>{ if(active) setLoading(false) })
    return ()=>{ active=false;controller.abort() }
  },[orderId,revision])

  useEffect(()=>()=>{operation.current?.abort()},[])

  function confirmSelection(selected:File[]){
    if(!canUpload||!ready||loading||busy||operation.current||selection.length||!selected.length)return
    setError("");setNotice("")
    if(selected.length>10||selected.some(file=>!validOrderFile(file))){
      setError("許可形式・サイズ（50MB以下）・件数（10件まで）をご確認ください。");return
    }
    setSelection(selected)
  }

  async function upload(selected:File[]){
    if(!canUpload||!ready||!selected.length||operation.current)return
    if(selected.length>10||selected.some(file=>!validOrderFile(file))){
      setError("許可形式・サイズ（50MB以下）・件数（10件まで）をご確認ください。");return
    }
    const ctl=new AbortController();operation.current=ctl
    setBusy(true);setError("");setNotice("")
    const failed:string[]=[];let success=0
    try{
      for(const file of selected){
        if(ctl.signal.aborted)return
        setNotice("アップロード中："+file.name)
        try{await uploadOrderAttachment(orderId,file,getAccessToken,ctl.signal);success++}
        catch{failed.push(file.name)}
      }
      if(!ctl.signal.aborted){
        setNotice(success+"件の登録が完了しました。")
        if(failed.length)setError("登録要確認："+failed.join("、")+"。再転送前に未確定ファイルを確認してください。")
      }
    }finally{
      if(operation.current===ctl)operation.current=null
      if(!ctl.signal.aborted){setBusy(false);setRevision(v=>v+1);if(input.current)input.current.value=""}
    }
  }

  function supportsPreview(name:string){return /\.(pdf|png|jpg|jpeg)$/i.test(name)}
  function displaySize(size:number){return size>=1048576?(size/1048576).toFixed(1)+" MB":(size/1024).toFixed(1)+" KB"}
  function displayDate(date:string){const d=new Date(date);return Number.isNaN(d.getTime())?"-":new Intl.DateTimeFormat("ja-JP",{timeZone:"Asia/Tokyo",year:"numeric",month:"2-digit",day:"2-digit",hour:"2-digit",minute:"2-digit",hourCycle:"h23"}).format(d)}
  async function fetchAuthorizedFile(file:FileRow,signal:AbortSignal){
    const max=50*1024*1024
    if(isPreservedException(file)||!file.available||!Number.isSafeInteger(file.file_size)||file.file_size<1||file.file_size>max)throw Error("invalid file size")
    const token=getAccessToken()
    if(!token)throw Error("missing authentication")
    const response=await fetch("/api/orders/files/download?"+new URLSearchParams({id:file.id,orderId}),{cache:"no-store",credentials:"same-origin",redirect:"error",signal})
    if(!response.ok)throw Error("file authorization failed")
    const data=await response.json()
    const path=data.path
    const uuid="[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}"
    if(typeof path!=="string"||!new RegExp("^"+uuid+"/"+uuid+"[.](pdf|ai|eps|zip|jpg|jpeg|png|xlsx)$","i").test(path)||!path.startsWith(orderId+"/")||!path.split("/")[1].startsWith(file.id+".")||data.name!==file.file_name)throw Error("invalid file identity")
    const sig=data.s3
    const ref="xkxbkqdmwinynbsgbffp"
    if(process.env.NEXT_PUBLIC_SUPABASE_URL!=="https://"+ref+".supabase.co"||getAccessToken()!==token||!sig||
       typeof sig.date!=="string"||!/^\d{8}T\d{6}Z$/.test(sig.date)||
       sig.payloadHash!=="e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855"||
       typeof sig.authorization!=="string"||!new RegExp("^AWS4-HMAC-SHA256 Credential="+ref+"/"+sig.date.slice(0,8)+"/ap-northeast-1/s3/aws4_request,SignedHeaders=host;x-amz-content-sha256;x-amz-date;x-amz-security-token,Signature=[0-9a-f]{64}$").test(sig.authorization))throw Error("invalid S3 authorization")
    const binary=await fetch("https://"+ref+".storage.supabase.co/storage/v1/s3/order-files/"+path,{
      method:"GET",headers:{Authorization:sig.authorization,"x-amz-date":sig.date,"x-amz-content-sha256":sig.payloadHash,"x-amz-security-token":token},
      credentials:"omit",cache:"no-store",redirect:"error",referrerPolicy:"no-referrer",signal,
    })
    if(!binary.ok||!binary.body)throw Error("file unavailable")
    const reader=binary.body.getReader()
    const chunks:Uint8Array<ArrayBuffer>[]=[]
    let size=0
    try{
      while(true){
        const {done,value}=await reader.read()
        if(done)break
        size+=value.byteLength
        if(size>file.file_size||size>max){await reader.cancel();throw Error("file exceeds expected size")}
        chunks.push(new Uint8Array(value))
      }
    }finally{reader.releaseLock()}
    if(size!==file.file_size||signal.aborted||getAccessToken()!==token)throw Error("file verification failed")
    return new Blob(chunks,{type:"application/octet-stream"})
  }

  async function openPreview(file:FileRow){
    if(!ready||operation.current||isPreservedException(file)||!supportsPreview(file.file_name)||!file.available)return
    const isPdf=/\.pdf$/i.test(file.file_name)
    // Open synchronously in the click gesture to avoid asynchronous popup blocking.
    let tab:Window|null=null
    if(isPdf){
      tab=window.open("about:blank","_blank")
      if(!tab){setError("別タブを開けません。ポップアップを許可してください。");return}
      tab.opener=null
      tab.document.title="PDFを取得しています"
      tab.document.body.textContent="PDFを取得しています…"
    }
    let displayed=false
    const ctl=new AbortController();operation.current=ctl;setBusy(true);setError("");closePreview()
    try{
      const blob=await fetchAuthorizedFile(file,ctl.signal)
      const bytes=new Uint8Array(await blob.slice(0,8).arrayBuffer())
      const ext=file.file_name.split(".").pop()?.toLowerCase()
      let type=""
      if(ext==="pdf"&&[37,80,68,70,45].every((v,i)=>bytes[i]===v))type="application/pdf"
      if(ext==="png"&&[137,80,78,71,13,10,26,10].every((v,i)=>bytes[i]===v))type="image/png"
      if((ext==="jpg"||ext==="jpeg")&&bytes[0]===255&&bytes[1]===216&&bytes[2]===255)type="image/jpeg"
      if(!type)throw Error("unsupported preview content")
      if(ctl.signal.aborted)return
      const local=URL.createObjectURL(new Blob([blob],{type}))
      if(isPdf){
        if(!tab||tab.closed){URL.revokeObjectURL(local);throw Error("preview tab closed")}
        try{tab.location.replace(local);pdfTabs.current.set(tab,local);displayed=true}
        catch(error){URL.revokeObjectURL(local);throw error}
      }else{previewUrl.current=local;setPreview({name:file.file_name,url:local,type})}
    }catch{if(!ctl.signal.aborted)setError("プレビューを表示できません。ダウンロードしてご確認ください。")}
    finally{if(tab&&!displayed&&!tab.closed)tab.close();if(operation.current===ctl)operation.current=null;if(!ctl.signal.aborted)setBusy(false)}
  }

  async function manage(fileId:string, action:"trash"|"restore"|"recover") {
    if(!ready || operation.current || files.some(file=>file.id===fileId&&isPreservedException(file)) || (action==="recover"&&!canUpload)) return
    const label=action==="trash"?"ごみ箱へ移動":action==="restore"?"復元":"登録確定"
    if(action!=="recover" && !window.confirm(label+"しますか？")) return
    closePreview()
    const controller=new AbortController()
    operation.current=controller
    setBusy(true);setError("");setNotice("")
    try {
      const response=await fetch("/api/orders/files/manage",{
        method:"POST",headers:{"Content-Type":"application/json"},
        body:JSON.stringify({action,orderId,fileId}),cache:"no-store",credentials:"same-origin",signal:controller.signal,
      })
      const data=await response.json()
      if(!response.ok||data.success!==true)throw new Error("file management failed")
      if(!controller.signal.aborted)setNotice(label+"が完了しました。")
    } catch {
      if(!controller.signal.aborted)setError(label+"の結果を確認できません。一覧を更新してください。")
    } finally {
      if(operation.current===controller)operation.current=null
      if(!controller.signal.aborted){setBusy(false);setRevision(v=>v+1)}
    }
  }

  async function download(file:FileRow) {
    if(!ready||operation.current||isPreservedException(file)||!file.available)return
    const controller=new AbortController();operation.current=controller
    setBusy(true);setError("");setNotice("")
    try{
      const blob=await fetchAuthorizedFile(file,controller.signal)
      if(controller.signal.aborted)return
      const url=URL.createObjectURL(blob)
      try{
        const link=document.createElement("a")
        link.href=url;link.download=file.file_name;link.rel="noreferrer"
        document.body.appendChild(link);link.click();link.remove()
      }finally{window.setTimeout(()=>URL.revokeObjectURL(url),1000)}
    }catch{if(!controller.signal.aborted)setError("ファイルをダウンロードできません。")}
    finally{if(operation.current===controller)operation.current=null;if(!controller.signal.aborted)setBusy(false)}
  }

  return <div className="space-y-6">
    <Card><CardHeader><CardTitle>案件ファイル</CardTitle></CardHeader><CardContent className="space-y-3">
    {loading?<p role="status" className="text-sm">ファイル一覧を取得中...</p>:!ready?<p className="text-sm text-amber-700">非公開Storageの設定を確認してください。</p>:null}
    {error&&<p role="alert" className="text-sm text-destructive">{error}</p>}
    {notice&&<p role="status" className="text-sm text-green-700">{notice}</p>}
    {!loading&&ready&&files.every(file=>file.trashed_at)&&!error&&<p className="text-sm text-muted-foreground">ファイルがありません。</p>}
    {files.some(file=>!file.trashed_at)&&<div className="overflow-x-auto"><Table>
     <TableHeader><TableRow><TableHead className="w-[53%]">ファイル名</TableHead><TableHead>サイズ</TableHead><TableHead>更新日</TableHead><TableHead className="text-right">操作</TableHead></TableRow></TableHeader>
     <TableBody>{files.filter(file=>!file.trashed_at).map(file=><TableRow key={file.id}>
       <TableCell className="whitespace-normal break-all">{file.file_name}{isPreservedException(file)?<span className="ml-2 text-amber-700">（原本確認中・添付情報保全）</span>:!file.available&&<span className="text-destructive">（実ファイルなし）</span>}</TableCell>
       <TableCell>{displaySize(file.file_size)}</TableCell><TableCell>{displayDate(file.created_at)}</TableCell>
       <TableCell><div className="flex justify-end gap-1">
         <Button type="button" size="icon" variant="ghost" title={supportsPreview(file.file_name)?"プレビュー":"この形式はダウンロードのみ"} aria-label="プレビュー" disabled={busy||!ready||isPreservedException(file)||!file.available||!supportsPreview(file.file_name)} onClick={()=>void openPreview(file)}><Eye className="size-4"/></Button>
         <Button type="button" size="icon" variant="ghost" title="ダウンロード" aria-label="ダウンロード" disabled={busy||!ready||isPreservedException(file)||!file.available} onClick={()=>void download(file)}><Download className="size-4"/></Button>
         {file.can_manage&&!isPreservedException(file)&&<Button type="button" size="icon" variant="ghost" className="text-destructive" title="ごみ箱へ移動" aria-label="ごみ箱へ移動" disabled={busy||!ready} onClick={()=>void manage(file.id,"trash")}><Trash2 className="size-4"/></Button>}
       </div></TableCell>
     </TableRow>)}</TableBody></Table></div>}
    {preview&&<div role="region" aria-label="ファイルプレビュー" className="space-y-3 rounded-md border p-3">
      <div className="flex items-center gap-2"><span className="min-w-0 flex-1 break-all font-medium">{preview.name}</span><Button type="button" variant="ghost" size="icon" aria-label="閉じる" onClick={closePreview}><X className="size-4"/></Button></div>
      <img src={preview.url} alt={preview.name} className="mx-auto max-h-[65vh] max-w-full object-contain"/>
    </div>}
    {files.some(file=>file.trashed_at)&&<div className="space-y-2 rounded border p-2 text-sm">
      <p className="font-semibold">ごみ箱（完全削除なし）</p>
      {files.filter(file=>file.trashed_at).map(file=><div key={file.id} className="flex flex-wrap items-center gap-2"><span className="flex-1 break-all">{file.file_name}</span>{file.can_manage&&!isPreservedException(file)&&<Button type="button" size="sm" variant="outline" disabled={busy||!ready||!file.available} onClick={()=>void manage(file.id,"restore")}>復元</Button>}</div>)}
      <p className="text-xs text-muted-foreground">実ファイルは保持されます。</p>
    </div>}
    {pending.length>0&&<div className="space-y-2 rounded border p-2 text-sm">
      <p className="font-medium">未確定ファイル</p>
      {pending.map(item=><div key={item.id} className="flex flex-wrap items-center gap-2">
        <span className="flex-1 break-all">{item.original_name}（{item.uploaded?"転送済・未確定":item.expired?"予約期限切れ・転送未確認":"転送未確認"}）</span>
        {item.uploaded&&canUpload&&<Button type="button" size="sm" variant="outline" disabled={busy||!ready} onClick={()=>void manage(item.id,"recover")}>登録確定</Button>}
      </div>)}
    </div>}
    </CardContent></Card>
    {canUpload&&<Card><CardHeader><CardTitle>ファイルアップロード</CardTitle></CardHeader><CardContent className="space-y-4">
      <div className="rounded-md border bg-muted/30 p-3 text-sm text-muted-foreground">許可形式: pdf, ai, eps, zip, jpg, jpeg, png / 最大サイズ: 50MB</div>
      <div className={"rounded-lg border-2 border-dashed bg-muted/20 p-8 text-center "+(dragging?"border-primary bg-muted/50":"")}
        onDragOver={e=>{e.preventDefault();if(!busy&&ready)setDragging(true)}} onDragLeave={()=>setDragging(false)}
        onDrop={e=>{e.preventDefault();setDragging(false);if(!busy&&ready)confirmSelection(Array.from(e.dataTransfer.files))}}>
        <button type="button" disabled={busy||loading||!ready} onClick={()=>input.current?.click()} className="w-full disabled:opacity-50">
          <Upload className="mx-auto mb-3 size-8"/>
          <p className="font-medium">{busy?"処理中...":"ドラッグ＆ドロップ またはクリック"}</p>
          <p className="mt-1 text-sm text-muted-foreground">ファイルを選択して追加できます</p>
        </button>
        <input ref={input} type="file" multiple accept=".pdf,.ai,.eps,.zip,.jpg,.jpeg,.png" className="hidden" disabled={busy||loading||!ready} onChange={e=>{const selected=Array.from(e.target.files??[]);e.target.value="";confirmSelection(selected)}}/>
      </div>
    </CardContent></Card>}
    <AlertDialog open={selection.length>0} onOpenChange={open=>{if(!open)setSelection([])}}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>ファイル登録の確認</AlertDialogTitle>
          <AlertDialogDescription>次の{selection.length}件のファイルをこの案件に登録しますか？</AlertDialogDescription>
        </AlertDialogHeader>
        <ul className="max-h-[45vh] overflow-auto divide-y rounded-md border text-sm">
          {selection.map((file,index)=><li key={index} className="flex items-center gap-3 p-3"><span className="min-w-0 flex-1 break-all">{file.name}</span><span className="shrink-0 text-muted-foreground">{displaySize(file.size)}</span></li>)}
        </ul>
        <AlertDialogFooter>
          <AlertDialogCancel>キャンセル</AlertDialogCancel>
          <AlertDialogAction disabled={busy||loading||!ready||!canUpload||!selection.length} onClick={()=>{const approved=[...selection];setSelection([]);void upload(approved)}}>登録する</AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
    <Button type="button" size="sm" variant="ghost" disabled={busy||loading} onClick={()=>{closePreview();setError("");setRevision(v=>v+1)}}>一覧を更新</Button>
  </div>
}
