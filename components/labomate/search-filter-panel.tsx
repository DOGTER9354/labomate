'use client'

import { useState } from 'react'
import Link from 'next/link'
import { Search, SlidersHorizontal, X, UserCheck } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { useLanguage } from '@/lib/language-context'
import { CATEGORIES, categoryLabel, type ExperimentCategory } from '@/lib/experiments'
import {
  DEFAULT_FILTERS,
  REWARD_TYPE_OPTIONS,
  countActiveFilters,
  isProfileUnset,
  type ExperimentFilters,
  type FilterProfile,
  type RewardTypeId,
} from '@/lib/experiment-filters'

interface SearchFilterPanelProps {
  query: string
  onQueryChange: (q: string) => void
  filters: ExperimentFilters
  onFiltersChange: (f: ExperimentFilters) => void
  profile: FilterProfile
  /** ログイン中でフォロー機能が使えるときだけ「フォロー中」の絞り込みを出す */
  followingCount: number | null
}

function Chip({
  active,
  onClick,
  children,
}: {
  active: boolean
  onClick: () => void
  children: React.ReactNode
}) {
  return (
    <button
      type="button"
      aria-pressed={active}
      onClick={onClick}
      className={`rounded-full border px-3 py-1.5 text-xs font-medium transition-colors ${
        active
          ? 'border-primary bg-primary text-primary-foreground'
          : 'border-border bg-card text-muted-foreground hover:border-primary/40 hover:text-foreground'
      }`}
    >
      {children}
    </button>
  )
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="space-y-1.5">
      <p className="text-[11px] font-bold text-foreground">{title}</p>
      {children}
    </div>
  )
}

const toggle = <T,>(list: T[], item: T): T[] =>
  list.includes(item) ? list.filter((x) => x !== item) : [...list, item]

