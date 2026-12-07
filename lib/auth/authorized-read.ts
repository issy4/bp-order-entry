import "server-only"
import { NextRequest, NextResponse } from "next/server"
import { authTestConfig } from "./erp-session"
import { requireOrderPermission, OrderAccessError } from "./authorization"
import { ReadPermissionDenied, type OrderPermission } from "./employee-session-db"

export const noStore = { "Cache-Control": "private, no-store" }

export function readJson(body: unknown, status = 200) {
  return NextResponse.json(body, { status, headers: noStore })
}

export async function authorizedRead(
  request: NextRequest,
  permission: OrderPermission,
  handler: (session: Awaited<ReturnType<typeof requireOrderPermission>>) => Promise<NextResponse>,
) {
  const config = authTestConfig()
  const origin = request.headers.get("origin")
  if (!config || request.nextUrl.origin !== config.appOrigin ||
      (origin && origin !== config.appOrigin) || request.headers.get("sec-fetch-site") === "cross-site") {
    return readJson({ error: "Access denied" }, 403)
  }
  try {
    const session = await requireOrderPermission(permission)
    return await handler(session)
  } catch (error) {
    const status = error instanceof OrderAccessError ? error.status : error instanceof ReadPermissionDenied ? 403 : 503
    return readJson({ error: status === 401 ? "Authentication required" : status === 403 ? "Permission denied" : "Service unavailable" }, status)
  }
}
