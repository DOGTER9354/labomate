// 予約に関するお知らせメールの文面（サーバー専用）
import { escapeHtml, type Mail } from '@/lib/mail'
import { SITE_URL } from '@/lib/site'

export type NotifyKind = 'time_changed' | 'withdrawn' | 'cancelled'

/** お知らせは1日70通まで。Resend の無料枠（1日100通）のうち、残りは認証コード用 */
export const NOTIFY_DAILY_CAP = 70

/** 予約の受付は、合計が50通になるまで。残りは時間変更や中止の連絡に使う */
export const BOOKING_DAILY_CAP = 50

/** 変更前の日時はブラウザから受け取るので、枠の形のものだけ本文に入れる */
export const SLOT_TIME_PATTERN = /^\d{1,2}\/\d{1,2} \([日月火水木金土]\) \d{1,2}:\d{2}-\d{1,2}:\d{2}$/

type Content = {
  title: string
  labName: string | null
  contact: string | null
  experimentId: string
  slots: { time: string | null; oldTime: string | null }[]
}

const oneLine = (s: string) => s.replace(/\s+/g, ' ').trim()

const HEADINGS: Record<NotifyKind, { subject: string; lead: string }> = {
  time_changed: { subject: '日時が変わりました', lead: '予約している実験の日時が、募集者によって変更されました。' },
  withdrawn: { subject: '募集が中止になりました', lead: '予約している募集が取り下げられ、予約は中止になりました。' },
  cancelled: { subject: '予約が取り消されました', lead: '予約が、募集者によって取り消されました。' },
}

export function buildNotificationMail(kind: NotifyKind, c: Content): Mail {
  const { subject, lead } = HEADINGS[kind]
  const title = oneLine(c.title || '')

  const lines = [`募集: ${title}`]
  if (c.labName) lines.push(`研究室: ${oneLine(c.labName)}`)
  for (const { time, oldTime } of c.slots) {
    if (kind === 'time_changed') {
      if (oldTime) lines.push(`変更前: ${oldTime}`)
      lines.push(`変更後: ${oneLine(time || '')}`)
    } else if (time && /\d{1,2}\/\d{1,2}/.test(time)) {
      lines.push(`日時: ${oneLine(time)}`)
    }
  }
  if (c.contact) lines.push(`募集者の連絡先: ${oneLine(c.contact)}`)

  const notes: string[] = []
  // 取り下げた募集はアプリに表示されないので、リンクは時間変更と取り消しのときだけ付ける
  if (kind !== 'withdrawn') notes.push(`募集ページ: ${SITE_URL}/?exp=${c.experimentId}`)
  if (kind === 'time_changed') {
    notes.push('都合が合わない場合は、CoLaboで予約をキャンセルするか、募集者に連絡してください。')
  }
  notes.push('Googleカレンダーなどに追加した予定は自動では変わりません。ご自身で直してください。')
  notes.push('このメールは送信専用です。返信はできません。')

  const text = [lead, '', ...lines, '', ...notes].join('\n') + '\n'
  const html = `<div style="font-family: sans-serif; font-size: 14px; line-height: 1.7; color: #111;">
  <p>${escapeHtml(lead)}</p>
  <p style="padding: 12px 16px; background: #f4f4f5; border-radius: 8px;">${lines.map(escapeHtml).join('<br />')}</p>
  <p style="color: #666; font-size: 12px;">${notes.map(escapeHtml).join('<br />')}</p>
</div>`

  return { subject: `【CoLabo】${subject}: ${title}`, text, html }
}

/** 募集者に送る、予約が入ったお知らせ */
export function buildBookingMail(c: { title: string; name: string; slots: (string | null)[] }): Mail {
  const title = oneLine(c.title || '')
  const lead = 'あなたの募集に予約が入りました。'
  const lines = [`募集: ${title}`, `参加者: ${oneLine(c.name).slice(0, 50)}`]
  for (const time of c.slots) {
    if (time && /\d{1,2}\/\d{1,2}/.test(time)) lines.push(`日時: ${oneLine(time)}`)
  }
  const notes = [
    `参加者の確認: ${SITE_URL}/manage`,
    'このメールは送信専用です。返信はできません。',
  ]
  const text = [lead, '', ...lines, '', ...notes].join('\n') + '\n'
  const html = `<div style="font-family: sans-serif; font-size: 14px; line-height: 1.7; color: #111;">
  <p>${escapeHtml(lead)}</p>
  <p style="padding: 12px 16px; background: #f4f4f5; border-radius: 8px;">${lines.map(escapeHtml).join('<br />')}</p>
  <p style="color: #666; font-size: 12px;">${notes.map(escapeHtml).join('<br />')}</p>
</div>`
  return { subject: `【CoLabo】予約が入りました: ${title}`, text, html }
}
