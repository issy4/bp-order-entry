import "server-only"
import postgres from "postgres"

const ROLE = "order_entry_app_runtime"
const PRODUCTION_REF = "pkwajxeegidydalcannz"
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
let sql: ReturnType<typeof postgres> | undefined

function getClient(expectedSupabaseOrigin: string) {
  const ref = /^https:\/\/([a-z0-9]+)\.supabase\.co$/.exec(expectedSupabaseOrigin)?.[1]
  const host = process.env.ORDER_ENTRY_AUTH_DB_HOST
  const user = process.env.ORDER_ENTRY_AUTH_DB_USER
  const password = process.env.ORDER_ENTRY_AUTH_DB_PASSWORD
  const ca = process.env.ORDER_ENTRY_AUTH_DB_CA
  if (ref !== PRODUCTION_REF || process.env.ORDER_ENTRY_CUTOVER_ENABLED !== "true" || !host || !/^aws-\d+-ap-northeast-1\.pooler\.supabase\.com$/.test(host) ||
      user !== ROLE + "." + ref || !password || !ca?.includes("-----BEGIN CERTIFICATE-----") ||
      process.env.ORDER_ENTRY_AUTH_DB_ENABLED !== "true" ||
      process.env.ORDER_ENTRY_NOTIFICATIONS_ENABLED !== "false") {
    throw new Error("employee verifier configuration unavailable")
  }

  if (!sql) {
    sql = postgres({
      host, port: 6543, database: "postgres", username: user, password,
      ssl: { ca, rejectUnauthorized: true, servername: host },
      prepare: false, fetch_types: false, max: 2, connect_timeout: 5,
      idle_timeout: 20, max_lifetime: 300,
    })
  }
  return sql
}

// Call only after Auth has validated the token. Never accept these identifiers
// directly from an untrusted request. The function grants no business permission.
export async function verifyEmployeeSession(expectedSupabaseOrigin: string, userId: string, sessionId: string): Promise<boolean> {
  if (!UUID.test(userId) || !UUID.test(sessionId)) return false
  const client = getClient(expectedSupabaseOrigin)
  try {
    const rows = await client<{ allowed: boolean }[]>`
      select case when current_user::text = ${ROLE}
        then order_entry_security.verify_employee_session(${userId}::uuid, ${sessionId}::uuid)
        else false end as allowed
    `
    return rows.length === 1 && rows[0]?.allowed === true
  } catch {
    // Do not disclose SQL errors, connection credentials or user identifiers.
    throw new Error("employee session verification unavailable")
  }
}

const PERMISSIONS = ["customer.search", "salesperson.read", "order.read", "order.create", "file.read", "file.upload", "file.delete", "order.export"] as const
export type OrderPermission = typeof PERMISSIONS[number]

export async function getEmployeePermissions(expectedSupabaseOrigin: string, userId: string, sessionId: string): Promise<OrderPermission[]> {
  if (!UUID.test(userId) || !UUID.test(sessionId)) return []
  const client = getClient(expectedSupabaseOrigin)
  try {
    const rows = await client<{ permissions: unknown }[]>`
      select to_jsonb(case when current_user::text = ${ROLE}
        then order_entry_security.get_employee_permissions(${userId}::uuid, ${sessionId}::uuid)
        else array[]::text[] end) as permissions
    `
    const values = rows[0]?.permissions
    if (rows.length !== 1 || !Array.isArray(values) ||
        !values.every(value => typeof value === "string" && (PERMISSIONS as readonly string[]).includes(value))) {
      throw new Error("invalid permission result")
    }
    return values as OrderPermission[]
  } catch {
    throw new Error("employee permission verification unavailable")
  }
}

type ReadSession = { supabaseOrigin: string; userId: string; sessionId: string }
export type CustomerOption = { id: string; customer_code: string | null; customer_name: string }
export type SalespersonOption = { id: string; user_code: string; name: string }
export type OrderSummary = { id: string; order_number: string | null; customer_name: string | null; product_name: string | null; sales_user_code: string | null; order_date: string | null; created_at: string | null }

export class ReadPermissionDenied extends Error {}

