'use client'

import { VerifiedBadge } from '@/components/labomate/verified-badge'
import { User } from 'lucide-react'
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

/** 他の人から見えるプロフィール。公開ページと編集画面のプレビューで同じものを使う */
export function PublicProfileCard({
  profile,
  underName,
}: {
  profile: PublicProfile
  /** 表示名の下に足すもの（マイページのフォロー数） */
  underName?: React.ReactNode
}) {
  return (
    <div className="rounded-2xl border bg-card p-5 space-y-3">
      <div className="flex items-center gap-3">
        <ProfileAvatar path={profile.avatarPath} />
        <div className="min-w-0">
          <p className="text-base font-bold text-foreground break-words">
            {profile.displayName || '（表示名なし）'}
          </p>
          {profile.showBadge && profile.institution && (
            <VerifiedBadge institution={profile.institution} />
          )}
          {profile.labName && (
            <p className="text-xs text-muted-foreground break-words">{profile.labName}（自己申告）</p>
          )}
          {underName && <div className="mt-1">{underName}</div>}
        </div>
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
  )
}
