// 参加者へのお知らせメールを頼む（ブラウザ側）
import { supabase } from '@/lib/supabase'
import type { NotifyKind } from '@/lib/notification-mail'

/**
 * 送れなかった人がいれば、募集者に見せる文章を返す（全員に送れたら null）。
 * メールの失敗で元の操作を止めないように、例外は投げない。
 */
export async function notifyParticipants(input: {
  experimentId: string
  kind: NotifyKind
  applicationIds: string[]
  oldTimes?: Record<string, string>
}): Promise<string | null> {
  if (input.applicationIds.length === 0) return null
  const fallback = 'お知らせメールを送れませんでした。参加者管理で連絡先を確認して、直接連絡してください。'
  try {
    const { data } = await supabase.auth.getSession()
    const res = await fetch('/api/experiments/notify', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${data.session?.access_token ?? ''}`,
      },
      body: JSON.stringify(input),
    })
    const result = await res.json().catch(() => null)
    if (!res.ok || !result) return fallback

    const unsent: { name: string; email: string; reason: string }[] = result.unsent ?? []
    if (unsent.length === 0) return null
    const reason = unsent.some((u) => u.reason === 'limit') ? '（1日の送信上限に達しました）' : ''
    return (
      `次の方にはお知らせメールを送れませんでした${reason}。直接連絡してください。\n\n` +
      unsent.map((u) => `${u.name}: ${u.email || 'メールアドレス不明'}`).join('\n')
    )
  } catch (error) {
    console.error('Notify participants error:', error)
    return fallback
  }
}

/** 予約したことを募集者に知らせる。失敗しても予約には影響させないので、結果は待たない */
export async function notifyOwnerOfBooking(experimentId: string): Promise<void> {
  try {
    const { data } = await supabase.auth.getSession()
    await fetch('/api/applications/notify-owner', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${data.session?.access_token ?? ''}`,
      },
      body: JSON.stringify({ experimentId }),
      keepalive: true,
    })
  } catch (error) {
    console.error('Notify owner error:', error)
  }
}