async function readResult<T>(run: () => PromiseLike<{ result: unknown }[]>): Promise<T[]> {
  let rows: { result: unknown }[]
  try { rows = await run() } catch { throw new Error("business read unavailable") }
  if (rows.length !== 1) throw new Error("invalid read response")
  if (rows[0].result === null) throw new ReadPermissionDenied("Permission denied")
  if (!Array.isArray(rows[0].result)) throw new Error("invalid read response")
  return rows[0].result as T[]
}

export function searchCustomers(session: ReadSession, query: string) {
  const db = getClient(session.supabaseOrigin)
  return readResult<CustomerOption>(() => db<{ result: unknown }[]>`
    select case when current_user::text = ${ROLE} then
      order_entry_security.search_customers(${session.userId}::uuid,${session.sessionId}::uuid,${query}) else null end as result
  `)
}

export function listSalespeople(session: ReadSession) {
  const db = getClient(session.supabaseOrigin)
  return readResult<SalespersonOption>(() => db<{ result: unknown }[]>`
    select case when current_user::text = ${ROLE} then
      order_entry_security.list_salespeople(${session.userId}::uuid,${session.sessionId}::uuid) else null end as result
  `)
}

export function listOrders(session: ReadSession, query: string, offset: number) {
  const db = getClient(session.supabaseOrigin)
  return readResult<OrderSummary>(() => db<{ result: unknown }[]>`
    select case when current_user::text = ${ROLE} then
      order_entry_security.list_orders(${session.userId}::uuid,${session.sessionId}::uuid,${query},${offset}::integer) else null end as result
  `)
}

export type TestOrderInput = { orderNumber: string; customerId: string; salespersonId: string; productName: string; orderDate: string }

export async function createTestOrder(session: ReadSession, input: TestOrderInput & {expectedFiles:number}): Promise<{ status: string; id?: string }> {
  const db = getClient(session.supabaseOrigin)
  const rows = await db<{ result: { status: string; id?: string } | null }[]>`
    select case when current_user::text = ${ROLE} then
      order_entry_security.create_test_order_with_notification(${session.userId}::uuid,${session.sessionId}::uuid,
        ${input.orderNumber},${input.customerId}::uuid,${input.salespersonId}::uuid,${input.productName},${input.orderDate}::date,${input.expectedFiles}::integer)
      else null end as result
  `
  if (rows.length !== 1 || !rows[0].result || typeof rows[0].result.status !== "string") throw new Error("invalid create response")
  return rows[0].result
}

export type OrderDetail = OrderSummary & { customer_code: string | null; customer_id: string | null; salesperson_id: string | null; salesperson_name: string | null }

export async function getOrderDetail(session: ReadSession, id: string): Promise<OrderDetail | null> {
  const db = getClient(session.supabaseOrigin)
  const rows = await db<{ result: { status: string; order?: OrderDetail | null } | null }[]>`
    select case when current_user::text = ${ROLE} then
      order_entry_security.get_order_detail(${session.userId}::uuid,${session.sessionId}::uuid,${id}::uuid) else null end as result
  `
  if (rows.length !== 1 || !rows[0].result) throw new Error("invalid detail response")
  if (rows[0].result.status === "denied") throw new ReadPermissionDenied("Permission denied")
  if (rows[0].result.status !== "ok" || rows[0].result.order === undefined) throw new Error("invalid detail response")
  return rows[0].result.order
}

export type FileRow = { id: string; file_name: string; file_size: number; created_at: string; available: boolean }
export type PendingFile = { id: string; original_name: string; expected_size: number; expires_at: string; uploaded: boolean }
type FileWorkflowResult = { status: string; id?: string; path?: string; ready?: boolean; files?: FileRow[]; pending?: PendingFile[]; file?: { path: string; name: string } | null }

