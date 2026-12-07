import { NextRequest, NextResponse } from "next/server"
import { cookies } from "next/headers"
import { authTestConfig, ERP_SESSION_COOKIE, getOrderErpSession, verifyErpAccessToken } from "@/lib/auth/erp-session"

export const dynamic = "force-dynamic"
const headers = { "Cache-Control": "no-store" }
const options = { httpOnly: true, secure: true, sameSite: "strict" as const, path: "/" }

function json(authenticated: boolean, status = 200) {
  return NextResponse.json({ authenticated }, { status, headers })
}

function permitted(request: NextRequest, mutation: boolean) {
  const config = authTestConfig()
  if (!config || request.nextUrl.origin !== config.appOrigin) return false
  const origin = request.headers.get("origin")
  if (mutation && origin !== config.appOrigin) return false
  if (origin && origin !== config.appOrigin) return false
  const site = request.headers.get("sec-fetch-site")
  return site !== "cross-site"
}

export async function GET(request: NextRequest) {
  if (!permitted(request, false)) return json(false, 403)
  try {
    const session = await getOrderErpSession()
    return json(!!session, session ? 200 : 401)
  } catch { return json(false, 503) }
}

export async function POST(request: NextRequest) {
  if (!permitted(request, true)) return json(false, 403)
  if (!request.headers.get("content-type")?.startsWith("application/json")) return json(false, 415)
  const store = await cookies()
  // A failed exchange must not leave an older valid session in place.
  store.set(ERP_SESSION_COOKIE, "", { ...options, maxAge: 0 })
  try {
    const body = await request.text()
    if (body.length > 4096) return json(false, 400)
    let token: unknown
    try { token = JSON.parse(body)?.accessToken } catch { return json(false, 400) }
    if (typeof token !== "string") return json(false, 400)
    const session = await verifyErpAccessToken(token)
    if (!session) return json(false, 401)
    store.set(ERP_SESSION_COOKIE, token, { ...options, maxAge: session.ttl })
    return json(true)
  } catch { return json(false, 503) }
}

export async function DELETE(request: NextRequest) {
  if (!permitted(request, true)) return json(false, 403)
  ;(await cookies()).set(ERP_SESSION_COOKIE, "", { ...options, maxAge: 0 })
  return json(false)
}
