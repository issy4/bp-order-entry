import { NextRequest, NextResponse } from "next/server"

// Authentication-only test. All business routes remain closed, including
// requests using an already-authenticated cookie.
export function proxy(request: NextRequest) {
  const path = request.nextUrl.pathname
  const allowedOrigin = process.env.ORDER_ENTRY_AUTH_TEST_APP_ORIGIN
  const testOrigin = process.env.ORDER_ENTRY_AUTH_TEST_SUPABASE_ORIGIN
  if (process.env.ORDER_ENTRY_AUTH_TEST_ENABLED === "true" &&
      process.env.ORDER_ENTRY_NOTIFICATIONS_ENABLED === "false" &&
      !!allowedOrigin && request.nextUrl.origin === allowedOrigin &&
      !!testOrigin && process.env.NEXT_PUBLIC_SUPABASE_URL === testOrigin &&
      (path === "/auth-test" || path === "/api/orders/auth/session" || path === "/api/orders/auth/permissions" || path.startsWith("/_next/static/"))) {
    return NextResponse.next()
  }
  return new NextResponse("業務画面は現在停止中です。認証連携を検証しています。", {
    status: 503,
    headers: {
      "Content-Type": "text/plain; charset=utf-8",
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff",
    },
  })
}
