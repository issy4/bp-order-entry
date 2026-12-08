"use client"

import { useEffect, useRef, useState } from "react"
import { Input } from "@/components/ui/input"
import { Button } from "@/components/ui/button"
import { OrderFilesTest } from "./OrderFilesTest"

type Row = { id: string; order_number: string | null; customer_name: string | null; product_name: string | null; sales_user_code: string | null; order_date: string | null }

type Detail = Row & { customer_code: string | null; salesperson_name: string | null }

export function OrderListPreview({ revision = 0, permissions, getAccessToken }: { revision?: number; permissions:string[];getAccessToken:()=>string|null }) {
  const [query, setQuery] = useState("")
  const [offset, setOffset] = useState(0)
  const [rows, setRows] = useState<Row[]>([])
  const [hasMore, setHasMore] = useState(false)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState("")
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [detail, setDetail] = useState<Detail | null>(null)
  const [detailError, setDetailError] = useState("")
  const [detailLoading, setDetailLoading] = useState(false)
  const [exporting,setExporting] = useState(false)
  const [exportError,setExportError] = useState("")
  const csvRequest=useRef<AbortController|null>(null)
  useEffect(()=>()=>{csvRequest.current?.abort()},[])
  async function downloadCsv() {
    if(exporting || csvRequest.current || !permissions.includes("order.export")) return
    const controller=new AbortController()
    csvRequest.current=controller
    setExporting(true);setExportError("")
    try {
      const response=await fetch("/api/orders/export",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({query}),cache:"no-store",credentials:"same-origin",signal:controller.signal})
      if(!response.ok)throw new Error("export failed")
      const blob=await response.blob()
      if(controller.signal.aborted)return
      const url=URL.createObjectURL(blob)
      try {
        const link=document.createElement("a")
        link.href=url;link.download="order-test.csv"
        document.body.appendChild(link);link.click();link.remove()
      } finally { setTimeout(()=>URL.revokeObjectURL(url),1000) }
    } catch { if(!controller.signal.aborted)setExportError("CSV出力に失敗しました。権限または検索条件をご確認ください。") }
    finally {if(csvRequest.current===controller)csvRequest.current=null;if(!controller.signal.aborted)setExporting(false)}
  }

  useEffect(() => {
    let active = true
    const controller = new AbortController()
    setRows([])
    setHasMore(false)
    setLoading(true)
    setError("")
    const timer = setTimeout(async () => {
      try {
        const response = await fetch("/api/orders/read?" + new URLSearchParams({ query, offset: String(offset) }), { cache: "no-store", signal: controller.signal })
        if (!response.ok) throw new Error("read failed")
        const data = await response.json()
        if (!Array.isArray(data.orders)) throw new Error("invalid data")
        if (active) { setRows(data.orders); setHasMore(data.hasMore === true) }
      } catch { if (active) setError("受注一覧を取得できません。認証・権限をご確認ください。") }
      finally { if (active) setLoading(false) }
    }, 250)
    return () => { active = false; clearTimeout(timer); controller.abort() }
  }, [query, offset, revision])

  useEffect(() => {
    setDetail(null)
    setDetailError("")
    setDetailLoading(false)
    if (!selectedId) return
    const controller = new AbortController()
    let active = true
    setDetailLoading(true)
    void fetch("/api/orders/detail?" + new URLSearchParams({ id: selectedId }), { cache: "no-store", signal: controller.signal })
      .then(async response => {
        if (!response.ok) throw new Error("detail read failed")
        const data = await response.json()
        if (data.order?.id !== selectedId) throw new Error("invalid detail response")
        if (active) setDetail(data.order)
      })
      .catch(() => { if (active) setDetailError("案件詳細を取得できません。認証・権限をご確認ください。") })
      .finally(() => { if (active) setDetailLoading(false) })
    return () => { active = false; controller.abort() }
  }, [selectedId, revision])

  return (
    <section className="w-full space-y-4 rounded-lg border bg-card p-4 text-left">
      <div className="flex flex-wrap items-center justify-between gap-2"><h2 className="text-lg font-semibold">受注一覧（テスト）</h2>{permissions.includes("order.export")&&<Button type="button" size="sm" variant="outline" disabled={exporting} onClick={()=>void downloadCsv()}>{exporting?"出力中...":"CSV出力"}</Button>}</div>
      {exportError&&<p role="alert" className="text-sm text-destructive">{exportError}</p>}
      <Input aria-label="受注検索" placeholder="受注番号・顧客名・品名で検索" value={query} maxLength={100} onChange={event => { setQuery(event.target.value); setOffset(0) }} />
      {loading ? <p role="status">取得中...</p> : error ? <p role="alert" className="text-destructive">{error}</p> :
        rows.length === 0 ? <p className="text-muted-foreground">該当する受注はありません。</p> :
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead><tr className="border-b"><th className="p-2">受注番号</th><th className="p-2">顧客名</th><th className="p-2">品名</th><th className="p-2">受注日</th></tr></thead>
            <tbody>{rows.map(row => <tr key={row.id} className="border-b"><td className="p-2"><button type="button" className="text-primary underline underline-offset-2" onClick={() => setSelectedId(row.id)}>{row.order_number ?? "番号なし"}</button></td><td className="p-2">{row.customer_name ?? "—"}</td><td className="p-2">{row.product_name ?? "—"}</td><td className="p-2 whitespace-nowrap">{row.order_date ?? "—"}</td></tr>)}</tbody>
          </table>
        </div>}
      {selectedId && (
        <section className="space-y-3 rounded-md border p-3">
          <div className="flex items-center justify-between gap-2">
            <h3 className="font-semibold">案件詳細</h3>
            <Button type="button" variant="outline" size="sm" onClick={() => setSelectedId(null)}>閉じる</Button>
          </div>
          {detailLoading ? <p role="status">取得中...</p> : detailError ? <p role="alert" className="text-destructive">{detailError}</p> :
            detail && (
              <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-2 text-sm break-all">
                <dt>受注番号</dt><dd>{detail.order_number ?? "—"}</dd>
                <dt>顧客</dt><dd>{detail.customer_name ?? "—"}{detail.customer_code ? " (" + detail.customer_code + ")" : ""}</dd>
                <dt>品名</dt><dd>{detail.product_name ?? "—"}</dd>
                <dt>担当者</dt><dd>{detail.salesperson_name ?? detail.sales_user_code ?? "—"}</dd>
                <dt>受注日</dt><dd>{detail.order_date ?? "—"}</dd>
                <dt>案件ID</dt><dd className="text-xs text-muted-foreground">{detail.id}</dd>
              </dl>
            )}
          {detail?.id === selectedId && permissions.includes("file.read") && <OrderFilesTest key={selectedId} orderId={selectedId} canUpload={permissions.includes("file.upload")} getAccessToken={getAccessToken} />}
        </section>
      )}
      <div className="flex justify-between">
        <Button type="button" variant="outline" disabled={loading || offset === 0} onClick={() => setOffset(value => Math.max(0, value - 50))}>前へ</Button>
        <Button type="button" variant="outline" disabled={loading || !hasMore} onClick={() => setOffset(value => value + 50)}>次へ</Button>
      </div>
    </section>
  )
}
