'use client'

import { VerifiedBadge } from '@/components/labomate/verified-badge'
import { User } from 'lucide-react'
import { useLanguage } from '@/lib/language-context'
import { standingLabel } from '@/lib/standing'
import { Badge } from '@/components/ui/badge'
import { experimentImageUrl } from '@/lib/experiment-images'
import type { PublicProfile } from '@/lib/public-profile'

export function ProfileAvatar({ path, className = 'size-14' }: { path: string | null; className?: string }) {
  return (
    <span
      className={`${className} flex shrink-0 items-center justify-center overflow-hidden rounded-full border bg-primary/10 text-primary`}
    >
      {path ? (
        <img src={experimentImageUrl(path)} alt="" className="size-full object-cover" />
      ) : (
        <User className="size-1/2" />
      )}
    </span>
  )
}

/** ヘッダー画像。設定していなければ CoLabo の画像を出す。広い画面では大きくなりすぎないように横長にする */
export function ProfileHeaderImage({ path }: { path: string | null }) {
  return (
    <img
      src={path ? experimentImageUrl(path) : '/colabo-header.jpg'}
      alt=""
      className="aspect-[3/1] w-full object-cover sm:aspect-[4/1]"
    />
  )
}

/** 他の人から見えるプロフィール。公開ページと編集画面のプレビューで同じものを使う */
export function PublicProfileCard({
  profile,
  underName,
  actions,
}: {
  profile: PublicProfile
  /** 表示名の下に足すもの（マイページのフォロー数） */
  underName?: React.ReactNode
  /** 操作ボタン。広い画面では名前の段の右端、狭い画面では名前の下に置く */
  actions?: React.ReactNode
}) {
  const { language } = useLanguage()
  const affiliation = [standingLabel(profile.standing, language === 'ja'), profile.labName]
    .filter(Boolean)
    .join('・')
  return (
    <div className="overflow-hidden rounded-2xl border bg-card">
      <ProfileHeaderImage path={profile.headerPath} />
      <div className="p-5 space-y-3">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start">
      <div className="flex min-w-0 flex-1 items-start gap-3">
        {/* アイコンはヘッダー画像の下端に重ねる */}
        <span className="relative -mt-10 rounded-full bg-card">
          <ProfileAvatar path={profile.avatarPath} />
        </span>
        <div className="min-w-0">
          <p className="text-base font-bold text-foreground break-words">
            {profile.displayName || '（表示名なし）'}
          </p>
          {profile.showBadge && profile.institution && (
            <VerifiedBadge institution={profile.institution} />
          )}
          {affiliation && (
            <p className="text-xs text-muted-foreground break-words">{affiliation}（自己申告）</p>
          )}
          {underName && <div className="mt-1">{underName}</div>}
        </div>
      </div>
      {/* 狭い画面では、名前の文字の位置にそろえる */}
      {actions && (
        <div className="flex flex-wrap items-center gap-3 pl-[4.25rem] sm:shrink-0 sm:justify-end sm:pl-0">
          {actions}
        </div>
      )}
      </div>
      {profile.bio && (
        <p className="text-xs text-foreground/90 whitespace-pre-wrap break-words">{profile.bio}</p>
      )}
      {profile.interests.length > 0 && (
        <div className="flex flex-wrap gap-1.5">
          {profile.interests.map((interest) => (
            <Badge key={interest} variant="secondary" className="text-[11px]">
              {interest}
            </Badge>
          ))}
        </div>
      )}
      </div>
    </div>
  )
}
