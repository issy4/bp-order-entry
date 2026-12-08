import { NextRequest } from "next/server"
import { authTestConfig } from "@/lib/auth/erp-session"
import { authorizedRead, readJson } from "@/lib/auth/authorized-read"
import { createTestOrder } from "@/lib/auth/employee-session-db"

export const dynamic = "force-dynamic"
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
function validDate(value: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value) || value < "2000-01-01" || value > "2100-12-31") return false
  const date = new Date(value + "T00:00:00Z")
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value
}

export async function POST(request: NextRequest) {
  const config = authTestConfig()
  if (!config || request.headers.get("origin") !== config.appOrigin)
    return readJson({ error: "Access denied" }, 403)
  if (request.headers.get("content-type")?.split(";")[0].trim().toLowerCase() !== "application/json")
    return readJson({ error: "Unsupported media type" }, 415)
  return authorizedRead(request, "order.create", async session => {
    const text = await request.text()
    if (text.length > 4096) return readJson({ error: "Request too large" }, 413)
    let body: unknown
    try { body = JSON.parse(text) } catch { return readJson({ error: "Invalid JSON" }, 400) }
    if (!body || typeof body !== "object" || Array.isArray(body)) return readJson({ error: "Invalid input" }, 400)
    const input = body as Record<string, unknown>
    const { orderNumber, customerId, salespersonId, productName, orderDate, expectedFiles } = input
    if (Object.keys(input).length !== 6 || typeof expectedFiles !== 'number' || !Number.isInteger(expectedFiles) || expectedFiles<0 || expectedFiles>10 || typeof orderNumber !== "string" || !/^TEST-[A-Z0-9-]{1,59}$/.test(orderNumber.trim().toUpperCase()) ||
        typeof customerId !== "string" || !UUID.test(customerId) || typeof salespersonId !== "string" || !UUID.test(salespersonId) ||
        typeof productName !== "string" || !productName.trim() || productName.trim().length > 200 ||
        typeof orderDate !== "string" || !validDate(orderDate)) return readJson({ error: "入力内容を確認してください。受注番号はTEST-で始めてください。" }, 400)
    const result = await createTestOrder(session, { orderNumber, customerId, salespersonId, productName, orderDate, expectedFiles })
    if (result.status === "created" && typeof result.id === "string" && UUID.test(result.id))
      return readJson({ success: true, id: result.id }, 201)
    if (result.status === "duplicate") return readJson({ error: "同じ受注番号が登録されています。受注一覧を確認してください。" }, 409)
    if (result.status === "denied") return readJson({ error: "登録権限がありません。" }, 403)
    if (["invalid","invalid_customer","invalid_salesperson"].includes(result.status))
      return readJson({ error: "顧客・担当者・入力内容を確認してください。" }, 400)
    return readJson({ error: "登録結果を確認できません。" }, 503)
  })
}
