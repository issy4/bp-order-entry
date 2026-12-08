"use client"

import { useEffect, useRef, useState } from "react"
import { Button } from "@/components/ui/button"
import { Card, CardHeader, CardTitle, CardContent } from "@/components/ui/card"
import { Table, TableHeader, TableHead, TableBody, TableRow, TableCell } from "@/components/ui/table"
import { Eye, Download, Trash2, Upload, X } from "lucide-react"
import { uploadOrderAttachment, validOrderFile } from "@/lib/order-attachment-client"

type FileRow = { id:string; file_name:string; file_size:number; created_at:string; available:boolean; trashed_at:string|null; can_manage:boolean }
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
      if (active) { setFiles(data.files);setPending(data.pending);setReady(data.ready===true) }
    }).catch(() => { if(active) setError("ファイル一覧を取得できません。認証・権限をご確認ください。") })
      .finally(()=>{ if(active) setLoading(false) })
    return ()=>{ active=false;controller.abort() }
  },[orderId,revision])

  useEffect(()=>()=>{operation.current?.abort()},[])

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
  async function openPreview(file:FileRow){
    if(!ready||operation.current||!supportsPreview(file.file_name)||!file.available)return
    const ctl=new AbortController();operation.current=ctl;setBusy(true);setError("");closePreview()
    try{
      const response=await fetch("/api/orders/files/download?"+new URLSearchParams({id:file.id}),{cache:"no-store",credentials:"same-origin",signal:ctl.signal})
      if(!response.ok)throw Error("preview unavailable")
      const data=await response.json();const url=new URL(data.url)
      if(url.origin!==process.env.NEXT_PUBLIC_SUPABASE_URL||!url.pathname.startsWith("/storage/v1/object/sign/order-files/"))throw Error("invalid URL")
      const binary=await fetch(url.href,{credentials:"omit",cache:"no-store",redirect:"error",signal:ctl.signal})
      if(!binary.ok)throw Error("preview unavailable")
      const blob=await binary.blob()
      if(blob.size!==file.file_size||blob.size>50*1024*1024)throw Error("size mismatch")
      const bytes=new Uint8Array(await blob.slice(0,8).arrayBuffer())
      const ext=file.file_name.split(".").pop()?.toLowerCase()
      let type=""
      if(ext==="pdf"&&[37,80,68,70,45].every((v,i)=>bytes[i]===v))type="application/pdf"
      if(ext==="png"&&[137,80,78,71,13,10,26,10].every((v,i)=>bytes[i]===v))type="image/png"
      if((ext==="jpg"||ext==="jpeg")&&bytes[0]===255&&bytes[1]===216&&bytes[2]===255)type="image/jpeg"
      if(!type)throw Error("unsupported preview content")
      if(ctl.signal.aborted)return
      const local=URL.createObjectURL(new Blob([blob],{type}))
      previewUrl.current=local;setPreview({name:file.file_name,url:local,type})
    }catch{if(!ctl.signal.aborted)setError("プレビューを表示できません。ダウンロードしてご確認ください。")}
    finally{if(operation.current===ctl)operation.current=null;if(!ctl.signal.aborted)setBusy(false)}
  }

  async function manage(fileId:string, action:"trash"|"restore"|"recover") {
    if(!ready || operation.current || (action==="recover"&&!canUpload)) return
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

  async function download(id:string) {
    if(!ready || operation.current)return
    const controller=new AbortController()
    operation.current=controller
    setBusy(true);setError("");setNotice("")
    try{
      const response=await fetch("/api/orders/files/download?"+new URLSearchParams({id}),{
        cache:"no-store",credentials:"same-origin",signal:controller.signal,
      })
      if(!response.ok)throw new Error("download unavailable")
      const data=await response.json()
      const url=new URL(data.url)
      if(url.origin!==process.env.NEXT_PUBLIC_SUPABASE_URL ||
         !url.pathname.startsWith("/storage/v1/object/sign/order-files/"))throw new Error("invalid signed URL")
      if(!controller.signal.aborted){
        const link=document.createElement("a")
        link.href=url.href
        link.rel="noreferrer"
        link.referrerPolicy="no-referrer"
        document.body.appendChild(link);link.click();link.remove()
      }
    }catch{if(!controller.signal.aborted)setError("ファイルをダウンロードできません。")}
    finally{
      if(operation.current===controller)operation.current=null
      if(!controller.signal.aborted)setBusy(false)
    }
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
       <TableCell className="whitespace-normal break-all">{file.file_name}{!file.available&&<span className="text-destructive">（実ファイルなし）</span>}</TableCell>
       <TableCell>{displaySize(file.file_size)}</TableCell><TableCell>{displayDate(file.created_at)}</TableCell>
       <TableCell><div className="flex justify-end gap-1">
         <Button type="button" size="icon" variant="ghost" title={supportsPreview(file.file_name)?"プレビュー":"この形式はダウンロードのみ"} aria-label="プレビュー" disabled={busy||!ready||!file.available||!supportsPreview(file.file_name)} onClick={()=>void openPreview(file)}><Eye className="size-4"/></Button>
         <Button type="button" size="icon" variant="ghost" title="ダウンロード" aria-label="ダウンロード" disabled={busy||!ready||!file.available} onClick={()=>void download(file.id)}><Download className="size-4"/></Button>
         {file.can_manage&&<Button type="button" size="icon" variant="ghost" className="text-destructive" title="ごみ箱へ移動" aria-label="ごみ箱へ移動" disabled={busy||!ready} onClick={()=>void manage(file.id,"trash")}><Trash2 className="size-4"/></Button>}
       </div></TableCell>
     </TableRow>)}</TableBody></Table></div>}
    {preview&&<div role="region" aria-label="ファイルプレビュー" className="space-y-3 rounded-md border p-3">
      <div className="flex items-center gap-2"><span className="min-w-0 flex-1 break-all font-medium">{preview.name}</span><Button type="button" variant="ghost" size="icon" aria-label="閉じる" onClick={closePreview}><X className="size-4"/></Button></div>
      {preview.type.startsWith("image/")?<img src={preview.url} alt={preview.name} className="mx-auto max-h-[65vh] max-w-full object-contain"/>:<><iframe title={preview.name} src={preview.url} sandbox="" referrerPolicy="no-referrer" className="h-[65vh] w-full rounded border"/><a href={preview.url} target="_blank" rel="noopener noreferrer" className="text-primary underline text-sm">PDFが表示されない場合は新しいタブで開く</a></>}
    </div>}
    {files.some(file=>file.trashed_at)&&<div className="space-y-2 rounded border p-2 text-sm">
      <p className="font-semibold">ごみ箱（完全削除なし）</p>
      {files.filter(file=>file.trashed_at).map(file=><div key={file.id} className="flex flex-wrap items-center gap-2"><span className="flex-1 break-all">{file.file_name}</span>{file.can_manage&&<Button type="button" size="sm" variant="outline" disabled={busy||!ready||!file.available} onClick={()=>void manage(file.id,"restore")}>復元</Button>}</div>)}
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
        onDrop={e=>{e.preventDefault();setDragging(false);if(!busy&&ready)void upload(Array.from(e.dataTransfer.files))}}>
        <button type="button" disabled={busy||loading||!ready} onClick={()=>input.current?.click()} className="w-full disabled:opacity-50">
          <Upload className="mx-auto mb-3 size-8"/>
          <p className="font-medium">{busy?"処理中...":"ドラッグ＆ドロップ またはクリック"}</p>
          <p className="mt-1 text-sm text-muted-foreground">ファイルを選択して追加できます</p>
        </button>
        <input ref={input} type="file" multiple accept=".pdf,.ai,.eps,.zip,.jpg,.jpeg,.png" className="hidden" disabled={busy||loading||!ready} onChange={e=>{const selected=Array.from(e.target.files??[]);e.target.value="";void upload(selected)}}/>
      </div>
    </CardContent></Card>}
    <Button type="button" size="sm" variant="ghost" disabled={busy||loading} onClick={()=>{closePreview();setError("");setRevision(v=>v+1)}}>一覧を更新</Button>
  </div>
}
