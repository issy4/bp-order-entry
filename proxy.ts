import { NextRequest, NextResponse } from "next/server"

// Production cutover candidate; disabled until explicit release. All unlisted business routes remain closed.
export function proxy(request: NextRequest) {
  const path = request.nextUrl.pathname
  const allowedOrigin = process.env.ORDER_ENTRY_AUTH_APP_ORIGIN
  const productionOrigin = "https://pkwajxeegidydalcannz.supabase.co"
  if (process.env.ORDER_ENTRY_CUTOVER_ENABLED === "true" &&
      process.env.ORDER_ENTRY_NOTIFICATIONS_ENABLED === "true" &&
      !!allowedOrigin && request.nextUrl.origin === allowedOrigin &&
      process.env.ORDER_ENTRY_AUTH_SUPABASE_ORIGIN === productionOrigin && process.env.NEXT_PUBLIC_SUPABASE_URL === productionOrigin &&
      (path === "/" || path === "/orders" || /^\/orders\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(path) || path === "/auth-test" || path === "/api/orders/auth/session" || path === "/api/orders/auth/permissions" || path === "/api/search-customers" || path === "/api/get-sales-persons" || path === "/api/orders/read" || path === "/api/orders/page" || path === "/api/orders/create" || path === "/api/orders/notifications/complete" || path === "/api/cron/order-entry-notifications" || path === "/api/orders/detail" || path === "/api/orders/files" || path === "/api/orders/files/upload" || path === "/api/orders/files/download" || path === "/api/orders/files/manage" || path === "/api/orders/export" || path.startsWith("/_next/static/"))) {
    return NextResponse.next()
  }
  return new NextResponse("業務画面は現在停止中です。運用切替の承認を待っています。", {
    status: 503,
    headers: {
      "Content-Type": "text/plain; charset=utf-8",
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff",
    },
  })
}
