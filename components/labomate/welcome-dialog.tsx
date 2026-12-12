'use client'

import { useRouter } from 'next/navigation'
import { LogIn, Sparkles, Eye, CalendarCheck, Coins } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { useLanguage } from '@/lib/language-context'

export const WELCOME_SEEN_KEY = 'colabo_welcome_seen'

interface WelcomeDialogProps {
  open: boolean
  /** 「ゲストで見る」または ログイン導線を選んだときに呼ばれる（表示済みフラグの保存は呼び出し側） */
  onDismiss: () => void
}

/**
 * 初回訪問（未ログイン）時に1度だけ出すウェルカムダイアログ。
 * 強制リダイレクトはせず、ログイン/新規登録かゲスト閲覧かを選ばせる。
 */
export function WelcomeDialog({ open, onDismiss }: WelcomeDialogProps) {
  const router = useRouter()
  const { language } = useLanguage()
  const isJa = language === 'ja'

  if (!open) return null

  const points = [
    {
      icon: CalendarCheck,
      text: isJa ? '学内の実験・アンケートに予約・回答できる' : 'Book lab studies and answer online surveys',
    },
    {
      icon: Coins,
      text: isJa ? '参加するとLabo Coinがたまる' : 'Earn Labo Coins by participating',
    },
  ]

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="welcome-dialog-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-4 animate-in fade-in duration-200"
    >
      <div className="w-full max-w-sm rounded-2xl border bg-card p-5 sm:p-6 shadow-2xl space-y-4 animate-in zoom-in-95 duration-200">
        <div className="flex items-center gap-3">
          <div className="flex size-10 items-center justify-center rounded-xl bg-primary/10 text-primary">
            <Sparkles className="size-5" />
          </div>
          <div>
            <h3 id="welcome-dialog-title" className="font-bold text-sm sm:text-base text-foreground">
              {isJa ? 'CoLaboへようこそ！' : 'Welcome to CoLabo!'}
            </h3>
            <p className="text-[11px] text-muted-foreground">
              {isJa ? '慶應SFCの研究・プロジェクト共創プラットフォーム' : 'Research & project matching for Keio SFC'}
            </p>
          </div>
        </div>

        <ul className="space-y-2 rounded-xl bg-muted/40 p-3">
          {points.map(({ icon: Icon, text }) => (
            <li key={text} className="flex items-center gap-2 text-xs text-foreground">
              <Icon className="size-3.5 text-primary shrink-0" />
              <span>{text}</span>
            </li>
          ))}
        </ul>

        <p className="text-xs text-muted-foreground leading-relaxed">
          {isJa
            ? 'ログインすると、予約やオンライン回答、コインの獲得ができます。ログイン後は使い方も案内します。'
            : 'Sign in to book, answer surveys and earn coins. We will also show you around after you sign in.'}
        </p>

        <div className="flex flex-col gap-2 pt-1">
          <Button
            onClick={() => {
              onDismiss()
              router.push('/login')
            }}
            className="w-full h-9 text-xs font-bold gap-1.5 bg-primary text-primary-foreground shadow-sm"
          >
            <LogIn className="size-3.5" />
            <span>{isJa ? 'ログイン / 新規登録（無料）' : 'Sign In / Register (Free)'}</span>
          </Button>

          <Button
            variant="ghost"
            size="sm"
            onClick={onDismiss}
            className="w-full h-8 text-xs text-muted-foreground gap-1.5"
          >
            <Eye className="size-3.5" />
            <span>{isJa ? 'ゲストで見る' : 'Browse as Guest'}</span>
          </Button>
        </div>
      </div>
    </div>
  )
}
