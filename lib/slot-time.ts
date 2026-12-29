const DAY_MS = 24 * 60 * 60 * 1000

/**
 * 対面スロットの文字列（例: "12/15 (月) 10:00-10:45"）を日時に変換する。
 * 年は保存されていないため、応募日から推定する（応募日の60日以上前になる場合は翌年）。
 */
export function parseSlotTime(
  slotTime: string | null,
  appliedAt: string
): { start: Date; end?: Date; timeLabel: string; hasTime: boolean } | null {
  if (!slotTime) return null
  const md = slotTime.match(/(\d{1,2})\/(\d{1,2})/)
  if (!md) return null
  const month = Number(md[1])
  const day = Number(md[2])
  if (month < 1 || month > 12 || day < 1 || day > 31) return null

  const applied = new Date(appliedAt)
  if (isNaN(applied.getTime())) return null

  let year = applied.getFullYear()
  let date = new Date(year, month - 1, day)
  if (date.getTime() < applied.getTime() - 60 * DAY_MS) {
    year += 1
    date = new Date(year, month - 1, day)
  }
  // 2/30 のような存在しない日付は Date が繰り上げるので弾く
  if (date.getMonth() !== month - 1) return null

  const tm = slotTime.match(/(\d{1,2}):(\d{2})\s*[-–〜~]\s*(\d{1,2}):(\d{2})/)
  if (!tm) return { start: date, timeLabel: '', hasTime: false }

  date.setHours(Number(tm[1]), Number(tm[2]), 0, 0)
  const end = new Date(date)
  end.setHours(Number(tm[3]), Number(tm[4]), 0, 0)
  if (end.getTime() <= date.getTime()) end.setDate(end.getDate() + 1) // 日またぎ
  const pad = (s: string) => s.padStart(2, '0')
  return {
    start: date,
    end,
    timeLabel: `${pad(tm[1])}:${tm[2]}-${pad(tm[3])}:${tm[4]}`,
    hasTime: true,
  }
}

/** 日時が過ぎた対面の予約か。読み取れない日時は、これからの予約として扱う */
export function isPastSlot(slotTime: string | null, appliedAt: string): boolean {
  const parsed = parseSlotTime(slotTime, appliedAt)
  if (!parsed) return false
  const end = parsed.end ?? new Date(parsed.start.getTime() + DAY_MS)
  // 枠の時刻は日本時間。サーバー（UTC）でも同じ結果になるように直して比べる
  const jstEnd = end.getTime() - end.getTimezoneOffset() * 60_000 - 9 * 3600_000
  return jstEnd < Date.now()
}

/** これから参加する予定がある予約か（完了・中止などは含めない） */
export function isUpcomingBooking(
  app: {
    status: string | null
    slot_id?: string | null
    slot_time: string | null
    format?: string | null
    applied_at: string
  },
  exp: { is_long_term?: boolean | null; expiry_hours?: number | null } | null | undefined
): boolean {
  if (app.status !== '確定' && !app.status?.includes('回答中')) return false
  const isOnline = app.format === 'オンライン' || app.slot_id === 'online_survey'
  if (!isOnline) return !isPastSlot(app.slot_time, app.applied_at)
  if (!exp || exp.is_long_term) return true
  const hours = exp.expiry_hours ?? 24
  return hours <= 0 || Date.now() - new Date(app.applied_at).getTime() < hours * 3600_000
}

const WEEKDAYS = ['日', '月', '火', '水', '木', '金', '土']
const pad2 = (n: number) => String(n).padStart(2, '0')

/** 枠の文字列を組み立てる（例: "1/12 (火) 13:00-13:30"）。曜日と終了時刻は自動で決まる */
export function buildSlotTime(date: string, start: string, minutes: number): string {
  const d = new Date(`${date}T${start}:00`)
  if (isNaN(d.getTime())) return ''
  const end = new Date(d.getTime() + minutes * 60_000)
  return `${d.getMonth() + 1}/${d.getDate()} (${WEEKDAYS[d.getDay()]}) ${start}-${pad2(end.getHours())}:${pad2(end.getMinutes())}`
}

/** 枠の文字列を、日付・開始時刻・長さに分ける。読み取れなければ null */
export function splitSlotTime(slotTime: string, anchor: string) {
  const parsed = parseSlotTime(slotTime, anchor)
  if (!parsed?.end) return null
  const { start, end } = parsed
  return {
    date: `${start.getFullYear()}-${pad2(start.getMonth() + 1)}-${pad2(start.getDate())}`,
    start: `${pad2(start.getHours())}:${pad2(start.getMinutes())}`,
    minutes: Math.round((end.getTime() - start.getTime()) / 60_000),
  }
}

/**
 * 枠の開始時刻を過ぎているか。年は保存されていないので、募集の作成日時（anchor）から推定する。
 * 読み取れない日時は、過ぎていない扱いにする
 */
export function isSlotStarted(slotTime: string | null, anchor: string): boolean {
  if (!slotTime) return false
  const iso = slotTime.match(/(\d{4})-(\d{1,2})-(\d{1,2}).*?(\d{1,2}):(\d{2})/)
  if (iso) {
    const [y, mo, d, h, mi] = iso.slice(1).map(Number)
    return Date.now() > new Date(y, mo - 1, d, h, mi).getTime()
  }
  const parsed = parseSlotTime(slotTime, anchor)
  const time = slotTime.match(/(\d{1,2}):(\d{2})/)
  if (!parsed || !time) return false
  const start = new Date(parsed.start)
  start.setHours(Number(time[1]), Number(time[2]), 0, 0)
  return Date.now() > start.getTime()
}
