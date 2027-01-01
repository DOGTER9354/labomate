// ログイン後に、共有リンクで見ていた募集やプロフィールへ戻るための記録。
// Google ログインは別のページへ移って戻ってくるので、押した時点でブラウザに残す。
// 保存するのは種類と ID だけにする（任意の URL へは飛ばさない）。
const KEY = 'colabo_return_exp'
const TTL_MS = 30 * 60 * 1000
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

export type ReturnTarget = { kind: 'exp' | 'u'; id: string }

/** ログイン画面の URL（?exp= / ?u=）から戻り先を読む */
export function returnTargetFromSearch(search: string): ReturnTarget | null {
  const params = new URLSearchParams(search)
  const profileId = params.get('u')
  if (profileId && UUID.test(profileId)) return { kind: 'u', id: profileId }
  const expId = params.get('exp')
  return expId ? { kind: 'exp', id: expId } : null
}

/** 今開いているページを戻り先にする */
export function currentReturnTarget(): ReturnTarget | null {
  const profileId = window.location.pathname.match(/^\/u\/([^/]+)$/)?.[1]
  if (profileId && UUID.test(profileId)) return { kind: 'u', id: profileId }
  return returnTargetFromSearch(window.location.search)
}

/** 戻り先があればログイン画面の URL に付ける */
export function loginHref(target?: ReturnTarget | null): string {
  return target ? `/login?${target.kind}=${encodeURIComponent(target.id)}` : '/login'
}

export function returnHref(target?: ReturnTarget | null): string {
  if (!target) return '/'
  const id = encodeURIComponent(target.id)
  return target.kind === 'u' ? `/u/${id}` : `/?exp=${id}`
}

/** ログインを始めるときに呼ぶ。戻り先がなければ、前の記録を消す */
export function saveReturnTarget(target: ReturnTarget | null): void {
  try {
    if (target) localStorage.setItem(KEY, JSON.stringify({ ...target, at: Date.now() }))
    else localStorage.removeItem(KEY)
  } catch {
    // localStorage が使えない環境では戻り先を覚えない
  }
}

/** 記録があれば一度だけ返す */
export function takeReturnTarget(): ReturnTarget | null {
  try {
    const raw = localStorage.getItem(KEY)
    if (!raw) return null
    localStorage.removeItem(KEY)
    const { kind, id, at } = JSON.parse(raw)
    if (typeof id !== 'string' || !(Date.now() - at < TTL_MS)) return null
    if (kind === 'u') return UUID.test(id) ? { kind, id } : null
    return { kind: 'exp', id }
  } catch {
    return null
  }
}
