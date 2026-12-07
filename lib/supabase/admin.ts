import "server-only"
import type { SupabaseClient } from "@supabase/supabase-js"

// Temporary lock: all legacy privileged business calls fail closed.
// Replace with per-operation authorization and scoped DB access before release.
export function createAdminClient(): SupabaseClient {
  throw new Error("Business database access is disabled in this integration branch")
}
