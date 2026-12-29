// ログイン後に、共有リンクで見ていた募集へ戻るための記録。
// Google ログインは別のページへ移って戻ってくるので、押した時点でブラウザに残す。
// 保存するのは募集の ID だけにする（任意の URL へは飛ばさない）。
const KEY = 'colabo_return_exp'
const TTL_MS = 30 * 60 * 1000

/** 募集の ID があればログイン画面の URL に付ける */
export function loginHref(expId?: string | null): string {
  return expId ? `/login?exp=${encodeURIComponent(expId)}` : '/login'
}

export function experimentHref(expId?: string | null): string {
  return expId ? `/?exp=${encodeURIComponent(expId)}` : '/'
}

/** ログインを始めるときに呼ぶ。ID がなければ、前の記録を消す */
export function saveReturnExp(expId: string | null): void {
  try {
    if (expId) localStorage.setItem(KEY, JSON.stringify({ id: expId, at: Date.now() }))
    else localStorage.removeItem(KEY)
  } catch {
    // localStorage が使えない環境では戻り先を覚えない
  }
}

/** 記録があれば一度だけ返す */
export function takeReturnExp(): string | null {
  try {
    const raw = localStorage.getItem(KEY)
    if (!raw) return null
    localStorage.removeItem(KEY)
    const { id, at } = JSON.parse(raw)
    return typeof id === 'string' && Date.now() - at < TTL_MS ? id : null
  } catch {
    return null
  }
}
