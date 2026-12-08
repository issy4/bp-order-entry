import { NextRequest, NextResponse } from "next/server"

// Isolated test-order registration and read APIs. All unlisted business routes remain closed.
export function proxy(request: NextRequest) {
  const path = request.nextUrl.pathname
  const allowedOrigin = process.env.ORDER_ENTRY_AUTH_TEST_APP_ORIGIN
  const testOrigin = process.env.ORDER_ENTRY_AUTH_TEST_SUPABASE_ORIGIN
  if (process.env.ORDER_ENTRY_AUTH_TEST_ENABLED === "true" &&
      process.env.ORDER_ENTRY_NOTIFICATIONS_ENABLED === "false" &&
      !!allowedOrigin && request.nextUrl.origin === allowedOrigin &&
      !!testOrigin && process.env.NEXT_PUBLIC_SUPABASE_URL === testOrigin &&
      (path === "/" || path === "/orders" || /^\/orders\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(path) || path === "/auth-test" || path === "/api/orders/auth/session" || path === "/api/orders/auth/permissions" || path === "/api/search-customers" || path === "/api/get-sales-persons" || path === "/api/orders/read" || path === "/api/orders/page" || path === "/api/orders/create" || path === "/api/orders/notifications/complete" || path === "/api/orders/detail" || path === "/api/orders/files" || path === "/api/orders/files/upload" || path === "/api/orders/files/download" || path === "/api/orders/files/manage" || path === "/api/orders/export" || path.startsWith("/_next/static/"))) {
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
