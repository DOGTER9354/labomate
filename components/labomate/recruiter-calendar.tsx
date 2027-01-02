'use client'

import { useLanguage } from '@/lib/language-context'
import { MonthCalendar, type CalendarEvent } from '@/components/labomate/month-calendar'
import { parseSlotTime } from '@/components/labomate/participant-calendar'

/** カレンダー用に取得する応募の最小項目（氏名などの個人情報は含めない） */
export interface RecruiterCalendarApplication {
  experiment_id: string
  slot_id: string | null
  slot_time: string | null
  format: string | null
  status: string
  applied_at: string
}

/** 応募人数に数えない status（カレンダー・名簿のアクティブ判定と同じ除外条件） */
const INACTIVE_STATUSES = ['キャンセル済み', '中止・募集終了', '期限切れ（未回答）']

function isOnlineExperiment(exp: any): boolean {
  return exp?.format === 'オンライン' || Boolean(exp?.survey_url)
}

function isOnlineApplication(app: RecruiterCalendarApplication): boolean {
  return Boolean(
    app.format?.includes('オンライン') ||
      app.slot_id === 'online_survey' ||
      app.slot_time?.includes('オンライン')
  )
}

function parseSlots(raw: unknown): { id?: string; time?: string; capacity?: number }[] {
  if (Array.isArray(raw)) return raw
  if (typeof raw === 'string') {
    try {
      const parsed = JSON.parse(raw)
      return Array.isArray(parsed) ? parsed : []
    } catch {
      return []
    }
  }
  return []
}

/** "YYYY-MM-DD" をローカル日付として読む（new Date(str) だとUTC扱いで日がずれる） */
function parseDateOnly(value: string): Date | null {
  const m = value.match(/^(\d{4})-(\d{2})-(\d{2})/)
  if (!m) return null
  const d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]))
  return d.getMonth() === Number(m[2]) - 1 ? d : null
}

/**
 * 募集者向けの予定を作る。
 * - 対面: 応募のあるスロット（応募人数 / 定員。氏名は扱わない）
 * - オンライン: 募集の締切日（closing_date / deadline が設定されているものだけ）
 */
export function buildRecruiterEvents(
  experiments: any[],
  applications: RecruiterCalendarApplication[],
  labels: { deadline: string; applicants: (count: number, capacity: number | null) => string }
): CalendarEvent[] {
  const events: CalendarEvent[] = []

  for (const exp of experiments) {
    if (!isOnlineExperiment(exp)) continue
    const closing = exp.closing_date || exp.deadline
    const at = closing ? parseDateOnly(String(closing)) : null
    if (!at) continue
    events.push({
      id: `${exp.id}-closing`,
      kind: 'online',
      at,
      hasTime: false,
      title: exp.title || '',
      exportTitle: `【${labels.deadline}】${exp.title || ''}`,
      timeLabel: labels.deadline,
      experimentId: String(exp.id),
    })
  }

  // 対面：実験×スロットごとに有効な応募を集計
  const groups = new Map<string, { exp: any; apps: RecruiterCalendarApplication[] }>()
  for (const app of applications) {
    if (INACTIVE_STATUSES.includes(app.status) || isOnlineApplication(app)) continue
    const exp = experiments.find((e) => String(e.id) === String(app.experiment_id))
    if (!exp || isOnlineExperiment(exp)) continue
    const key = `${app.experiment_id}::${app.slot_id ?? ''}::${app.slot_time ?? ''}`
    const group = groups.get(key)
    if (group) group.apps.push(app)
    else groups.set(key, { exp, apps: [app] })
  }

  for (const [key, { exp, apps }] of groups) {
    const first = apps[0]
    const parsed = parseSlotTime(first.slot_time, first.applied_at)
    if (!parsed) continue
    const slots = parseSlots(exp.slots)
    const slot = slots.find(
      (s) => (first.slot_id && String(s.id) === String(first.slot_id)) || (s.time && s.time === first.slot_time)
    )
    const capacity = slot?.capacity !== undefined && Number(slot.capacity) > 0 ? Number(slot.capacity) : null
    events.push({
      id: key,
      kind: 'in-person',
      at: parsed.start,
      hasTime: parsed.hasTime,
      end: parsed.end,
      location: exp.location || undefined,
      title: exp.title || '',
      timeLabel: parsed.timeLabel,
      detail: labels.applicants(apps.length, capacity),
      experimentId: String(exp.id),
    })
  }

  return events.sort((a, b) => a.at.getTime() - b.at.getTime())
}

interface RecruiterCalendarProps {
  events: CalendarEvent[]
  onOpenRoster: (experimentId: string) => void
  /** 募集ページ（参加者に見える詳細）を開く */
  onOpenListing: (experimentId: string) => void
}

/** 「募集」画面用：応募のあるスロットとオンライン募集の締切日の月表示カレンダー */
export function RecruiterCalendar({ events, onOpenRoster, onOpenListing }: RecruiterCalendarProps) {
  const { language } = useLanguage()
  const isJa = language === 'ja'

  return (
    <MonthCalendar
      events={events}
      onSelectEvent={(ev) => onOpenRoster(ev.experimentId)}
      extraAction={{
        label: isJa ? '募集ページを見る' : 'View listing',
        onClick: (ev) => onOpenListing(ev.experimentId),
      }}
      heading={isJa ? '募集カレンダー' : 'Recruitment Calendar'}
      legend={{
        inPerson: isJa ? '対面（応募のあるスロット）' : 'In-person (booked slots)',
        online: isJa ? 'オンライン募集の締切（準備中）' : 'Online closing date (coming soon)',
      }}
    />
  )
}
