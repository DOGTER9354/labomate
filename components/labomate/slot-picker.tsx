'use client'

import { useState } from 'react'
import { ChevronDown } from 'lucide-react'
import { isSlotStarted, parseSlotTime } from '@/lib/slot-time'

interface SlotPickerProps {
  slots: any[]
  /** 枠の文字列には年がないので、募集の作成日時から推定する */
  anchor: string
  selectedId: string | null
  onSelect: (slotId: string) => void
  isBookedByMe: (slot: any) => boolean
  /** 参加条件などで、どの枠も選べない */
  isBlocked: boolean
}

const WEEKDAY_NAMES = ['日', '月', '火', '水', '木', '金', '土']
// 自動で作った形の枠だけ、時刻を抜き出して表示する（手入力の補足は消さない）
const STANDARD_TIME = /^\d{1,2}\/\d{1,2}\s*(\(.\))?\s*\d{1,2}:\d{2}\s*[-–〜~]\s*\d{1,2}:\d{2}$/

/** 日付ごとにまとめる。日付を読み取れない枠は「その他」として最後に置く */
function groupByDate(slots: any[], anchor: string) {
  const items = slots.map((slot) => {
    const text = String(slot.time || '日時枠')
    const parsed = parseSlotTime(text, anchor)
    const start = parsed?.start
    return {
      slot,
      at: start?.getTime() ?? Number.MAX_SAFE_INTEGER,
      date: start
        ? `${start.getMonth() + 1}/${start.getDate()} (${WEEKDAY_NAMES[start.getDay()]})`
        : 'その他',
      // 年が違う同じ月日を、別の日として扱う
      key: start ? new Date(start).setHours(0, 0, 0, 0) : 'other',
      label: parsed?.hasTime && STANDARD_TIME.test(text.trim()) ? parsed.timeLabel : text,
    }
  })
  items.sort((a, b) => a.at - b.at)

  const groups = new Map<number | string, { date: string; items: typeof items }>()
  for (const item of items) {
    const group = groups.get(item.key)
    if (group) group.items.push(item)
    else groups.set(item.key, { date: item.date, items: [item] })
  }
  return [...groups.entries()]
}

/** 参加者が対面の日時枠を選ぶ一覧 */
export function SlotPicker({
  slots,
  anchor,
  selectedId,
  onSelect,
  isBookedByMe,
  isBlocked,
}: SlotPickerProps) {
  const [showPast, setShowPast] = useState(false)

  // 自分が予約した枠は、過ぎていても隠さない
  const isHidden = (slot: any) => isSlotStarted(slot.time, anchor) && !isBookedByMe(slot)
  const current = slots.filter((s) => !isHidden(s))
  const past = slots.filter(isHidden)
  const hasOpenSlot = slots.some((s) => !isSlotStarted(s.time, anchor))

  const renderSlot = (slot: any, label: string) => {
    const booked = Number(slot.bookedCount ?? slot.currentParticipants ?? 0)
    const capacity = Number(slot.capacity ?? slot.maxParticipants ?? 1)
    const isFull = booked >= capacity
    const remaining = Math.max(0, capacity - booked)
    const isPast = isSlotStarted(slot.time, anchor)
    const isMine = isBookedByMe(slot)
    const isSelected = selectedId === slot.id
    const isDisabled = isPast || isFull || isMine || isBlocked

    return (
      <button
        key={slot.id}
        type="button"
        disabled={isDisabled}
        aria-pressed={isSelected}
        onClick={() => onSelect(slot.id)}
        className={`p-2 rounded-xl border text-left transition-all flex flex-col gap-0.5 ${
          isMine
            ? 'opacity-85 border-emerald-500/40 bg-emerald-500/10 cursor-not-allowed'
            : isPast
            ? 'opacity-40 bg-muted/20 border-dashed border-border text-muted-foreground cursor-not-allowed'
            : isFull
            ? 'opacity-45 cursor-not-allowed bg-muted/10'
            : isDisabled
            ? 'opacity-40 cursor-not-allowed bg-muted/10'
            : isSelected
            ? 'border-primary bg-primary/10 text-primary font-bold shadow-xs'
            : 'hover:border-foreground/40 bg-card'
        }`}
      >
        <span className={`font-mono break-words ${isPast ? 'line-through text-muted-foreground' : ''}`}>
          {label}
        </span>
        <span className="text-[10px]">
          {isMine ? (
            <span className="text-emerald-500 font-bold">
              予約済み ({remaining > 0 ? `残り ${remaining}名` : '満員'})
            </span>
          ) : isPast ? (
            <span className="text-rose-500/80 font-semibold">受付終了</span>
          ) : isFull ? (
            <span className="text-muted-foreground font-semibold">満員</span>
          ) : (
            <span className="text-muted-foreground">残り {remaining}名</span>
          )}
        </span>
      </button>
    )
  }

  const renderGroups = (list: any[]) =>
    groupByDate(list, anchor).map(([key, group]) => (
      <div key={key} className="space-y-1.5">
        <p className="text-[11px] font-bold text-foreground">{group.date}</p>
        <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
          {group.items.map((item) => renderSlot(item.slot, item.label))}
        </div>
      </div>
    ))

  return (
    <div className="space-y-3 text-xs">
      {!hasOpenSlot && <p className="text-muted-foreground">受付中の枠はありません。</p>}
      {renderGroups(current)}
      {past.length > 0 && (
        <div className="space-y-3">
          <button
            type="button"
            aria-expanded={showPast}
            onClick={() => setShowPast((prev) => !prev)}
            className="flex items-center gap-1 text-[11px] text-muted-foreground hover:text-foreground"
          >
            <ChevronDown className={`size-3.5 transition-transform ${showPast ? 'rotate-180' : ''}`} />
            <span>
              受付終了の枠を{showPast ? '隠す' : '表示'}（{past.length}件）
            </span>
          </button>
          {showPast && renderGroups(past)}
        </div>
      )}
    </div>
  )
}
