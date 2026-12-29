'use client'

import { useMemo, useState } from 'react'
import { CalendarDays, CalendarPlus, ChevronDown, ChevronLeft, ChevronRight, Clock, Download, ExternalLink, Gift, Globe2, Building2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { useLanguage } from '@/lib/language-context'
import { formatYen } from '@/lib/experiments'
import { buildIcs, downloadIcs, googleCalendarUrl } from '@/lib/calendar-export'

export interface CalendarEvent {
  id: string
  kind: 'in-person' | 'online'
  at: Date
  /** 時刻まで分かる場合 true（対面は開始時刻、オンラインは締切時刻） */
  hasTime: boolean
  title: string
  /** 一覧に出す時間表記（例: 10:00-10:45 / 23:30 締切）。空なら非表示 */
  timeLabel: string
  /** 補足（例: 応募 2/5名）。任意 */
  detail?: string
  /** 外部カレンダー側のタイトル（例: 【締切】実験名）。未指定なら title */
  exportTitle?: string
  /** 時刻付きの対面予定の終了時刻（外部カレンダー出力用） */
  end?: Date
  /** 場所（外部カレンダー出力用） */
  location?: string
  /** 謝礼の表示テキスト（例: Amazonギフト券 ¥1,500）。謝礼なしなら未指定 */
  reward?: string
  /** 謝礼の金額（円）。金額が分かる場合のみ */
  rewardAmount?: number
  experimentId: string
}

const dayKey = (d: Date) => `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`

const timeText = (d: Date) => `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`

/** 終わった予定か。時刻が分からないものは、その日が終わるまで残す */
function isPastEvent(ev: CalendarEvent, now: Date): boolean {
  if (ev.hasTime) return (ev.end ?? ev.at) < now
  return new Date(ev.at.getFullYear(), ev.at.getMonth(), ev.at.getDate() + 1) <= now
}

interface MonthCalendarProps {
  events: CalendarEvent[]
  onSelectEvent: (event: CalendarEvent) => void
  /** 各予定の下に出す追加アクション（例: 募集ページを見る）。未指定なら非表示 */
  extraAction?: { label: string; onClick: (event: CalendarEvent) => void }
  /** ヘッダーに出すタイトル（例: 参加予定カレンダー） */
  heading: string
  /** 凡例の文言（対面 / オンライン） */
  legend: { inPerson: string; online: string }
}

/** カレンダー。閉じている間は今週、開くと1か月。予定のある日は対面＝青、オンライン＝琥珀色で塗る */
export function MonthCalendar({ events, onSelectEvent, extraAction, heading, legend }: MonthCalendarProps) {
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

  const week = Array.from(
    { length: 7 },
    (_, i) => new Date(today.getFullYear(), today.getMonth(), today.getDate() - today.getDay() + i)
  )

  const weekCount = week.reduce((sum, d) => sum + (eventsByDay.get(dayKey(d))?.length ?? 0), 0)

  const nextEvent = events
    .filter((ev) => !isPastEvent(ev, today))
    .sort((a, b) => a.at.getTime() - b.at.getTime())[0]

  const showDay = (d: Date) => {
    setSelected(new Date(d.getFullYear(), d.getMonth(), d.getDate()))
    setViewMonth(new Date(d.getFullYear(), d.getMonth(), 1))
  }

  // 開くときは次の予定の日を選ぶ（今日に予定があれば、次の予定は今日になる）
  const toggleOpen = () => {
    if (!open) showDay(nextEvent?.at ?? today)
    setOpen(!open)
  }

  const weekdayHeader = weekdays.map((w, i) => (
    <div
      key={w}
      className={`py-1 text-[10px] font-semibold ${
        i === 0 ? 'text-red-500/80' : i === 6 ? 'text-blue-500/80' : 'text-muted-foreground'
      }`}
    >
      {w}
    </div>
  ))

  const renderDay = (d: Date, inMonth: boolean, onClick: () => void, isSelected: boolean) => {
    const dayEvents = [...(eventsByDay.get(dayKey(d)) ?? [])].sort((a, b) => a.at.getTime() - b.at.getTime())
    // マスの色と時刻は、これからの予定を優先する
    const main = dayEvents.find((ev) => !isPastEvent(ev, today)) ?? dayEvents[0]
    const isDone = dayEvents.length > 0 && dayEvents.every((ev) => isPastEvent(ev, today))
    const other = main && dayEvents.find((ev) => ev.kind !== main.kind)
    const isToday = dayKey(d) === dayKey(today)
    const label = main && (main.hasTime ? timeText(main.at) : main.kind === 'online' ? (isJa ? '締切' : 'Due') : isJa ? '予定' : 'Plan')

    return (
      <button
        key={dayKey(d)}
        type="button"
        onClick={onClick}
        aria-label={`${d.getMonth() + 1}/${d.getDate()}${dayEvents.length ? ` (${dayEvents.length}) ${label}` : ''}`}
        aria-pressed={isSelected}
        className={`relative flex h-12 min-w-0 flex-col items-center justify-center gap-0.5 rounded-lg text-xs transition-colors ${
          main
            ? main.kind === 'in-person'
              ? 'bg-blue-500/20 text-foreground hover:bg-blue-500/30'
              : 'bg-amber-500/25 text-foreground hover:bg-amber-500/35'
            : inMonth
            ? 'text-foreground hover:bg-muted'
            : 'text-muted-foreground/40 hover:bg-muted/60'
        } ${(isDone && !isToday) || (main && !inMonth) ? 'opacity-45' : ''} ${isSelected ? 'ring-2 ring-primary' : ''}`}
      >
        <span
          className={`flex size-5 items-center justify-center rounded-full tabular-nums leading-none ${
            isToday ? 'bg-primary text-primary-foreground font-bold' : main ? 'font-bold' : ''
          }`}
        >
          {d.getDate()}
        </span>
        <span
          className={`h-3 text-[10px] font-bold leading-3 tabular-nums ${
            main?.kind === 'in-person' ? 'text-blue-700 dark:text-blue-300' : 'text-amber-700 dark:text-amber-300'
          }`}
        >
          {label}
        </span>
        {other && (
          <span
            className={`absolute left-1 top-1 size-1.5 rounded-full ${other.kind === 'in-person' ? 'bg-blue-500' : 'bg-amber-500'}`}
          />
        )}
        {dayEvents.length > 1 && (
          <span className="absolute right-0.5 top-0.5 text-[9px] font-bold leading-none text-muted-foreground">
            +{dayEvents.length - 1}
          </span>
        )}
      </button>
    )
  }

  const moveMonth = (delta: number) =>
    setViewMonth((m) => new Date(m.getFullYear(), m.getMonth() + delta, 1))

  const monthEvents = useMemo(
    () =>
      events.filter(
        (ev) => ev.at.getFullYear() === viewMonth.getFullYear() && ev.at.getMonth() === viewMonth.getMonth()
      ),
    [events, viewMonth]
  )

  // 今月の謝礼予定：金額が分かるものは合計、金額なし（その他など）は件数で分ける
  const monthReward = useMemo(() => {
    let total = 0
    let other = 0
    for (const ev of monthEvents) {
      if (!ev.reward) continue
      if (ev.rewardAmount && ev.rewardAmount > 0) total += ev.rewardAmount
      else other += 1
    }
    return { total, other }
  }, [monthEvents])

  const exportMonth = () => {
    if (monthEvents.length === 0) return
    const ym = `${viewMonth.getFullYear()}-${String(viewMonth.getMonth() + 1).padStart(2, '0')}`
    downloadIcs(`colabo-calendar-${ym}.ics`, buildIcs(monthEvents))
  }

  const exportOne = (ev: CalendarEvent) => {
    downloadIcs(`colabo-${ev.id}.ics`, buildIcs([ev]))
  }

  const goToday = () => {
    const now = new Date()
    setViewMonth(new Date(now.getFullYear(), now.getMonth(), 1))
    setSelected(new Date(now.getFullYear(), now.getMonth(), now.getDate()))
  }

  return (
    <section aria-label="Participation Calendar" className="rounded-2xl border bg-card/60 shadow-sm backdrop-blur">
      <button
        type="button"
        onClick={toggleOpen}
        aria-expanded={open}
        className="flex w-full items-center justify-between gap-2 px-3.5 py-2.5 sm:px-4 text-left"
      >
        <span className="flex items-center gap-2 min-w-0">
          <span className="flex size-7 items-center justify-center rounded-lg bg-primary/10 text-primary shrink-0">
            <CalendarDays className="size-4" />
          </span>
          <span className="text-xs sm:text-sm font-bold text-foreground">
            {heading}
          </span>
          <span className="text-[11px] text-muted-foreground truncate">
            {open
              ? isJa
                ? `${viewMonth.getMonth() + 1}月の予定 ${monthCount}件`
                : `${monthCount} this month`
              : isJa
              ? `今週の予定 ${weekCount}件`
              : `${weekCount} this week`}
          </span>
        </span>
        <ChevronDown className={`size-4 text-muted-foreground shrink-0 transition-transform ${open ? 'rotate-180' : ''}`} />
      </button>

      {!open && (
        <div className="px-3.5 pb-3 sm:px-4 space-y-2">
          <div className="grid grid-cols-7 gap-0.5 text-center">
            {weekdayHeader}
            {week.map((d) =>
              renderDay(
                d,
                true,
                () => {
                  showDay(d)
                  setOpen(true)
                },
                false
              )
            )}
          </div>
          {nextEvent && (
            <button
              type="button"
              onClick={toggleOpen}
              className="flex w-full items-center gap-1.5 rounded-lg bg-muted/50 px-2.5 py-1.5 text-left text-[11px] transition-colors hover:bg-muted"
            >
              <span
                className={`size-2 shrink-0 rounded-full ${nextEvent.kind === 'in-person' ? 'bg-blue-500' : 'bg-amber-500'}`}
              />
              <span className="shrink-0 font-bold text-foreground">
                {isJa ? '次の予定' : 'Next'} {nextEvent.at.getMonth() + 1}/{nextEvent.at.getDate()}(
                {weekdays[nextEvent.at.getDay()]}){nextEvent.hasTime && ` ${timeText(nextEvent.at)}`}
              </span>
              <span className="truncate text-muted-foreground">{nextEvent.title}</span>
            </button>
          )}
        </div>
      )}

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
            <div className="flex items-center gap-1">
              <Button
                variant="ghost"
                size="sm"
                onClick={exportMonth}
                disabled={monthEvents.length === 0}
                title={isJa ? '表示中の月の予定を .ics で書き出し（Apple・Outlook・Googleなどに読み込めます）' : 'Export this month as .ics'}
                className="h-7 gap-1 px-2 text-xs font-semibold"
              >
                <Download className="size-3.5" />
                <span>{isJa ? '書き出し' : 'Export'}</span>
              </Button>
              <Button variant="ghost" size="sm" onClick={goToday} className="h-7 px-2 text-xs font-semibold">
                {isJa ? '今日' : 'Today'}
              </Button>
            </div>
          </div>

          <div className="grid grid-cols-7 gap-0.5 text-center">
            {weekdayHeader}
            {cells.map((d) =>
              renderDay(
                d,
                d.getMonth() === viewMonth.getMonth(),
                () => {
                  setSelected(new Date(d.getFullYear(), d.getMonth(), d.getDate()))
                  if (d.getMonth() !== viewMonth.getMonth()) setViewMonth(new Date(d.getFullYear(), d.getMonth(), 1))
                },
                dayKey(d) === dayKey(selected)
              )
            )}
          </div>

          <div className="flex items-center gap-3 text-[10px] text-muted-foreground">
            <span className="flex items-center gap-1">
              <span className="size-2.5 rounded-sm bg-blue-500/40" />
              {legend.inPerson}
            </span>
            <span className="flex items-center gap-1">
              <span className="size-2.5 rounded-sm bg-amber-500/50" />
              {legend.online}
            </span>
          </div>

          {(monthReward.total > 0 || monthReward.other > 0) && (
            <p className="flex flex-wrap items-center gap-1.5 rounded-lg bg-emerald-500/10 px-2.5 py-1.5 text-[11px] font-semibold text-emerald-700 dark:text-emerald-400">
              <Gift className="size-3.5 shrink-0" />
              <span>
                {isJa ? '今月の謝礼予定' : 'Rewards this month'}
                {monthReward.total > 0 && ` ${formatYen(monthReward.total)}`}
                {monthReward.other > 0 &&
                  (isJa
                    ? `${monthReward.total > 0 ? ' ＋ ' : ' '}その他${monthReward.other}件`
                    : `${monthReward.total > 0 ? ' + ' : ' '}${monthReward.other} other`)}
              </span>
            </p>
          )}

          <div className="space-y-1.5 border-t pt-3">
            <p className="text-xs font-bold text-foreground">{selectedLabel}</p>
            {selectedEvents.length === 0 ? (
              <p className="text-[11px] text-muted-foreground">
                {isJa ? 'この日の予定はありません' : 'No plans on this day'}
              </p>
            ) : (
              selectedEvents.map((ev) => (
                <div
                  key={ev.id}
                  className={`overflow-hidden rounded-xl border bg-background/70 transition-colors hover:border-primary/40 ${
                    isPastEvent(ev, today) ? 'opacity-60' : ''
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => onSelectEvent(ev)}
                    className="flex w-full items-center gap-2.5 px-3 py-2 text-left transition-colors hover:bg-muted/50"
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
                      {ev.detail && (
                        <span className="mt-0.5 block text-[11px] text-muted-foreground">{ev.detail}</span>
                      )}
                      {ev.reward && (
                        <span className="mt-0.5 flex items-center gap-1 text-[11px] font-semibold text-emerald-600 dark:text-emerald-400">
                          <Gift className="size-3" />
                          {ev.reward}
                        </span>
                      )}
                    </span>
                  </button>

                  {/* 外部カレンダーへ出力（行のタップ＝詳細表示とは別操作） */}
                  <div className="flex items-center justify-end gap-1 border-t bg-muted/20 px-2 py-1">
                    {extraAction && (
                      <button
                        type="button"
                        onClick={() => extraAction.onClick(ev)}
                        className="mr-auto inline-flex h-6 items-center gap-1 rounded-md px-2 text-[11px] font-semibold text-primary transition-colors hover:bg-primary/10"
                      >
                        <ExternalLink className="size-3" />
                        <span>{extraAction.label}</span>
                      </button>
                    )}
                    <a
                      href={googleCalendarUrl(ev)}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex h-6 items-center gap-1 rounded-md px-2 text-[11px] font-semibold text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
                    >
                      <CalendarPlus className="size-3" />
                      <span>{isJa ? 'Googleカレンダーに追加' : 'Add to Google Calendar'}</span>
                    </a>
                    <button
                      type="button"
                      onClick={() => exportOne(ev)}
                      className="inline-flex h-6 items-center gap-1 rounded-md px-2 text-[11px] font-semibold text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
                    >
                      <Download className="size-3" />
                      <span>.ics</span>
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      )}
    </section>
  )
}
