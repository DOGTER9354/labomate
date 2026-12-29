/**
 * 大学メールのドメイン判定。
 * バッジは大学メール認証（コード入力）だけで付く。ログインのメールは判定に使わない。
 */

const KEIO_DOMAINS = ['keio.jp', 'keio.ac.jp']

/** 慶應のメールか（サブドメインを含む。例: sfc.keio.ac.jp） */
export function isKeioEmail(email?: string | null): boolean {
  const domain = String(email ?? '').trim().toLowerCase().split('@')[1]
  if (!domain) return false
  return KEIO_DOMAINS.some((d) => domain === d || domain.endsWith('.' + d))
}
