'use client'

import { useMemo, useState } from 'react'
import { CalendarDays, ChevronDown, ChevronLeft, ChevronRight, Clock, Globe2, Building2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { useLanguage } from '@/lib/language-context'

export interface CalendarApplication {
  id: string
  experiment_id: string
  experiment_title: string
  slot_time: string | null
  status: string
  applied_at: string
}

export interface CalendarEvent {
  id: string
  kind: 'in-person' | 'online'
  at: Date
  /** 時刻まで分かる場合 true（対面は開始時刻、オンラインは締切時刻） */
  hasTime: boolean
  title: string
  /** 一覧に出す時間表記（例: 10:00-10:45 / 23:30 締切） */
  timeLabel: string
  experimentId: string
}

const DAY_MS = 24 * 60 * 60 * 1000

/**
 * 対面スロットの文字列（例: "12/15 (月) 10:00-10:45"）を日時に変換する。
 * 年は保存されていないため、応募日から推定する（応募日の60日以上前になる場合は翌年）。
 */
export function parseSlotTime(
  slotTime: string | null,
  appliedAt: string
): { start: Date; timeLabel: string; hasTime: boolean } | null {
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
  const pad = (s: string) => s.padStart(2, '0')
  return {
    start: date,
    timeLabel: `${pad(tm[1])}:${tm[2]}-${pad(tm[3])}:${tm[4]}`,
    hasTime: true,
  }
}

/**
 * 参加予定の応募から、カレンダーに載せる予定を作る。
 * - 対面: slot_time の日時
 * - オンライン: 応募日時 + expiry_hours の回答締切（status が「確定」のものだけ。継続実験・期限なしは載せない）
 */
export function buildCalendarEvents<T extends CalendarApplication>(
  applications: T[],
  experiments: any[],
  isOnline: (app: T) => boolean,
  deadlineSuffix: string
): CalendarEvent[] {
  const events: CalendarEvent[] = []

  for (const app of applications) {
    const exp = experiments.find((e) => String(e.id) === String(app.experiment_id))
    const title = app.experiment_title || exp?.title || ''

    if (isOnline(app)) {
      if (app.status !== '確定') continue
      if (Boolean(exp?.is_long_term || exp?.isLongTerm)) continue
      const raw = exp?.expiry_hours ?? exp?.expiryHours
      const expiryHours = raw !== null && raw !== undefined ? Number(raw) : 24
      if (!(expiryHours > 0)) continue

      const appliedMs = new Date(app.applied_at).getTime()
      if (isNaN(appliedMs)) continue
      const deadline = new Date(appliedMs + expiryHours * 60 * 60 * 1000)
      const hh = String(deadline.getHours()).padStart(2, '0')
      const mm = String(deadline.getMinutes()).padStart(2, '0')
      events.push({
        id: `${app.id}-deadline`,
        kind: 'online',
        at: deadline,
        hasTime: true,
        title,
        timeLabel: `${hh}:${mm} ${deadlineSuffix}`,
        experimentId: String(app.experiment_id),
      })
    } else {
      const parsed = parseSlotTime(app.slot_time, app.applied_at)
      if (!parsed) continue
      events.push({
        id: `${app.id}-slot`,
        kind: 'in-person',
        at: parsed.start,
        hasTime: parsed.hasTime,
        title,
        timeLabel: parsed.timeLabel,
        experimentId: String(app.experiment_id),
      })
    }
  }

  return events.sort((a, b) => a.at.getTime() - b.at.getTime())
}

const dayKey = (d: Date) => `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`

interface ParticipantCalendarProps {
  events: CalendarEvent[]
  onOpenExperiment: (experimentId: string) => void
}

/** 「探す」画面用：参加予定（対面スロット・オンライン回答締切）の月表示カレンダー */
export function ParticipantCalendar({ events, onOpenExperiment }: ParticipantCalendarProps) {
  const { language } = useLanguage()
  const isJa = language === 'ja'

  const today = new Date()
  const [open, setOpen] = useState(false)
  const [viewMonth, setViewMonth] = useState(() => new Date(today.getFullYear(), today.getMonth(), 1))
  const [selected, setSelected] = useState<Date>(() => new Date(today.getFullYear(), today.getMonth(), today.getDate()))

  const eventsByDay = useMemo(() => {
    const map = new Map<string, CalendarEvent[]>()
    for (const ev of events) {
      const key = dayKey(ev.at)
      const list = map.get(key)
      if (list) list.push(ev)
      else map.set(key, [ev])
    }
    return map
  }, [events])

  const monthCount = useMemo(
    () =>
      events.filter(
        (ev) => ev.at.getFullYear() === viewMonth.getFullYear() && ev.at.getMonth() === viewMonth.getMonth()
      ).length,
    [events, viewMonth]
  )

  // 日曜始まりの6週ぶん（前後の月の日付で埋める）
  const cells = useMemo(() => {
    const first = new Date(viewMonth.getFullYear(), viewMonth.getMonth(), 1)
    const start = new Date(first)
    start.setDate(1 - first.getDay())
    return Array.from({ length: 42 }, (_, i) => {
      const d = new Date(start)
      d.setDate(start.getDate() + i)
      return d
    })
  }, [viewMonth])

  const weekdays = isJa ? ['日', '月', '火', '水', '木', '金', '土'] : ['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa']
  const monthLabel = isJa
    ? `${viewMonth.getFullYear()}年${viewMonth.getMonth() + 1}月`
    : viewMonth.toLocaleString('en-US', { year: 'numeric', month: 'long' })

  const selectedEvents = eventsByDay.get(dayKey(selected)) ?? []
  const selectedLabel = isJa
    ? `${selected.getMonth() + 1}月${selected.getDate()}日（${weekdays[selected.getDay()]}）`
    : selected.toLocaleDateString('en-US', { month: 'short', day: 'numeric', weekday: 'short' })

  const moveMonth = (delta: number) =>
    setViewMonth((m) => new Date(m.getFullYear(), m.getMonth() + delta, 1))

  const goToday = () => {
    const now = new Date()
    setViewMonth(new Date(now.getFullYear(), now.getMonth(), 1))
    setSelected(new Date(now.getFullYear(), now.getMonth(), now.getDate()))
  }

  return (
    <section aria-label="Participation Calendar" className="rounded-2xl border bg-card/60 shadow-sm backdrop-blur">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        className="flex w-full items-center justify-between gap-2 px-3.5 py-2.5 sm:px-4 text-left"
      >
        <span className="flex items-center gap-2 min-w-0">
          <span className="flex size-7 items-center justify-center rounded-lg bg-primary/10 text-primary shrink-0">
            <CalendarDays className="size-4" />
          </span>
          <span className="text-xs sm:text-sm font-bold text-foreground">
            {isJa ? '参加予定カレンダー' : 'My Calendar'}
          </span>
          <span className="text-[11px] text-muted-foreground truncate">
            {isJa ? `${viewMonth.getMonth() + 1}月の予定 ${monthCount}件` : `${monthCount} this month`}
          </span>
        </span>
        <ChevronDown className={`size-4 text-muted-foreground shrink-0 transition-transform ${open ? 'rotate-180' : ''}`} />
      </button>

      {open && (
        <div className="border-t px-3.5 pb-3.5 pt-3 sm:px-4 space-y-3 animate-in fade-in duration-200">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-1">
              <Button
                variant="outline"
                size="sm"
                onClick={() => moveMonth(-1)}
                aria-label={isJa ? '前の月' : 'Previous month'}
                className="size-7 p-0"
              >
                <ChevronLeft className="size-4" />
              </Button>
              <span className="min-w-28 text-center text-sm font-bold text-foreground tabular-nums">{monthLabel}</span>
              <Button
                variant="outline"
                size="sm"
                onClick={() => moveMonth(1)}
                aria-label={isJa ? '次の月' : 'Next month'}
                className="size-7 p-0"
              >
                <ChevronRight className="size-4" />
              </Button>
            </div>
            <Button variant="ghost" size="sm" onClick={goToday} className="h-7 px-2 text-xs font-semibold">
              {isJa ? '今日' : 'Today'}
            </Button>
          </div>

          <div className="grid grid-cols-7 gap-0.5 text-center">
            {weekdays.map((w, i) => (
              <div
                key={w}
                className={`py-1 text-[10px] font-semibold ${
                  i === 0 ? 'text-red-500/80' : i === 6 ? 'text-blue-500/80' : 'text-muted-foreground'
                }`}
              >
                {w}
              </div>
            ))}

            {cells.map((d) => {
              const key = dayKey(d)
              const dayEvents = eventsByDay.get(key) ?? []
              const inMonth = d.getMonth() === viewMonth.getMonth()
              const isToday = key === dayKey(today)
              const isSelected = key === dayKey(selected)
              const hasInPerson = dayEvents.some((e) => e.kind === 'in-person')
              const hasOnline = dayEvents.some((e) => e.kind === 'online')

              return (
                <button
                  key={key}
                  type="button"
                  onClick={() => {
                    setSelected(new Date(d.getFullYear(), d.getMonth(), d.getDate()))
                    if (!inMonth) setViewMonth(new Date(d.getFullYear(), d.getMonth(), 1))
                  }}
                  aria-label={`${d.getMonth() + 1}/${d.getDate()}${dayEvents.length ? ` (${dayEvents.length})` : ''}`}
                  aria-pressed={isSelected}
                  className={`flex h-10 flex-col items-center justify-center gap-0.5 rounded-lg text-xs transition-colors ${
                    isSelected
                      ? 'bg-primary text-primary-foreground font-bold'
                      : isToday
                      ? 'ring-1 ring-primary/60 font-bold text-foreground hover:bg-muted'
                      : inMonth
                      ? 'text-foreground hover:bg-muted'
                      : 'text-muted-foreground/40 hover:bg-muted/60'
                  }`}
                >
                  <span className="tabular-nums leading-none">{d.getDate()}</span>
                  <span className="flex h-1.5 items-center gap-0.5">
                    {hasInPerson && (
                      <span className={`size-1.5 rounded-full ${isSelected ? 'bg-primary-foreground' : 'bg-blue-500'}`} />
                    )}
                    {hasOnline && (
                      <span className={`size-1.5 rounded-full ${isSelected ? 'bg-primary-foreground/70' : 'bg-amber-500'}`} />
                    )}
                  </span>
                </button>
              )
            })}
          </div>

          <div className="flex items-center gap-3 text-[10px] text-muted-foreground">
            <span className="flex items-center gap-1">
              <span className="size-1.5 rounded-full bg-blue-500" />
              {isJa ? '対面' : 'In-person'}
            </span>
            <span className="flex items-center gap-1">
              <span className="size-1.5 rounded-full bg-amber-500" />
              {isJa ? 'オンライン回答締切' : 'Online deadline'}
            </span>
          </div>

          <div className="space-y-1.5 border-t pt-3">
            <p className="text-xs font-bold text-foreground">{selectedLabel}</p>
            {selectedEvents.length === 0 ? (
              <p className="text-[11px] text-muted-foreground">
                {isJa ? 'この日の予定はありません' : 'No plans on this day'}
              </p>
            ) : (
              selectedEvents.map((ev) => (
                <button
                  key={ev.id}
                  type="button"
                  onClick={() => onOpenExperiment(ev.experimentId)}
                  className="flex w-full items-center gap-2.5 rounded-xl border bg-background/70 px-3 py-2 text-left transition-colors hover:border-primary/40 hover:bg-muted/50"
                >
                  <span
                    className={`flex size-7 shrink-0 items-center justify-center rounded-lg ${
                      ev.kind === 'in-person' ? 'bg-blue-500/10 text-blue-500' : 'bg-amber-500/10 text-amber-500'
                    }`}
                  >
                    {ev.kind === 'in-person' ? <Building2 className="size-3.5" /> : <Globe2 className="size-3.5" />}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-xs font-bold text-foreground">{ev.title}</span>
                    {ev.timeLabel && (
                      <span className="mt-0.5 flex items-center gap-1 text-[11px] text-muted-foreground">
                        <Clock className="size-3" />
                        {ev.timeLabel}
                      </span>
                    )}
                  </span>
                </button>
              ))
            )}
          </div>
        </div>
      )}
    </section>
  )
}
