"use client"

import { useEffect, useState } from "react"
import { Input } from "@/components/ui/input"
import { Button } from "@/components/ui/button"

type Row = { id: string; order_number: string | null; customer_name: string | null; product_name: string | null; sales_user_code: string | null; order_date: string | null }

export function OrderListPreview() {
  const [query, setQuery] = useState("")
  const [offset, setOffset] = useState(0)
  const [rows, setRows] = useState<Row[]>([])
  const [hasMore, setHasMore] = useState(false)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState("")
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
  }, [query, offset])

  return (
    <section className="w-full space-y-4 rounded-lg border bg-card p-4 text-left">
      <h2 className="text-lg font-semibold">受注一覧（読み取りテスト）</h2>
      <Input aria-label="受注検索" placeholder="受注番号・顧客名・品名で検索" value={query} maxLength={100} onChange={event => { setQuery(event.target.value); setOffset(0) }} />
      {loading ? <p role="status">取得中...</p> : error ? <p role="alert" className="text-destructive">{error}</p> :
        rows.length === 0 ? <p className="text-muted-foreground">該当する受注はありません。</p> :
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead><tr className="border-b"><th className="p-2">受注番号</th><th className="p-2">顧客名</th><th className="p-2">品名</th><th className="p-2">受注日</th></tr></thead>
            <tbody>{rows.map(row => <tr key={row.id} className="border-b"><td className="p-2">{row.order_number ?? "—"}</td><td className="p-2">{row.customer_name ?? "—"}</td><td className="p-2">{row.product_name ?? "—"}</td><td className="p-2 whitespace-nowrap">{row.order_date ?? "—"}</td></tr>)}</tbody>
          </table>
        </div>}
      <div className="flex justify-between">
        <Button type="button" variant="outline" disabled={loading || offset === 0} onClick={() => setOffset(value => Math.max(0, value - 50))}>前へ</Button>
        <Button type="button" variant="outline" disabled={loading || !hasMore} onClick={() => setOffset(value => value + 50)}>次へ</Button>
      </div>
    </section>
  )
}
