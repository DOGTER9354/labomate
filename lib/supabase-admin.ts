/**
 * サーバー専用の Supabase 管理クライアント（service_role）。
 * - API ルート（app/api/**）と、サーバー側のメタデータ生成からのみ import すること。クライアントコンポーネントから import しない。
 * - SUPABASE_SERVICE_ROLE_KEY は絶対に NEXT_PUBLIC_ を付けない（ブラウザに公開されてしまう）。
 */
import { createClient, type SupabaseClient } from '@supabase/supabase-js'

export class AdminConfigError extends Error {}

let cached: SupabaseClient | null = null

export function getAdminClient(): SupabaseClient {
  if (cached) return cached
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY
  if (!url || !key) {
    throw new AdminConfigError('SUPABASE_SERVICE_ROLE_KEY が設定されていません。')
  }
  cached = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } })
  return cached
}
