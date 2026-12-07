import { NextResponse } from "next/server"

// Temporary fail-closed lock for the integration development branch.
// Do not merge into production. Replace only after test credentials,
// per-request authentication/authorization, and notification isolation are verified.
export function proxy() {
  return new NextResponse(
    "開発環境は現在停止中です。テスト環境の分離と認証の確認後に利用できます。",
    {
      status: 503,
      headers: {
        "Content-Type": "text/plain; charset=utf-8",
        "Cache-Control": "no-store",
        "X-Content-Type-Options": "nosniff",
      },
    },
  )
}
