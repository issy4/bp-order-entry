import "server-only"
import { getOrderErpSession } from "./erp-session"
import { getEmployeePermissions, type OrderPermission } from "./employee-session-db"

export class OrderAccessError extends Error {
  constructor(public readonly status: 401 | 403) {
    super(status === 401 ? "Authentication required" : "Permission denied")
  }
}

export async function getOrderAccess() {
  const session = await getOrderErpSession()
  if (!session) throw new OrderAccessError(401)
  const permissions = await getEmployeePermissions(session.supabaseOrigin, session.userId, session.sessionId)
  return { session, permissions }
}

// Server-side check for each operation. Resource-level checks must additionally
// be enforced by the operation itself. Do not expose the session to the browser.
export async function requireOrderPermission(permission: OrderPermission) {
  const access = await getOrderAccess()
  if (!access.permissions.includes(permission)) throw new OrderAccessError(403)
  return access.session
}
