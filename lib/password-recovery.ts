// パスワード再設定のメールのリンクから来たかどうか。
// Supabase のクライアントは作られるときに URL の # を読んで消すので、その前に控える（lib/supabase.ts から読み込む）。
const KEY = 'colabo_password_recovery'

const hash =
  typeof window !== 'undefined' ? new URLSearchParams(window.location.hash.slice(1)) : null

/** この読み込みが、再設定のリンクを開いた直後かどうか */
export const arrivedByRecovery = hash?.get('type') === 'recovery'

/** リンクが期限切れ・使用済みなどで戻ってきたかどうか */
export const arrivedWithLinkError = Boolean(hash?.get('error_code') || hash?.get('error'))

/** 再読み込みしても入力欄を出せるように、このタブだけで覚える */
export function setRecoveryPending(pending: boolean): void {
  try {
    if (pending) sessionStorage.setItem(KEY, '1')
    else sessionStorage.removeItem(KEY)
  } catch {
    // sessionStorage が使えない環境では覚えない
  }
}

export function isRecoveryPending(): boolean {
  try {
    return arrivedByRecovery || sessionStorage.getItem(KEY) === '1'
  } catch {
    return arrivedByRecovery
  }
}

if (arrivedByRecovery) setRecoveryPending(true)
if (arrivedWithLinkError) setRecoveryPending(false)
