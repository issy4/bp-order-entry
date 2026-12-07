"use client"

import { useEffect, useState } from "react"

const sessionPath = "/api/orders/auth/session"
type Phase = "waiting" | "verified" | "denied"

export function OrderAuthBridge({ erpOrigin }: { erpOrigin: string }) {
  const [phase, setPhase] = useState<Phase>("waiting")
  const [message, setMessage] = useState("ERP-Proの認証を確認しています。")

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
        verified = true
        setPhase("verified")
        setMessage("社員認証を確認しました。業務画面はまだ利用できません。")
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
      exchange.abort()
      window.clearInterval(timer)
      window.removeEventListener("message", receive)
    }
  }, [erpOrigin])

  return (
    <section className="mx-auto max-w-lg space-y-4 rounded-xl border bg-card p-8 text-center">
      <h1 className="text-2xl font-bold">ERP-Pro 認証連携テスト</h1>
      <p role="status" className={phase === "verified" ? "text-green-700" : phase === "denied" ? "text-red-700" : "text-muted-foreground"}>{message}</p>
      <p className="text-sm text-muted-foreground">この画面では受注データの閲覧・登録・通知は実行できません。</p>
    </section>
  )
}
