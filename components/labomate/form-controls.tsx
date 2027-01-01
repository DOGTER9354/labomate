'use client'

// 募集フォームの共通部品

/** 今どちらが選ばれているかが分かる2択（以上）のボタン */
export function ChoiceButtons<T extends string>({
  label,
  options,
  value,
  onChange,
}: {
  label: string
  options: readonly { value: T; label: string }[]
  value: T
  onChange: (value: T) => void
}) {
  return (
    <div role="group" aria-label={label} className="flex flex-wrap gap-1 shrink-0">
      {options.map((option) => (
        <button
          key={option.value}
          type="button"
          aria-pressed={value === option.value}
          onClick={() => onChange(option.value)}
          className={`px-3 py-1.5 rounded-lg text-xs font-bold border transition-all ${
            value === option.value
              ? 'bg-primary text-primary-foreground border-primary shadow-xs'
              : 'bg-muted/60 text-muted-foreground border-border hover:bg-muted'
          }`}
        >
          {option.label}
        </button>
      ))}
    </div>
  )
}

/** 項目名と説明の横（スマホでは下）に選択ボタンを置く行 */
export function SettingRow({
  title,
  description,
  children,
}: {
  title: React.ReactNode
  description?: React.ReactNode
  children: React.ReactNode
}) {
  return (
    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 p-3 rounded-lg bg-background border text-xs">
      <div className="space-y-0.5">
        <p className="font-bold text-foreground">{title}</p>
        {description && <p className="text-[11px] text-muted-foreground leading-snug">{description}</p>}
      </div>
      {children}
    </div>
  )
}

export function SectionHeading({ number, title }: { number: number; title: string }) {
  return (
    <h3 className="flex items-center gap-2 border-t pt-5 text-sm font-bold text-foreground">
      <span className="flex size-5 items-center justify-center rounded-full bg-primary text-[11px] text-primary-foreground">
        {number}
      </span>
      {title}
    </h3>
  )
}
