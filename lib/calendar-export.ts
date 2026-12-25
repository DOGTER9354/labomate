/**
 * カレンダー予定の外部出力（iCalendar / Google カレンダー追加リンク）。
 * 書き出し時点のスナップショットで、あとからの変更は外部カレンダーに反映されない。
 */

import { SITE_URL } from '@/lib/site'

/** 書き出しに必要な予定の最小項目（month-calendar の CalendarEvent と互換） */
export interface ExportableEvent {
  id: string
  kind: 'in-person' | 'online'
  at: Date
  hasTime: boolean
  title: string
  /** 外部カレンダー側のタイトル（例: 【締切】実験名）。未指定なら title */
  exportTitle?: string
  /** 補足（例: 応募 2/5名） */
  detail?: string
  /** 時刻付きの対面予定の終了時刻 */
  end?: Date
  location?: string
  /** 謝礼の表示テキスト（例: Amazonギフト券 ¥1,500） */
  reward?: string
  experimentId: string
}

const ONLINE_DEADLINE_MINUTES = 30
const DEFAULT_DURATION_MINUTES = 60
const MIN_MS = 60 * 1000

const pad = (n: number) => String(n).padStart(2, '0')

function formatUtc(d: Date): string {
  return (
    `${d.getUTCFullYear()}${pad(d.getUTCMonth() + 1)}${pad(d.getUTCDate())}` +
    `T${pad(d.getUTCHours())}${pad(d.getUTCMinutes())}${pad(d.getUTCSeconds())}Z`
  )
}

function formatDateOnly(d: Date): string {
  return `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}`
}

/** 外部カレンダーに出す開始・終了。終日（時刻なし）の場合は日付のみ。 */
export function getEventRange(
  ev: ExportableEvent
): { allDay: true; start: Date; end: Date } | { allDay: false; start: Date; end: Date } {
  if (!ev.hasTime) {
    const start = new Date(ev.at.getFullYear(), ev.at.getMonth(), ev.at.getDate())
    const end = new Date(start.getFullYear(), start.getMonth(), start.getDate() + 1)
    return { allDay: true, start, end }
  }
  // オンライン回答の締切は「締切時刻で終わる短い予定」にする
  if (ev.kind === 'online') {
    return { allDay: false, start: new Date(ev.at.getTime() - ONLINE_DEADLINE_MINUTES * MIN_MS), end: ev.at }
  }
  const end = ev.end && ev.end.getTime() > ev.at.getTime()
    ? ev.end
    : new Date(ev.at.getTime() + DEFAULT_DURATION_MINUTES * MIN_MS)
  return { allDay: false, start: ev.at, end }
}

function buildDescription(ev: ExportableEvent): string {
  const lines = []
  if (ev.detail) lines.push(ev.detail)
  if (ev.reward) lines.push(`謝礼: ${ev.reward}`)
  lines.push(`CoLabo: ${SITE_URL}/?exp=${encodeURIComponent(ev.experimentId)}`)
  return lines.join('\n')
}

function escapeText(value: string): string {
  return value
    .replace(/\\/g, '\\\\')
    .replace(/;/g, '\\;')
    .replace(/,/g, '\\,')
    .replace(/\r?\n/g, '\\n')
}

/** RFC 5545: 1行は75オクテットまで。超える分は CRLF + 空白で折り返す（UTF-8の文字を割らない） */
function foldLine(line: string): string {
  const encoder = new TextEncoder()
  const parts: string[] = []
  let current = ''
  let currentBytes = 0
  let limit = 75
  for (const ch of line) {
    const bytes = encoder.encode(ch).length
    if (currentBytes + bytes > limit) {
      parts.push(current)
      current = ''
      currentBytes = 0
      limit = 74 // 継続行は先頭の空白1オクテットぶん減る
    }
    current += ch
    currentBytes += bytes
  }
  parts.push(current)
  return parts.join('\r\n ')
}

export function buildIcs(events: ExportableEvent[], now: Date = new Date()): string {
  const lines: string[] = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//CoLabo//Calendar Export//JA', 'CALSCALE:GREGORIAN']

  for (const ev of events) {
    const range = getEventRange(ev)
    lines.push('BEGIN:VEVENT')
    // UID は変えない（変えると、取り込み直した人の予定が二重になる）
    lines.push(`UID:${ev.id}@labomate.vercel.app`)
    lines.push(`DTSTAMP:${formatUtc(now)}`)
    if (range.allDay) {
      lines.push(`DTSTART;VALUE=DATE:${formatDateOnly(range.start)}`)
      lines.push(`DTEND;VALUE=DATE:${formatDateOnly(range.end)}`)
    } else {
      lines.push(`DTSTART:${formatUtc(range.start)}`)
      lines.push(`DTEND:${formatUtc(range.end)}`)
    }
    lines.push(`SUMMARY:${escapeText(ev.exportTitle || ev.title)}`)
    if (ev.location) lines.push(`LOCATION:${escapeText(ev.location)}`)
    lines.push(`DESCRIPTION:${escapeText(buildDescription(ev))}`)
    lines.push('END:VEVENT')
  }

  lines.push('END:VCALENDAR')
  return lines.map(foldLine).join('\r\n') + '\r\n'
}

/** Google カレンダーの「予定を追加」画面を開くURL */
export function googleCalendarUrl(ev: ExportableEvent): string {
  const range = getEventRange(ev)
  const dates = range.allDay
    ? `${formatDateOnly(range.start)}/${formatDateOnly(range.end)}`
    : `${formatUtc(range.start)}/${formatUtc(range.end)}`
  const params = new URLSearchParams({
    action: 'TEMPLATE',
    text: ev.exportTitle || ev.title,
    dates,
    details: buildDescription(ev),
  })
  if (ev.location) params.set('location', ev.location)
  return `https://calendar.google.com/calendar/render?${params.toString()}`
}

/** ブラウザで .ics をダウンロードさせる */
export function downloadIcs(filename: string, content: string): void {
  const blob = new Blob([content], { type: 'text/calendar;charset=utf-8' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}