/** 「探す」画面の検索バー＋絞り込みパネル（モバイルでも表示） */
export function SearchFilterPanel({
  query,
  onQueryChange,
  filters,
  onFiltersChange,
  profile,
  followingCount,
}: SearchFilterPanelProps) {
  const { language } = useLanguage()
  const isJa = language === 'ja'
  const [open, setOpen] = useState(false)

  const activeCount = countActiveFilters(filters)
  const set = (patch: Partial<ExperimentFilters>) => onFiltersChange({ ...filters, ...patch })
  const profileUnset = isProfileUnset(profile)

  const registered = [profile.dominantHand, profile.vision, profile.gender].filter(
    (v) => v && v !== '設定なし'
  )

  // 有効な条件を、パネルを閉じていても分かるようにチップで並べる（×で個別に外せる）
  const activeChips: { key: string; label: string; remove: () => void }[] = []
  for (const c of filters.categories) {
    activeChips.push({
      key: `cat-${c}`,
      label: categoryLabel(c, isJa),
      remove: () => set({ categories: filters.categories.filter((x) => x !== c) }),
    })
  }
  if (filters.reward === 'yes') {
    activeChips.push({
      key: 'reward-yes',
      label: isJa ? '謝礼あり' : 'With reward',
      remove: () => set({ reward: 'any', rewardTypes: [] }),
    })
    for (const t of filters.rewardTypes) {
      const opt = REWARD_TYPE_OPTIONS.find((o) => o.id === t)
      activeChips.push({
        key: `rt-${t}`,
        label: opt ? (isJa ? opt.ja : opt.en) : t,
        remove: () => set({ rewardTypes: filters.rewardTypes.filter((x) => x !== t) }),
      })
    }
  }
  if (filters.reward === 'no') {
    activeChips.push({
      key: 'reward-no',
      label: isJa ? '謝礼なし' : 'No reward',
      remove: () => set({ reward: 'any' }),
    })
  }
  if (filters.highReward)
    activeChips.push({ key: 'high', label: '¥2,000+', remove: () => set({ highReward: false }) })
  if (filters.shortTime)
    activeChips.push({ key: 'short', label: isJa ? '30分以内' : '≤ 30 min', remove: () => set({ shortTime: false }) })
  if (filters.hasSpots)
    activeChips.push({ key: 'spots', label: isJa ? '空きあり' : 'Spots left', remove: () => set({ hasSpots: false }) })
  if (filters.matchProfile)
    activeChips.push({
      key: 'profile',
      label: isJa ? '自分に合うもの' : 'Matches me',
      remove: () => set({ matchProfile: false }),
    })

  if (filters.followingOnly)
    activeChips.push({
      key: 'following',
      label: isJa ? 'フォロー中の人' : 'Following',
      remove: () => set({ followingOnly: false }),
    })

  return (
    <div data-tour="search" className="space-y-2">
      <div className="flex items-center gap-2">
        <div className="relative flex-1">
          <Search className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            type="search"
            value={query}
            onChange={(e) => onQueryChange(e.target.value)}
            placeholder={isJa ? 'キーワード・研究室・場所・カテゴリで検索' : 'Search by keyword, lab, location, category'}
            aria-label={isJa ? '実験を検索' : 'Search studies'}
            className="h-10 rounded-full bg-muted/40 pl-9 pr-9 text-xs focus-visible:ring-1 [&::-webkit-search-cancel-button]:hidden"
          />
          {query && (
            <button
              type="button"
              onClick={() => onQueryChange('')}
              aria-label={isJa ? '検索をクリア' : 'Clear search'}
              className="absolute right-2.5 top-1/2 flex size-5 -translate-y-1/2 items-center justify-center rounded-full text-muted-foreground hover:bg-muted hover:text-foreground"
            >
              <X className="size-3.5" />
            </button>
          )}
        </div>

        <Button
          type="button"
          variant={open || activeCount > 0 ? 'secondary' : 'outline'}
          onClick={() => setOpen((v) => !v)}
          aria-expanded={open}
          className="h-10 shrink-0 gap-1.5 rounded-full px-3.5 text-xs font-bold"
        >
          <SlidersHorizontal className="size-3.5" />
          <span>{isJa ? '絞り込み' : 'Filters'}</span>
          {activeCount > 0 && (
            <span className="flex size-4 items-center justify-center rounded-full bg-primary text-[10px] font-bold text-primary-foreground">
              {activeCount}
            </span>
          )}
        </Button>
      </div>

      {open && (
        <div className="space-y-4 rounded-2xl border bg-card p-3.5 shadow-xs animate-in fade-in duration-200 sm:p-4">
          <Section title={isJa ? 'カテゴリ（複数選択可）' : 'Category (multiple)'}>
            <div className="flex flex-wrap gap-1.5">
              {CATEGORIES.map((c) => (
                <Chip
                  key={c.id}
                  active={filters.categories.includes(c.id)}
                  onClick={() => set({ categories: toggle<ExperimentCategory>(filters.categories, c.id) })}
                >
                  {isJa ? c.ja : c.en}
                </Chip>
              ))}
            </div>
          </Section>

          <Section title={isJa ? '謝礼' : 'Reward'}>
            <div className="flex flex-wrap gap-1.5">
              <Chip active={filters.reward === 'any'} onClick={() => set({ reward: 'any', rewardTypes: [] })}>
                {isJa ? 'すべて' : 'Any'}
              </Chip>
              <Chip active={filters.reward === 'yes'} onClick={() => set({ reward: 'yes' })}>
                {isJa ? '謝礼あり' : 'With reward'}
              </Chip>
              <Chip active={filters.reward === 'no'} onClick={() => set({ reward: 'no', rewardTypes: [] })}>
                {isJa ? '謝礼なし' : 'No reward'}
              </Chip>
            </div>
            {filters.reward === 'yes' && (
              <div className="flex flex-wrap items-center gap-1.5 pt-1">
                <span className="text-[11px] text-muted-foreground">{isJa ? '種類:' : 'Type:'}</span>
                {REWARD_TYPE_OPTIONS.map((o) => (
                  <Chip
                    key={o.id}
                    active={filters.rewardTypes.includes(o.id)}
                    onClick={() => set({ rewardTypes: toggle<RewardTypeId>(filters.rewardTypes, o.id) })}
                  >
                    {isJa ? o.ja : o.en}
                  </Chip>
                ))}
                <Chip active={filters.highReward} onClick={() => set({ highReward: !filters.highReward })}>
                  ¥2,000+
                </Chip>
              </div>
            )}
          </Section>

          <Section title={isJa ? 'その他の条件' : 'More'}>
            <div className="flex flex-wrap gap-1.5">
              <Chip active={filters.shortTime} onClick={() => set({ shortTime: !filters.shortTime })}>
                {isJa ? '30分以内' : '≤ 30 min'}
              </Chip>
              <Chip active={filters.hasSpots} onClick={() => set({ hasSpots: !filters.hasSpots })}>
                {isJa ? '空きあり' : 'Spots left'}
              </Chip>
              {followingCount !== null && (
                <Chip active={filters.followingOnly} onClick={() => set({ followingOnly: !filters.followingOnly })}>
                  {isJa ? 'フォロー中の人の募集' : 'From people I follow'}
                </Chip>
              )}
            </div>
            {filters.followingOnly && followingCount === 0 && (
              <p className="text-[11px] text-muted-foreground">
                {isJa
                  ? 'まだ誰もフォローしていません。募集の詳細の「募集者」からフォローできます。'
                  : 'You are not following anyone yet. Open the organizer from a study to follow them.'}
              </p>
            )}
          </Section>

          <Section title={isJa ? '自分の適性' : 'Eligibility'}>
            <button
              type="button"
              role="switch"
              aria-checked={filters.matchProfile}
              onClick={() => set({ matchProfile: !filters.matchProfile })}
              className={`flex w-full items-center gap-2.5 rounded-xl border px-3 py-2.5 text-left transition-colors ${
                filters.matchProfile ? 'border-primary bg-primary/10' : 'border-border bg-background/60 hover:border-primary/40'
              }`}
            >
              <UserCheck className={`size-4 shrink-0 ${filters.matchProfile ? 'text-primary' : 'text-muted-foreground'}`} />
              <span className="min-w-0 flex-1">
                <span className="block text-xs font-bold text-foreground">
                  {isJa ? '自分の条件に合うものだけ表示' : 'Only studies that fit me'}
                </span>
                <span className="mt-0.5 block text-[11px] text-muted-foreground">
                  {isJa
                    ? '利き手・視力・性別の条件が合わない実験を除きます'
                    : 'Hides studies whose hand / vision / gender requirements do not match your profile'}
                </span>
              </span>
              <span
                aria-hidden="true"
                className={`flex h-5 w-9 shrink-0 items-center rounded-full p-0.5 transition-colors ${
                  filters.matchProfile ? 'bg-primary' : 'bg-muted-foreground/30'
                }`}
              >
                <span
                  className={`size-4 rounded-full bg-white shadow transition-transform ${
                    filters.matchProfile ? 'translate-x-4' : ''
                  }`}
                />
              </span>
            </button>

            <p className="text-[11px] text-muted-foreground">
              {profileUnset ? (
                <>
                  {isJa ? 'プロフィールが未設定のため、現在は全件が対象になります。' : 'Your profile is empty, so every study currently matches. '}
                  <Link href="/profile" className="font-semibold text-primary hover:underline">
                    {isJa ? 'プロフィールを設定する' : 'Set up profile'}
                  </Link>
                </>
              ) : (
                <>
                  {isJa ? '登録内容: ' : 'Your profile: '}
                  {registered.join(' / ')}
                  {isJa ? '（未設定の項目は条件に使いません）' : ' (unset fields are ignored)'}
                </>
              )}
            </p>
          </Section>

          <div className="flex items-center justify-between border-t pt-3">
            <Button
              type="button"
              variant="ghost"
              size="sm"
              disabled={activeCount === 0}
              onClick={() => onFiltersChange(DEFAULT_FILTERS)}
              className="h-8 px-2 text-xs font-semibold text-muted-foreground"
            >
              {isJa ? 'すべてクリア' : 'Clear all'}
            </Button>
            <Button type="button" size="sm" onClick={() => setOpen(false)} className="h-8 px-4 text-xs font-bold">
              {isJa ? '閉じる' : 'Done'}
            </Button>
          </div>
        </div>
      )}

      {!open && activeChips.length > 0 && (
        <div className="flex flex-wrap items-center gap-1.5">
          {activeChips.map((c) => (
            <button
              key={c.key}
              type="button"
              onClick={c.remove}
              aria-label={`${c.label} ${isJa ? 'を外す' : '– remove'}`}
              className="inline-flex items-center gap-1 rounded-full border border-primary/30 bg-primary/10 px-2.5 py-1 text-[11px] font-semibold text-primary transition-colors hover:bg-primary/20"
            >
              <span>{c.label}</span>
              <X className="size-3" />
            </button>
          ))}
          <button
            type="button"
            onClick={() => onFiltersChange(DEFAULT_FILTERS)}
            className="px-1 text-[11px] font-semibold text-muted-foreground hover:text-foreground"
          >
            {isJa ? 'すべてクリア' : 'Clear all'}
          </button>
        </div>
      )}
    </div>
  )
}