async function fileResult(run: () => PromiseLike<{ result: FileWorkflowResult | null }[]>): Promise<FileWorkflowResult> {
  const rows = await run()
  const result = rows[0]?.result
  if (rows.length !== 1 || !result || typeof result.status !== "string") throw new Error("file workflow unavailable")
  return result
}
export function reserveFileUpload(session: ReadSession, orderId: string, name: string, size: number) {
  const db = getClient(session.supabaseOrigin)
  return fileResult(() => db<{ result: FileWorkflowResult | null }[]>`
    select case when current_user::text = ${ROLE} then order_entry_security.reserve_file_upload(
      ${session.userId}::uuid,${session.sessionId}::uuid,${orderId}::uuid,${name},${size}::bigint) else null end as result
  `)
}
export function finalizeFileUpload(session: ReadSession, id: string) {
  const db = getClient(session.supabaseOrigin)
  return fileResult(() => db<{ result: FileWorkflowResult | null }[]>`
    select case when current_user::text = ${ROLE} then order_entry_security.finalize_file_upload(
      ${session.userId}::uuid,${session.sessionId}::uuid,${id}::uuid) else null end as result
  `)
}
export function listOrderFiles(session: ReadSession, orderId: string) {
  const db = getClient(session.supabaseOrigin)
  return fileResult(() => db<{ result: FileWorkflowResult | null }[]>`
    select case when current_user::text = ${ROLE} then order_entry_security.list_order_files(
      ${session.userId}::uuid,${session.sessionId}::uuid,${orderId}::uuid) else null end as result
  `)
}
export function getFileDownload(session: ReadSession, id: string) {
  const db = getClient(session.supabaseOrigin)
  return fileResult(() => db<{ result: FileWorkflowResult | null }[]>`
    select case when current_user::text = ${ROLE} then order_entry_security.get_file_download(
      ${session.userId}::uuid,${session.sessionId}::uuid,${id}::uuid) else null end as result
  `)
}

export function changeFileTrash(session: ReadSession, orderId: string, fileId: string, action: "trash" | "restore") {
  const db = getClient(session.supabaseOrigin)
  return fileResult(() => db<{ result: FileWorkflowResult | null }[]>`
    select case when current_user::text = ${ROLE} then order_entry_security.change_file_trash(
      ${session.userId}::uuid,${session.sessionId}::uuid,${orderId}::uuid,${fileId}::uuid,${action}) else null end as result
  `)
}
export function recoverFileUpload(session: ReadSession, orderId: string, fileId: string) {
  const db = getClient(session.supabaseOrigin)
  return fileResult(() => db<{ result: FileWorkflowResult | null }[]>`
    select case when current_user::text = ${ROLE} then order_entry_security.recover_file_upload(
      ${session.userId}::uuid,${session.sessionId}::uuid,${orderId}::uuid,${fileId}::uuid) else null end as result
  `)
}
export function exportTestOrders(session: ReadSession, query: string) {
  const db = getClient(session.supabaseOrigin)
  return readResult<OrderSummary & { customer_code: string | null }>(() => db<{ result: unknown }[]>`
    select case when current_user::text = ${ROLE} then order_entry_security.export_test_orders(
      ${session.userId}::uuid,${session.sessionId}::uuid,${query}) else null end as result
  `)
}

type OrderFilters=import("@/lib/order-filters").OrderFilters
export type FilteredOrder=OrderSummary & {customer_code:string|null;salesperson_name:string|null}
type PageResult={status:string;orders?:FilteredOrder[];total?:number;salespeople?:{user_code:string;name:string}[]}
export async function pageTestOrders(session:ReadSession,filters:OrderFilters,page:number):Promise<PageResult>{
 const db=getClient(session.supabaseOrigin)
 const rows=await db<{result:PageResult|null}[]>`
 select case when current_user::text=${ROLE} then order_entry_security.page_test_orders(${session.userId}::uuid,${session.sessionId}::uuid,${db.json(filters)}::jsonb,${page}::integer) else null end as result
 `
 if(rows.length!==1||!rows[0].result||typeof rows[0].result.status!=="string")throw new Error("page unavailable")
 return rows[0].result
}
export function exportFilteredTestOrders(session:ReadSession,filters:OrderFilters){
 const db=getClient(session.supabaseOrigin)
 return readResult<FilteredOrder>(()=>db<{result:unknown}[]>`
 select case when current_user::text=${ROLE} then order_entry_security.export_filtered_test_orders(${session.userId}::uuid,${session.sessionId}::uuid,${db.json(filters)}::jsonb) else null end as result
 `)
}

export async function completeTestOrderNotification(session:ReadSession,orderId:string):Promise<{status:string}>{
 const db=getClient(session.supabaseOrigin)
 const rows=await db<{result:{status:string}|null}[]>`select case when current_user::text=${ROLE} then order_entry_security.complete_test_order_notification(${session.userId}::uuid,${session.sessionId}::uuid,${orderId}::uuid) else null end as result`
 if(rows.length!==1||!rows[0].result||typeof rows[0].result.status!=="string")throw new Error("notification preparation unavailable")
 return rows[0].result
}
