"use client"

import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from "react"
import Link from "next/link"
import { OrderEntryForm } from "@/components/order-entry-form"
import { OrdersScreen } from "./OrdersScreen"
import { OrderDetailScreen } from "./OrderDetailScreen"
import { Button } from "@/components/ui/button"

const sessionPath = "/api/orders/auth/session"
type Phase = "waiting" | "verified" | "denied"

type AuthContextValue={permissions:string[];getAccessToken:()=>string|null}
const AuthContext=createContext<AuthContextValue|null>(null)
export function OrderAuthProvider({erpOrigin,children}:{erpOrigin:string;children:ReactNode}){

  const [phase, setPhase] = useState<Phase>("waiting")
  const [message, setMessage] = useState("ERP-Proの認証を確認しています。")
  const [permissionMessage, setPermissionMessage] = useState("")
  const [permissions, setPermissions] = useState<string[]>([])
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
      revoked=true
      setPhase("denied")
      setMessage("ERP-Proのメニューから起動してください。")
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

    function onPageHide(){accessToken.current=null;exchange.abort();revoked=true;verified=false}
    function onPageShow(event:PageTransitionEvent){if(event.persisted)window.location.reload()}
    window.addEventListener("pagehide",onPageHide)
    window.addEventListener("pageshow",onPageShow)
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
          if (active && !revoked && (!response.ok || data.authenticated !== true)) fail("社員セッションが無効になりました。")
        })
        .catch(() => {if(active&&!revoked)fail("社員セッションの確認に失敗しました。")})
    }, 3000)
    return () => {
      active = false
      accessToken.current = null
      exchange.abort()
      window.clearInterval(timer)
      window.removeEventListener("message", receive)
      window.removeEventListener("pagehide",onPageHide)
      window.removeEventListener("pageshow",onPageShow)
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

  if(phase!=="verified"||permissions.length===0) return (
    <main className="min-h-screen px-4 py-16">
      <section className="mx-auto max-w-lg space-y-4 rounded-xl border bg-card p-8 text-center">
        <h1 className="text-xl font-bold">受注登録システム</h1>
        <p role="status" className={phase==="denied"?"text-destructive":"text-muted-foreground"}>{phase==="verified"?permissionMessage:message}</p>
      </section>
    </main>
  )
  return <AuthContext.Provider value={{permissions,getAccessToken:()=>accessToken.current}}>{children}</AuthContext.Provider>
}

export function OrderAuthBridge({view="registration",orderId}:{view?:"registration"|"list"|"detail";orderId?:string}){
  const auth=useContext(AuthContext)
  if(!auth)return <main className="p-8 text-center">ERP-Proのメニューから起動してください。</main>
  const {permissions,getAccessToken}=auth
  const canRead=permissions.includes("order.read")
  const canCreate=permissions.includes("order.create")&&permissions.includes("customer.search")&&permissions.includes("salesperson.read")
  if(view==="list"&&canRead)return <OrdersScreen permissions={permissions}/>
  if(view==="detail"&&canRead&&orderId)return <OrderDetailScreen id={orderId} permissions={permissions} getAccessToken={getAccessToken}/>
  if(view==="registration"&&canCreate)return (
    <main className="min-h-screen bg-background flex flex-col items-center p-4">
      <div className="w-full max-w-md">
        {canRead&&<div className="mb-4 flex justify-end"><Button variant="outline" asChild><Link prefetch={false} href="/orders">受注一覧</Link></Button></div>}
        <div className="text-center mb-8"><h1 className="text-3xl font-bold text-foreground">受注情報登録</h1><p className="text-sm text-muted-foreground mt-2">受注情報を入力してください</p></div>
        <div className="bg-card border border-border rounded-lg shadow-sm p-6 sm:p-8">
          <OrderEntryForm previewOnly={false} canUpload={permissions.includes("file.upload")&&permissions.includes("file.read")&&canRead} getAccessToken={getAccessToken}/>
        </div>
        <p className="mt-4 text-xs text-muted-foreground text-center">テスト環境：受注番号はTEST-で始めてください。通知は停止中です。</p>
      </div>
    </main>
  )
  return <main className="mx-auto max-w-lg p-8 text-center"><p role="alert">この画面を利用する権限がありません。</p>{canRead&&<Button asChild variant="outline" className="mt-4"><Link prefetch={false} href="/orders">受注一覧へ</Link></Button>}{canCreate&&<Button asChild variant="outline" className="mt-4"><Link prefetch={false} href="/">受注登録へ</Link></Button>}</main>
}
