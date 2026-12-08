"use client"

import { useEffect, useRef, useState } from "react"
import { OrderEntryForm } from "@/components/order-entry-form"
import { OrderListPreview } from "./OrderListPreview"

const sessionPath = "/api/orders/auth/session"
type Phase = "waiting" | "verified" | "denied"

export function OrderAuthBridge({ erpOrigin }: { erpOrigin: string }) {
  const [phase, setPhase] = useState<Phase>("waiting")
  const [message, setMessage] = useState("ERP-Proの認証を確認しています。")
  const [permissionMessage, setPermissionMessage] = useState("")
  const [permissions, setPermissions] = useState<string[]>([])
  const [revision, setRevision] = useState(0)
  // Existing ERP token, held only in memory for direct Storage transfer.
  const accessToken = useRef<string|null>(null)

  useEffect(() => {
    const parent = window.opener
    let active = true
    let revoked = false
    let exchanging = false
    let verified = false
    let pending = ""
    let deadline = 0
    const exchange = new AbortController()

    function fail(reason: string) {
      if (revoked) return
      revoked = true
      verified = false
      accessToken.current = null
      exchange.abort()
      if (active) {
        setPhase("denied")
        setMessage(reason)
      }
      void fetch(sessionPath, { method: "DELETE", credentials: "same-origin", cache: "no-store" }).catch(() => {})
    }

    if (!parent || parent.closed) {
      fail("ERP-Proのメニューから起動してください。")
      return
    }

    function send(type: string) {
      pending = crypto.randomUUID()
      deadline = Date.now() + 10000
      parent.postMessage({ type, nonce: pending }, erpOrigin)
    }

    async function receive(event: MessageEvent) {
      if (!active || revoked || event.source !== parent || event.origin !== erpOrigin) return
      const data = event.data
      if (data?.type === "order-entry:auth-revoked") {
        fail("ERP-Proの認証が解除されました。")
        return
      }
      if (!pending || data?.nonce !== pending || Date.now() > deadline) return
      if (data.type === "order-entry:auth-error") {
        fail("ERP-Proの認証を確認できません。")
        return
      }
      if (verified && data.type === "order-entry:auth-status") {
        pending = ""
        return
      }
      if (verified || exchanging || data.type !== "order-entry:auth-response" || typeof data.accessToken !== "string") return
      pending = ""
      exchanging = true
      try {
        const response = await fetch(sessionPath, {
          method: "POST", credentials: "same-origin", cache: "no-store",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ accessToken: data.accessToken }),
          signal: exchange.signal,
        })
        const result = await response.json()
        if (!active || revoked) {
          void fetch(sessionPath, { method: "DELETE", credentials: "same-origin", cache: "no-store" }).catch(() => {})
          return
        }
        if (!response.ok || result.authenticated !== true) {
          fail(response.status === 503 ? "社員セッションを確認できません（接続設定を確認してください）。" : "認証が拒否されました。")
          return
        }
        accessToken.current = data.accessToken
        verified = true
        setPhase("verified")
        setMessage("社員認証を確認しました。許可されたテスト業務を利用できます。")
      } catch { if (active && !revoked) fail("認証通信に失敗しました。") }
      finally { exchanging = false }
    }

    window.addEventListener("message", receive)
    send("order-entry:auth-request")
    const timer = window.setInterval(() => {
      if (revoked) return
      if (parent.closed) { fail("ERP-Proのタブが閉じられました。"); return }
      if (exchanging) return
      if (pending) {
        if (Date.now() > deadline) fail("ERP-Proからの認証応答がありません。")
        return
      }
      if (!verified) return
      send("order-entry:auth-check")
      void fetch(sessionPath, { credentials: "same-origin", cache: "no-store" })
        .then(async response => {
          const data = await response.json()
          if (!response.ok || data.authenticated !== true) fail("社員セッションが無効になりました。")
        })
        .catch(() => fail("社員セッションの確認に失敗しました。"))
    }, 3000)
    return () => {
      active = false
      accessToken.current = null
      exchange.abort()
      window.clearInterval(timer)
      window.removeEventListener("message", receive)
    }
  }, [erpOrigin])

  useEffect(() => {
    setPermissions([])
    setPermissionMessage("")
    if (phase !== "verified") return
    const controller = new AbortController()
    let active = true
    setPermissionMessage("受注業務の利用権限を確認しています。")
    void fetch("/api/orders/auth/permissions", { credentials: "same-origin", cache: "no-store", signal: controller.signal })
      .then(async response => {
        const result = await response.json()
        if (!active) return
        if (response.ok && Array.isArray(result.permissions) && result.permissions.every((p: unknown) => typeof p === "string")) {
          setPermissions(result.permissions)
          setPermissionMessage("受注業務の利用権限を確認しました。")
        } else {
          setPermissionMessage(response.status === 403 ? "受注業務の利用権限がありません。" : "利用権限を確認できません。")
        }
      }).catch(() => { if (active) setPermissionMessage("利用権限を確認できません。") })
    return () => { active = false; controller.abort() }
  }, [phase])

  const permissionLabels: Record<string, string> = {
    "customer.search": "顧客検索", "salesperson.read": "営業担当者取得",
    "order.read": "受注閲覧", "order.create": "受注登録",
    "file.read": "添付ファイル閲覧", "file.upload": "ファイル追加",
    "file.delete": "ファイル削除", "order.export": "CSV出力",
  }

  return (
    <section className="mx-auto max-w-lg space-y-4 rounded-xl border bg-card p-8 text-center">
      <h1 className="text-2xl font-bold">ERP-Pro 認証連携テスト</h1>
      <p role="status" className={phase === "verified" ? "text-green-700" : phase === "denied" ? "text-red-700" : "text-muted-foreground"}>{message}</p>
      {phase === "verified" && (
        <div className="space-y-2 rounded-md border p-4 text-sm">
          <p role="status">{permissionMessage}</p>
          {permissions.length > 0 && <ul className="space-y-1">{permissions.map(p => <li key={p}>{permissionLabels[p] ?? p}</li>)}</ul>}
          <p className="text-muted-foreground">権限の診断表示のみです。</p>
        </div>
      )}
      {phase === "verified" && permissions.includes("customer.search") && permissions.includes("salesperson.read") && (
        <div className="space-y-3 text-left">
          <h2 className="text-lg font-semibold">受注情報登録（テスト）</h2>
          <p className="text-sm text-muted-foreground">テスト受注番号はTEST-で始めてください。添付は登録後の案件詳細から操作できます。通知は停止中です。</p>
          <OrderEntryForm previewOnly={!permissions.includes("order.create")} onCreated={() => setRevision(value => value + 1)} />
        </div>
      )}
      {phase === "verified" && permissions.includes("order.read") && <OrderListPreview revision={revision} permissions={permissions} getAccessToken={()=>accessToken.current} />}
      <p className="text-sm text-muted-foreground">テスト受注と案件フォルダを利用できます。完全削除・通知は停止中です。</p>
    </section>
  )
}
