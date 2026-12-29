import { buildSlotTime, isSlotStarted, parseSlotTime, splitSlotTime } from '@/lib/slot-time'

// 対面募集の枠をまとめて作る処理

/** 1回にまとめて作れる枠の数 */
export const BULK_SLOT_LIMIT = 100

export interface BulkSlot {
  date: string // "YYYY-MM-DD"
  time: string // 例: "1/12 (火) 13:00-13:30"
}

interface BulkSlotInput {
  dates: string[]
  from: string // "HH:MM"
  to: string
  duration: number // 分
  breakMins: number
  anchor: string
  existingTimes: string[]
}

const toMinutes = (hhmm: string) => {
  const [h, m] = hhmm.split(':').map(Number)
  return h * 60 + m
}
const fromMinutes = (total: number) =>
  `${String(Math.floor(total / 60)).padStart(2, '0')}:${String(total % 60).padStart(2, '0')}`

/** 時間帯に収まる開始時刻。0時をまたぐ時間帯は作らない */
function startTimes(from: string, to: string, duration: number, breakMins: number): string[] {
  const end = toMinutes(to)
  const step = duration + Math.max(0, breakMins)
  const starts: string[] = []
  if (!(duration > 0) || !(step > 0)) return starts
  for (let t = toMinutes(from); t + duration <= end; t += step) starts.push(fromMinutes(t))
  return starts
}

/** 選んだ日と時間帯から、追加できる枠の一覧を作る。除いた枠は理由ごとに数える */
export function generateBulkSlots(input: BulkSlotInput) {
  const { dates, from, to, duration, breakMins, anchor, existingTimes } = input
  const taken = new Set(existingTimes.map((t) => t.trim()))
  const slots: BulkSlot[] = []
  let past = 0
  let duplicate = 0
  let tooFar = 0

  const starts = startTimes(from, to, duration, breakMins)
  for (const date of [...dates].sort()) {
    for (const start of starts) {
      const time = buildSlotTime(date, start, duration)
      if (!time) continue
      // 年は保存されないので、読み戻して別の年になる日付は作らない
      if (splitSlotTime(time, anchor)?.date !== date) tooFar += 1
      else if (isSlotStarted(time, anchor)) past += 1
      else if (taken.has(time)) duplicate += 1
      else slots.push({ date, time })
    }
  }
  return { slots, past, duplicate, tooFar }
}

/** 日時の早い順に並べる。読み取れない枠は後ろに置く */
export function sortSlotsByTime<T extends { time: string }>(slots: T[], anchor: string): T[] {
  const startOf = (s: T) => parseSlotTime(s.time, anchor)?.start.getTime() ?? Number.MAX_SAFE_INTEGER
  return [...slots].sort((a, b) => startOf(a) - startOf(b))
}

/** 時間が一部だけ重なる枠があるか（同じ日時の並行ブースは数えない） */
export function hasOverlappingSlots(slots: { time: string }[], anchor: string): boolean {
  const ranges = slots
    .map((s) => parseSlotTime(s.time, anchor))
    .flatMap((p) => (p?.end ? [{ start: p.start.getTime(), end: p.end.getTime() }] : []))
    .sort((a, b) => a.start - b.start || a.end - b.end)
  // 同じ日時をまとめてから、前の枠が終わる前に始まる枠を探す
  const unique = ranges.filter(
    (r, i) => i === 0 || r.start !== ranges[i - 1].start || r.end !== ranges[i - 1].end
  )
  let latestEnd = 0
  return unique.some((r) => {
    const overlaps = r.start < latestEnd
    latestEnd = Math.max(latestEnd, r.end)
    return overlaps
  })
}

/** 既存の枠と重ならないIDを count 個作る（予約は枠IDで結び付くので、重複させない） */
export function newSlotIds(count: number, usedIds: string[]): string[] {
  const used = new Set(usedIds)
  const ids: string[] = []
  for (let n = Date.now(); ids.length < count; n += 1) {
    if (!used.has(String(n))) ids.push(String(n))
  }
  return ids
}
