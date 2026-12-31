'use client'

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { Button } from '@/components/ui/button'
import { useLanguage } from '@/lib/language-context'

/** ユーザーごとの完了フラグ。ログイン中ユーザーIDを付けて保存する */
export const tourDoneKey = (userId: string) => `colabo_tour_done_${userId}`

interface TourStep {
  /** CSSセレクタ。見つからない/非表示（例: モバイルで隠れる検索バー）の場合そのステップは飛ばす */
  selector: string
  title: { ja: string; en: string }
  body: { ja: string; en: string }
}

const STEPS: TourStep[] = [
  {
    selector: '[data-tour="mode-tabs"]',
    title: { ja: '実験の種類を切り替え', en: 'Switch study type' },
    body: {
      ja: '「対面」と「オンライン」で絞り込めます。対面は日時を予約、オンラインは期限内にフォームへ回答します。',
      en: 'Filter by In-Person (book a time slot) or Online (answer a form before the deadline).',
    },
  },
  {
    selector: '[data-tour="search"]',
    title: { ja: 'キーワードで検索', en: 'Search' },
    body: {
      ja: 'キーワード・学部・場所から実験を探せます。',
      en: 'Find studies by keyword, lab or location.',
    },
  },
  {
    selector: '[data-tour="experiment-list"] > :first-child',
    title: { ja: '気になる実験をタップ', en: 'Tap a study' },
    body: {
      ja: 'カードをタップすると詳細（謝礼・場所・参加条件）が見られ、そこから予約・回答に進めます。',
      en: 'Tap a card to see reward, location and requirements, then book or answer from there.',
    },
  },
  {
    selector: '[data-tour="coins"]',
    title: { ja: 'Labo Coin', en: 'Labo Coins' },
    body: {
      ja: '参加でたまる予定のコインです。ショップでのアイテム交換は準備中で、まだ使えません。',
      en: 'Coins for participating. The item shop is not available yet.',
    },
  },
  {
    selector: '[data-tour="bottom-nav"]',
    title: { ja: '画面下のメニュー', en: 'Bottom menu' },
    body: {
      ja: '「探す」「募集」「ショップ」「マイページ」を切り替えられます。予約の確認や設定はマイページから。',
      en: 'Switch between Explore, Recruit, Shop and Profile. Check bookings and settings in Profile.',
    },
  },
]

const SPOT_PADDING = 6
const TOOLTIP_GAP = 12

function resolveTarget(selector: string): HTMLElement | null {
  const el = document.querySelector<HTMLElement>(selector)
  if (!el) return null
  const r = el.getBoundingClientRect()
  // display:none（モバイルで隠れる要素など）は幅・高さが 0 になる
  return r.width > 0 && r.height > 0 ? el : null
}

interface OnboardingTourProps {
  open: boolean
  /** 最後まで見た・スキップ・Esc のいずれでも呼ばれる */
  onClose: () => void
}

/**
 * 「探す」画面用のスポットライト型ツアー。
 * 対象要素の外側を暗くして吹き出しで説明する。外部ライブラリは使わない。
 */
export function OnboardingTour({ open, onClose }: OnboardingTourProps) {
  const { language } = useLanguage()
  const lang = language === 'ja' ? 'ja' : 'en'
  const isJa = lang === 'ja'

  // 開いた時点で実在するステップだけに絞る
  const [steps, setSteps] = useState<TourStep[]>([])
  const [index, setIndex] = useState(0)
  const [rect, setRect] = useState<DOMRect | null>(null)
  const nextButtonRef = useRef<HTMLButtonElement>(null)

  useEffect(() => {
    if (!open) return
    const available = STEPS.filter((s) => resolveTarget(s.selector))
    setSteps(available)
    setIndex(0)
    if (available.length === 0) onClose()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open])

  const step = steps[index]

  const measure = useCallback(() => {
    if (!step) return
    const el = resolveTarget(step.selector)
    setRect(el ? el.getBoundingClientRect() : null)
  }, [step])

  // ステップ切替時：対象を画面内に出してから位置を測る
  useLayoutEffect(() => {
    if (!open || !step) return
    const el = resolveTarget(step.selector)
    el?.scrollIntoView({ block: 'center', behavior: 'auto' })
    measure()
    nextButtonRef.current?.focus()
  }, [open, step, measure])

  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
    }
    window.addEventListener('resize', measure)
    window.addEventListener('scroll', measure, true)
    window.addEventListener('keydown', onKey)
    return () => {
      window.removeEventListener('resize', measure)
      window.removeEventListener('scroll', measure, true)
      window.removeEventListener('keydown', onKey)
    }
  }, [open, measure, onClose])

  const tooltipStyle = useMemo<React.CSSProperties>(() => {
    if (!rect) return {}
    const vw = window.innerWidth
    const vh = window.innerHeight
    const width = Math.min(320, vw - 24)
    const left = Math.min(Math.max(12, rect.left + rect.width / 2 - width / 2), vw - width - 12)
    // 対象が画面の上半分なら下に、下半分なら上に出す（高さを測らずに済むよう bottom 基準）
    const below = rect.top + rect.height / 2 < vh / 2
    return below
      ? { width, left, top: rect.bottom + SPOT_PADDING + TOOLTIP_GAP }
      : { width, left, bottom: vh - rect.top + SPOT_PADDING + TOOLTIP_GAP }
  }, [rect])

  if (!open || !step || !rect) return null

  const isLast = index === steps.length - 1

  return (
    <div className="fixed inset-0 z-[60]" role="dialog" aria-modal="true" aria-label={isJa ? '使い方ガイド' : 'App tour'}>
      {/* 背面の操作を止める透明レイヤー */}
      <div className="absolute inset-0" />

      {/* スポットライト（外側を巨大な box-shadow で暗くする） */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed rounded-2xl transition-all duration-200"
        style={{
          top: rect.top - SPOT_PADDING,
          left: rect.left - SPOT_PADDING,
          width: rect.width + SPOT_PADDING * 2,
          height: rect.height + SPOT_PADDING * 2,
          boxShadow: '0 0 0 9999px rgba(0, 0, 0, 0.62)',
        }}
      />

      <div
        className="fixed rounded-2xl border bg-card p-4 shadow-2xl space-y-3 animate-in fade-in zoom-in-95 duration-200"
        style={tooltipStyle}
      >
        <div className="space-y-1">
          <p className="text-[10px] font-bold text-primary tabular-nums">
            {index + 1} / {steps.length}
          </p>
          <h3 className="text-sm font-bold text-foreground">{step.title[lang]}</h3>
          <p className="text-xs text-muted-foreground leading-relaxed">{step.body[lang]}</p>
        </div>

        <div className="flex items-center justify-between gap-2">
          <Button
            variant="ghost"
            size="sm"
            onClick={onClose}
            className="h-8 px-2 text-xs text-muted-foreground"
          >
            {isJa ? 'スキップ' : 'Skip'}
          </Button>
          <div className="flex items-center gap-1.5">
            {index > 0 && (
              <Button
                variant="outline"
                size="sm"
                onClick={() => setIndex((i) => i - 1)}
                className="h-8 px-3 text-xs font-semibold"
              >
                {isJa ? '戻る' : 'Back'}
              </Button>
            )}
            <Button
              ref={nextButtonRef}
              size="sm"
              onClick={() => (isLast ? onClose() : setIndex((i) => i + 1))}
              className="h-8 px-3 text-xs font-bold bg-primary text-primary-foreground"
            >
              {isLast ? (isJa ? '始める' : 'Get started') : isJa ? '次へ' : 'Next'}
            </Button>
          </div>
        </div>
      </div>
    </div>
  )
}
