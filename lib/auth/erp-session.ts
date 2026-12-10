import "server-only"
import { createClient } from "@supabase/supabase-js"
import { cookies } from "next/headers"
import { verifyEmployeeSession } from "./employee-session-db"

export const ERP_SESSION_COOKIE = "__Host-oe_erp_access_token"

function exactHttpsOrigin(value: string | undefined): string | null {
  if (!value) return null
  try {
    const url = new URL(value)
    return url.protocol === "https:" && url.origin === value ? url.origin : null
  } catch { return null }
}

export function authTestConfig() {
  const appOrigin = exactHttpsOrigin(process.env.ORDER_ENTRY_AUTH_APP_ORIGIN)
  const erpOrigin = exactHttpsOrigin(process.env.ORDER_ENTRY_AUTH_ERP_ORIGIN)
  const supabaseOrigin = exactHttpsOrigin(process.env.NEXT_PUBLIC_SUPABASE_URL)
  const expectedOrigin = exactHttpsOrigin(process.env.ORDER_ENTRY_AUTH_SUPABASE_ORIGIN)
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
  if (process.env.ORDER_ENTRY_CUTOVER_ENABLED !== "true" ||
      process.env.ORDER_ENTRY_NOTIFICATIONS_ENABLED !== "false" ||
      !appOrigin || !erpOrigin || supabaseOrigin !== "https://pkwajxeegidydalcannz.supabase.co" || supabaseOrigin !== expectedOrigin ||
      !key) return null
  return { appOrigin, erpOrigin, supabaseOrigin, key }
}

// Authentication-only prototype: the existing employee-session predicate is
// not an authorization grant for order entry. Business routes stay disabled.
export async function verifyErpAccessToken(token: string) {
  const config = authTestConfig()
  if (!config) throw new Error("auth test configuration unavailable")
  if (!token || token.length > 3500 || !/^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/.test(token)) return null
  const client = createClient(config.supabaseOrigin, config.key, {
    global: { headers: { Authorization: "Bearer " + token } },
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  })
  const { data, error } = await client.auth.getUser(token)
  if (error) {
    if (error.status === 401 || error.status === 403 || error.status === 400) return null
    throw new Error("auth verification unavailable")
  }
  if (!data.user || data.user.is_anonymous) return null
  let claims: { exp?: number; iss?: string; sub?: string; role?: string; session_id?: string }
  try { claims = JSON.parse(Buffer.from(token.split(".")[1], "base64url").toString("utf8")) }
  catch { return null }
  if (!claims || claims.iss !== config.supabaseOrigin + "/auth/v1" ||
      claims.sub !== data.user.id || claims.role !== "authenticated" ||
      !claims.session_id || !Number.isSafeInteger(claims.exp)) return null
  const ttl = Math.min(15 * 60, Math.floor(claims.exp! - Date.now() / 1000))
  if (ttl <= 0) return null
  const allowed = await verifyEmployeeSession(config.supabaseOrigin, data.user.id, claims.session_id)
  if (allowed !== true) return null
  return { ttl, userId: data.user.id, sessionId: claims.session_id, supabaseOrigin: config.supabaseOrigin }
}

export async function getOrderErpSession() {
  const token = (await cookies()).get(ERP_SESSION_COOKIE)?.value
  return token ? verifyErpAccessToken(token) : null
}
