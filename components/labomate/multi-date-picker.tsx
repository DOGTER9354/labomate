'use client'

import { useState } from 'react'
import { ChevronLeft, ChevronRight } from 'lucide-react'

interface MultiDatePickerProps {
  value: string[] // "YYYY-MM-DD"
  onChange: (val: string[]) => void
}

const WEEKDAY_NAMES = ['日', '月', '火', '水', '木', '金', '土']
const pad = (n: number) => String(n).padStart(2, '0')

/** 日をタップして複数選ぶカレンダー。過ぎた日は選べない */
export function MultiDatePicker({ value, onChange }: MultiDatePickerProps) {
  const today = new Date()
  const todayKey = `${today.getFullYear()}-${pad(today.getMonth() + 1)}-${pad(today.getDate())}`
  const [view, setView] = useState(() => new Date(today.getFullYear(), today.getMonth(), 1))

  const year = view.getFullYear()
  const month = view.getMonth()
  const isCurrentMonth = year === today.getFullYear() && month === today.getMonth()
  const daysInMonth = new Date(year, month + 1, 0).getDate()

  const toggle = (key: string) =>
    onChange(value.includes(key) ? value.filter((d) => d !== key) : [...value, key].sort())

  return (
    <div className="rounded-xl border bg-background p-2.5 space-y-1.5">
      <div className="flex items-center justify-between">
        <button
          type="button"
          onClick={() => setView(new Date(year, month - 1, 1))}
          disabled={isCurrentMonth}
          aria-label="前の月"
          className="p-1.5 rounded-lg hover:bg-muted disabled:opacity-20"
        >
          <ChevronLeft className="size-4" />
        </button>
        <span className="font-bold text-xs text-foreground">
          {year}年 {month + 1}月
        </span>
        <button
          type="button"
          onClick={() => setView(new Date(year, month + 1, 1))}
          aria-label="次の月"
          className="p-1.5 rounded-lg hover:bg-muted"
        >
          <ChevronRight className="size-4" />
        </button>
      </div>

      <div className="grid grid-cols-7 gap-1 text-center">
        {WEEKDAY_NAMES.map((w) => (
          <span key={w} className="text-[10px] font-bold text-muted-foreground py-1">
            {w}
          </span>
        ))}
        {Array.from({ length: view.getDay() }, (_, i) => (
          <span key={`blank-${i}`} />
        ))}
        {Array.from({ length: daysInMonth }, (_, i) => {
          const day = i + 1
          const key = `${year}-${pad(month + 1)}-${pad(day)}`
          const isSelected = value.includes(key)
          return (
            <button
              key={key}
              type="button"
              disabled={key < todayKey}
              aria-pressed={isSelected}
              onClick={() => toggle(key)}
              className={`h-9 rounded-lg border text-xs font-bold transition-all disabled:opacity-20 disabled:border-transparent ${
                isSelected
                  ? 'bg-primary text-primary-foreground border-primary shadow-sm'
                  : 'border-border/40 hover:bg-muted text-foreground'
              }`}
            >
              {day}
            </button>
          )
        })}
      </div>

      <div className="flex items-center justify-between text-[11px] text-muted-foreground">
        <span>{value.length}日を選択中</span>
        {value.length > 0 && (
          <button type="button" onClick={() => onChange([])} className="text-primary hover:underline">
            選択を解除
          </button>
        )}
      </div>
    </div>
  )
}
