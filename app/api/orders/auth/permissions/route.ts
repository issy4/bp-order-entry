import { NextRequest, NextResponse } from "next/server"
import { authTestConfig } from "@/lib/auth/erp-session"
import { getOrderAccess, OrderAccessError } from "@/lib/auth/authorization"

export const dynamic = "force-dynamic"
const headers = { "Cache-Control": "no-store" }

export async function GET(request: NextRequest) {
  const config = authTestConfig()
  const origin = request.headers.get("origin")
  if (!config || request.nextUrl.origin !== config.appOrigin ||
      (origin && origin !== config.appOrigin) || request.headers.get("sec-fetch-site") === "cross-site") {
    return NextResponse.json({ permissions: [] }, { status: 403, headers })
  }
  try {
    const access = await getOrderAccess()
    if (access.permissions.length === 0) throw new OrderAccessError(403)
    return NextResponse.json({ permissions: access.permissions }, { headers })
  } catch (error) {
    const status = error instanceof OrderAccessError ? error.status : 503
    return NextResponse.json({ permissions: [] }, { status, headers })
  }
}
