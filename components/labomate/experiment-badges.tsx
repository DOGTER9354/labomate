'use client'

import {
  Brain,
  ClipboardList,
  Cpu,
  Glasses,
  HeartPulse,
  Leaf,
  MessageSquare,
  Palette,
  Tag,
  TrendingUp,
  type LucideIcon,
} from 'lucide-react'
import { cn } from '@/lib/utils'
import { useLanguage } from '@/lib/language-context'
import { categoryLabel, isFewSpotsLeft, type Experiment, type ExperimentCategory } from '@/lib/experiments'

const CATEGORY_ICONS: Record<ExperimentCategory, LucideIcon> = {
  'Cognitive Psychology': Brain,
  'Behavioral Economics': TrendingUp,
  'VR / Eye-Tracking': Glasses,
  'Online Survey': ClipboardList,
  'Language & Communication': MessageSquare,
  'Information & Media': Cpu,
  'Design & Art': Palette,
  'Environment & Society': Leaf,
  'Health & Sports': HeartPulse,
  Other: Tag,
}

export function StatusBadge({ experiment }: { experiment: Experiment }) {
  const few = isFewSpotsLeft(experiment)
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-medium',
        few ? 'bg-amber-50 text-amber-700 ring-1 ring-amber-200' : 'bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200',
      )}
    >
      <span className={cn('size-1.5 rounded-full', few ? 'bg-amber-500' : 'bg-emerald-500')} aria-hidden="true" />
      {few ? 'Few Spots Left' : 'Recruiting'}
    </span>
  )
}

export function CategoryBadge({ category }: { category: ExperimentCategory }) {
  const { language } = useLanguage()
  const Icon = CATEGORY_ICONS[category] ?? Tag
  return (
    <span className="inline-flex items-center gap-1 rounded-full bg-accent px-1.5 py-0 text-[10px] font-medium text-accent-foreground">
      <Icon className="size-3" aria-hidden="true" />
      {categoryLabel(category, language === 'ja')}
    </span>
  )
}

export function UnverifiedOwnerBadge() {
  return (
    <span className="inline-flex items-center rounded-full border border-amber-500/40 bg-amber-500/10 px-1.5 py-0 text-[10px] font-bold text-amber-700 dark:text-amber-400">
      大学未認証
    </span>
  )
}

export function RequirementChip({ children }: { children: React.ReactNode }) {
  return (
    <span className="inline-flex items-center rounded-md border bg-muted/50 px-2 py-0.5 text-xs text-secondary-foreground">
      {children}
    </span>
  )
}
