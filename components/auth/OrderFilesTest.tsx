"use client"

import { useEffect, useRef, useState } from "react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"

type FileRow = { id:string; file_name:string; file_size:number; available:boolean; trashed_at:string|null; can_manage:boolean }
type PendingFile = { id:string; original_name:string; expected_size:number; uploaded:boolean; expired:boolean; expires_at:string }

const MAX_SIZE = 50*1024*1024
const EXTENSION = /\.(pdf|ai|eps|zip|jpg|jpeg|png)$/i
const PATH = /^[0-9a-f-]{36}\/[0-9a-f-]{36}\.(pdf|ai|eps|zip|jpg|jpeg|png)$/i

export function OrderFilesTest({orderId,canUpload,getAccessToken}:{
  orderId:string; canUpload:boolean; getAccessToken:()=>string|null
}) {
  const [files,setFiles] = useState<FileRow[]>([])
  const [pending,setPending] = useState<PendingFile[]>([])
  const [ready,setReady] = useState(false)
  const [loading,setLoading] = useState(true)
  const [busy,setBusy] = useState(false)
  const [selected,setSelected] = useState<File|null>(null)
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

  async function callUpload(body:object,signal:AbortSignal) {
    const response = await fetch("/api/orders/files/upload",{
      method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(body),
      cache:"no-store",credentials:"same-origin",signal,
    })
    if(!response.ok) throw new Error("file operation failed")
    return response.json()
  }

  async function upload(transferOnly=false) {
    if (!canUpload || !ready || !selected || operation.current) return
    const file = selected
    if (!EXTENSION.test(file.name) || file.size<1 || file.size>MAX_SIZE || file.name.length>255) {
      setError("許可形式・ファイル名・サイズ（50MB以下）をご確認ください。");return
    }
    if(transferOnly && !window.confirm("復旧テストのため転送後のDB登録を停止します。テストファイルのみ使用してください。"))return
    const controller = new AbortController()
    operation.current = controller
    setBusy(true);setError("");setNotice("")
    let reserved = false
    try {
      const result = await callUpload({action:"reserve",orderId,name:file.name,size:file.size},controller.signal)
      if(typeof result.id!=="string" || typeof result.path!=="string" || !PATH.test(result.path) ||
         !result.path.startsWith(orderId+"/") || !result.path.split("/")[1].startsWith(result.id+".")) throw new Error("invalid upload path")
      reserved = true
      const token = getAccessToken()
      const origin = process.env.NEXT_PUBLIC_SUPABASE_URL
      const apiKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
      if(!token || !origin || !/^https:\/\/[a-z0-9]+\.supabase\.co$/.test(origin) || !apiKey) throw new Error("upload unavailable")
      // File bytes are sent directly to Storage, not to a Vercel function.
      const response = await fetch(origin+"/storage/v1/object/order-files/"+result.path,{
        method:"POST",headers:{apikey:apiKey,Authorization:"Bearer "+token,
          "Content-Type":"application/octet-stream","x-upsert":"false"},
        body:file,credentials:"omit",redirect:"error",signal:controller.signal,
      })
      if(!response.ok) throw new Error("transfer failed")
      if(!transferOnly) {
        const done=await callUpload({action:"finalize",id:result.id},controller.signal)
        if(done.success!==true || done.id!==result.id)throw new Error("finalize failed")
      }
      if(!controller.signal.aborted) {
        setNotice(transferOnly?"転送のみ完了しました。未確定ファイルから登録を確定してください。":"ファイルの登録が完了しました。")
        setSelected(null)
        if(input.current) input.current.value=""
      }
    } catch {
      if(!controller.signal.aborted) setError(reserved?
        "登録結果を確認できません。再アップロードの前に、一覧と未確定ファイルを確認してください。":
        "アップロードを開始できません。認証・権限・Storage設定をご確認ください。")
    } finally {
      if(operation.current===controller) operation.current=null
      if(!controller.signal.aborted){setBusy(false);setRevision(v=>v+1)}
    }
  }

  async function manage(fileId:string, action:"trash"|"restore"|"recover") {
    if(!ready || operation.current || (action==="recover"&&!canUpload)) return
    const label=action==="trash"?"ごみ箱へ移動":action==="restore"?"復元":"登録確定"
    if(action!=="recover" && !window.confirm(label+"しますか？")) return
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

  return <section className="space-y-3 rounded-md border p-3 text-left">
    <h3 className="font-semibold">案件フォルダ（テスト）</h3>
    {loading?<p role="status" className="text-sm">ファイル一覧を取得中...</p>:!ready?<p className="text-sm text-amber-700">非公開Storageの設定を確認してください。</p>:null}
    {error&&<p role="alert" className="text-sm text-destructive">{error}</p>}
    {notice&&<p role="status" className="text-sm text-green-700">{notice}</p>}
    {!loading&&ready&&files.every(file=>file.trashed_at)&&!error&&<p className="text-sm text-muted-foreground">ファイルがありません。</p>}
    {files.filter(file=>!file.trashed_at).map(file=><div key={file.id} className="flex items-center gap-2 border-b pb-2 text-sm">
      <div className="min-w-0 flex-1 break-all"><p>{file.file_name}</p><p className="text-xs text-muted-foreground">{(file.file_size/1024).toFixed(1)} KB{!file.available?" / 実ファイルなし":""}</p></div>
      <div className="flex flex-wrap gap-1"><Button type="button" size="sm" variant="outline" disabled={busy||!ready||!file.available} onClick={()=>void download(file.id)}>ダウンロード</Button>
      {file.can_manage&&<Button type="button" size="sm" variant="outline" disabled={busy||!ready} onClick={()=>void manage(file.id,"trash")}>ごみ箱へ</Button>}</div>
    </div>)}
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
    {canUpload&&<div className="space-y-2">
      <Input ref={input} type="file" accept=".pdf,.ai,.eps,.zip,.jpg,.jpeg,.png" disabled={busy||loading||!ready}
        onChange={event=>{setSelected(event.target.files?.[0]??null);setError("");setNotice("")}} />
      <Button type="button" disabled={!selected||busy||loading||!ready} onClick={()=>void upload()}>{busy?"処理中...":"アップロード実行"}</Button>
      <Button type="button" variant="outline" disabled={!selected||busy||loading||!ready} onClick={()=>void upload(true)}>転送のみ（復旧テスト）</Button>
      <p className="text-xs text-muted-foreground">PDF・AI・EPS・ZIP・JPG・JPEG・PNG / 最大50MB。テストファイルのみ。削除はごみ箱への移動です。</p>
    </div>}
    <Button type="button" size="sm" variant="ghost" disabled={busy||loading} onClick={()=>{setError("");setRevision(v=>v+1)}}>一覧を更新</Button>
  </section>
}
