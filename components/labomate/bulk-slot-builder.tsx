'use client'

import { useState } from 'react'
import { Plus, X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { AnalogTimePicker } from '@/components/labomate/analog-time-picker'
import { MultiDatePicker } from '@/components/labomate/multi-date-picker'
import { BULK_SLOT_LIMIT, generateBulkSlots } from '@/lib/slot-bulk'

interface BulkSlotBuilderProps {
  duration: number // 分
  breakMins: number
  onBreakChange: (val: number) => void
  capacity: number
  onCapacityChange: (val: number) => void
  anchor: string
  existingTimes: string[]
  /** 総募集人数を手で入力していると、枠を足しても合計は増えない */
  isTotalFixed: boolean
  onAdd: (times: string[]) => void
}

const WEEKDAY_NAMES = ['日', '月', '火', '水', '木', '金', '土']

const dateLabel = (date: string) => {
  const [y, m, d] = date.split('-').map(Number)
  return `${m}/${d} (${WEEKDAY_NAMES[new Date(y, m - 1, d).getDay()]})`
}

/** 複数の日を選んで、同じ時間帯の枠をまとめて作る */
export function BulkSlotBuilder({
  duration,
  breakMins,
  onBreakChange,
  capacity,
  onCapacityChange,
  anchor,
  existingTimes,
  isTotalFixed,
  onAdd,
}: BulkSlotBuilderProps) {
  const [dates, setDates] = useState<string[]>([])
  const [from, setFrom] = useState('13:00')
  const [to, setTo] = useState('17:00')
  // プレビューで外した枠
  const [excluded, setExcluded] = useState<string[]>([])
  const [addedCount, setAddedCount] = useState(0)

  const result = generateBulkSlots({
    dates,
    from,
    to,
    duration,
    breakMins,
    anchor,
    existingTimes,
  })
  const candidates = result.slots.filter((s) => !excluded.includes(s.time))
  const selected = candidates.slice(0, BULK_SLOT_LIMIT)
  const overLimit = candidates.length - selected.length
  const excludedCount = result.slots.length - candidates.length
  const skipped = result.past + result.duplicate + result.tooFar

  // 条件を変えたら、追加の完了メッセージは消す
  const change = <T,>(setter: (val: T) => void) => (val: T) => {
    setAddedCount(0)
    setter(val)
  }

  const handleAdd = () => {
    onAdd(selected.map((s) => s.time))
    setAddedCount(selected.length)
    // 上限を超えた分があるときは、選んだ日を残して続けて追加できるようにする
    if (overLimit === 0) {
      setDates([])
      setExcluded([])
    }
  }

  return (
    <div className="space-y-3.5">
      <div className="space-y-1.5">
        <Label className="text-[11px] text-muted-foreground font-medium">
          日付（何日でも選べます）
        </Label>
        <MultiDatePicker value={dates} onChange={change(setDates)} />
      </div>

      <div className="grid grid-cols-2 gap-3.5">
        <div className="space-y-1.5">
          <Label className="text-[11px] text-muted-foreground font-medium">時間帯の開始</Label>
          <AnalogTimePicker value={from} onChange={change(setFrom)} />
        </div>
        <div className="space-y-1.5">
          <Label className="text-[11px] text-muted-foreground font-medium">時間帯の終了</Label>
          <AnalogTimePicker value={to} onChange={change(setTo)} />
        </div>
        <div className="space-y-1.5">
          <Label className="text-[11px] text-muted-foreground font-medium">休憩（分）</Label>
          <Input
            type="number"
            min="0"
            value={breakMins}
            onChange={(e) => change(onBreakChange)(Math.max(0, parseInt(e.target.value) || 0))}
            className="text-xs bg-background font-bold h-10 text-center"
          />
        </div>
        <div className="space-y-1.5">
          <Label className="text-[11px] text-muted-foreground font-medium">定員（名）</Label>
          <Input
            type="number"
            min="1"
            value={capacity}
            onChange={(e) => onCapacityChange(parseInt(e.target.value) || 1)}
            className="text-xs bg-background font-bold h-10 text-center"
          />
        </div>
      </div>

      <p className="text-[11px] text-muted-foreground">
        所要時間 {duration}分の枠を、時間帯に収まる分だけ作ります（0時をまたぐ枠は「1枠ずつ」で追加してください）。
      </p>

      {dates.length > 0 && (
        <div className="space-y-2 pt-2 border-t border-primary/15">
          {result.slots.length === 0 && skipped === 0 && (
            <p className="text-[11px] text-amber-600 dark:text-amber-400">
              作れる枠がありません。時間帯が所要時間より長いか確認してください。
            </p>
          )}

          {selected.length > 0 && (
            <div className="max-h-56 overflow-y-auto space-y-2 pr-1">
              {[...new Set(selected.map((s) => s.date))].map((date) => (
                <div key={date} className="space-y-1">
                  <p className="text-[11px] font-bold text-foreground">{dateLabel(date)}</p>
                  <div className="flex flex-wrap gap-1.5">
                    {selected
                      .filter((s) => s.date === date)
                      .map((s) => (
                        <button
                          key={s.time}
                          type="button"
                          onClick={() => setExcluded((prev) => [...prev, s.time])}
                          aria-label={`${s.time} を外す`}
                          className="flex items-center gap-1 px-2 py-1 rounded-lg border bg-background font-mono text-[11px] hover:border-destructive hover:text-destructive"
                        >
                          {s.time.split(' ').pop()}
                          <X className="size-3" />
                        </button>
                      ))}
                  </div>
                </div>
              ))}
            </div>
          )}

          <div className="space-y-0.5 text-[11px] text-muted-foreground">
            {result.past > 0 && <p>過ぎた時刻の {result.past}枠は除きました。</p>}
            {result.duplicate > 0 && <p>登録済みと同じ日時の {result.duplicate}枠は除きました。</p>}
            {result.tooFar > 0 && <p>先の日付すぎる {result.tooFar}枠は作れません。</p>}
            {overLimit > 0 && (
              <p>
                一度に追加できるのは {BULK_SLOT_LIMIT}枠までです。残り {overLimit}枠は、続けて追加してください。
              </p>
            )}
            {excludedCount > 0 && (
              <button type="button" onClick={() => setExcluded([])} className="text-primary hover:underline">
                外した {excludedCount}枠を戻す
              </button>
            )}
          </div>
        </div>
      )}

      {isTotalFixed && (
        <p className="text-[11px] text-amber-600 dark:text-amber-400">
          総募集人数を手で入力しているため、枠を足しても合計は増えません。上の「スロットの合計値にリセット」で合わせられます。
        </p>
      )}

      {addedCount > 0 && (
        <p role="status" className="text-[11px] font-bold text-primary">
          {addedCount}枠を追加しました。下の一覧で確認できます。
        </p>
      )}

      <Button
        type="button"
        size="sm"
        onClick={handleAdd}
        disabled={selected.length === 0}
        className="w-full h-9 text-xs font-bold gap-1"
      >
        <Plus className="size-3.5" />
        <span>{selected.length > 0 ? `${selected.length}件の枠を追加` : '日付を選んでください'}</span>
      </Button>
    </div>
  )
}
