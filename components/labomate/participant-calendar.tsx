'use client'

import { useLanguage } from '@/lib/language-context'
import { formatYen } from '@/lib/experiments'
import { parseSlotTime } from '@/lib/slot-time'
import { MonthCalendar, type CalendarEvent } from '@/components/labomate/month-calendar'

export type { CalendarEvent }

export interface CalendarApplication {
  id: string
  experiment_id: string
  experiment_title: string
  slot_time: string | null
  status: string
  applied_at: string
}

export { parseSlotTime }

/** 案件から謝礼の表示テキストと金額を取り出す（謝礼なしなら null） */
export function getRewardInfo(exp: any): { reward: string; rewardAmount?: number } | null {
  if (!exp) return null
  const type = String(exp.rewardType ?? exp.reward_type ?? '').trim()
  const amount = Number(exp.rewardAmount ?? exp.reward_amount) || 0
  const hasType = type !== '' && !type.startsWith('謝礼なし')
  if (!hasType && amount <= 0) return null
  const reward = amount > 0 ? `${hasType ? `${type} ` : ''}${formatYen(amount)}` : type
  return { reward, rewardAmount: amount > 0 ? amount : undefined }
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
    const rewardInfo = getRewardInfo(exp)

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
        exportTitle: `【${deadlineSuffix}】${title}`,
        timeLabel: `${hh}:${mm} ${deadlineSuffix}`,
        ...rewardInfo,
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
        end: parsed.end,
        location: exp?.location || undefined,
        title,
        timeLabel: parsed.timeLabel,
        ...rewardInfo,
        experimentId: String(app.experiment_id),
      })
    }
  }

  return events.sort((a, b) => a.at.getTime() - b.at.getTime())
}

interface ParticipantCalendarProps {
  events: CalendarEvent[]
  onOpenExperiment: (experimentId: string) => void
}

/** 「探す」画面用：参加予定（対面スロット・オンライン回答締切）の月表示カレンダー */
export function ParticipantCalendar({ events, onOpenExperiment }: ParticipantCalendarProps) {
  const { language } = useLanguage()
  const isJa = language === 'ja'

  return (
    <MonthCalendar
      events={events}
      onSelectEvent={(ev) => onOpenExperiment(ev.experimentId)}
      heading={isJa ? '参加予定カレンダー' : 'My Calendar'}
      legend={{
        inPerson: isJa ? '対面' : 'In-person',
        online: isJa ? 'オンライン回答締切' : 'Online deadline',
      }}
    />
  )
}
