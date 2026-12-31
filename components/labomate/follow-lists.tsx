'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogTitle } from '@/components/ui/dialog'
import { ProfileAvatar } from '@/components/labomate/public-profile-view'
import { fetchFollowing, fetchMyFollowers, unfollow, type FollowedUser } from '@/lib/follows'

type Tab = 'following' | 'followers'

const UNAVAILABLE = '現在利用できません。'

function UserRow({ item, action }: { item: FollowedUser; action?: React.ReactNode }) {
  return (
    <li className="flex items-center gap-3">
      <Link href={`/u/${item.id}`} className="flex min-w-0 flex-1 items-center gap-3">
        <ProfileAvatar path={item.avatarPath} className="size-9" />
        <span className="min-w-0">
          <span className="block truncate font-bold text-foreground">{item.displayName}</span>
          {item.labName && (
            <span className="block truncate text-muted-foreground">{item.labName}</span>
          )}
        </span>
      </Link>
      {action}
    </li>
  )
}

/** マイページの表示名の下の「フォロー中」「フォロワー」。押すと一覧が開く。どちらも本人だけに見える */
export function FollowStats({ userId }: { userId: string }) {
  const [tab, setTab] = useState<Tab>('following')
  const [open, setOpen] = useState(false)
  const [following, setFollowing] = useState<FollowedUser[] | null>(null)
  const [followers, setFollowers] = useState<{ named: FollowedUser[]; total: number } | null>(null)
  const [followingFailed, setFollowingFailed] = useState(false)
  const [followersFailed, setFollowersFailed] = useState(false)
  const [removeError, setRemoveError] = useState(false)

  useEffect(() => {
    let cancelled = false
    fetchFollowing(userId)
      .then((result) => {
        if (!cancelled) setFollowing(result)
      })
      .catch((e) => {
        console.warn('Failed to load following:', e)
        if (!cancelled) setFollowingFailed(true)
      })
    fetchMyFollowers()
      .then((result) => {
        if (!cancelled) setFollowers(result)
      })
      .catch((e) => {
        console.warn('Failed to load followers:', e)
        if (!cancelled) setFollowersFailed(true)
      })
    return () => {
      cancelled = true
    }
  }, [userId])

  const remove = async ({ id: targetId, displayName }: FollowedUser) => {
    if (!window.confirm(`${displayName || 'この人'}さんのフォローを解除しますか？`)) return
    setRemoveError(false)
    try {
      await unfollow(userId, targetId)
      setFollowing((prev) => prev?.filter((item) => item.id !== targetId) ?? null)
    } catch (e) {
      console.warn('Failed to unfollow:', e)
      setRemoveError(true)
    }
  }

  const tabs: { id: Tab; label: string; count: number | undefined }[] = [
    { id: 'following', label: 'フォロー中', count: following?.length },
    { id: 'followers', label: 'フォロワー', count: followers?.total },
  ]
  const hidden = followers ? followers.total - followers.named.length : 0

  return (
    <>
      <div className="flex gap-4 text-xs">
        {tabs.map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => {
              setTab(t.id)
              setOpen(true)
            }}
            className="text-muted-foreground hover:text-foreground"
          >
            {t.label} <span className="font-bold text-foreground">{t.count ?? '–'}</span>
          </button>
        ))}
      </div>

      <Dialog open={open} onOpenChange={setOpen}>
        {/* スマホでは下から、広い画面では中央に開く */}
        <DialogContent className="top-auto bottom-0 flex max-h-[75dvh] max-w-full translate-y-0 flex-col gap-3 overflow-y-auto rounded-b-none text-xs sm:top-1/2 sm:bottom-auto sm:max-w-sm sm:-translate-y-1/2 sm:rounded-xl">
          <DialogTitle className="sr-only">フォロー中とフォロワー</DialogTitle>
          <div className="flex gap-2 pr-8">
            {tabs.map((t) => (
              <Button
                key={t.id}
                type="button"
                size="sm"
                variant={tab === t.id ? 'secondary' : 'ghost'}
                aria-pressed={tab === t.id}
                onClick={() => setTab(t.id)}
                className="font-bold"
              >
                {t.label}
                {t.count !== undefined && ` ${t.count}`}
              </Button>
            ))}
          </div>

          {tab === 'following' ? (
            followingFailed ? (
              <p className="text-muted-foreground">{UNAVAILABLE}</p>
            ) : following === null ? (
              <p className="text-muted-foreground">読み込み中...</p>
            ) : following.length === 0 ? (
              <p className="text-muted-foreground">
                募集の詳細にある「募集者」から公開プロフィールを開くと、フォローできます。
              </p>
            ) : (
              <>
                {removeError && (
                  <p role="alert" className="text-destructive">
                    解除できませんでした。時間をおいてもう一度お試しください。
                  </p>
                )}
                <ul className="space-y-2">
                  {following.map((item) => (
                    <UserRow
                      key={item.id}
                      item={item}
                      action={
                        <Button type="button" variant="outline" size="sm" onClick={() => remove(item)}>
                          解除
                        </Button>
                      }
                    />
                  ))}
                </ul>
              </>
            )
          ) : followersFailed ? (
            <p className="text-muted-foreground">{UNAVAILABLE}</p>
          ) : followers === null ? (
            <p className="text-muted-foreground">読み込み中...</p>
          ) : followers.total === 0 ? (
            <p className="text-muted-foreground">まだフォロワーはいません。</p>
          ) : (
            <>
              <ul className="space-y-2">
                {followers.named.map((item) => (
                  <UserRow key={item.id} item={item} />
                ))}
              </ul>
              {hidden > 0 && (
                <p className="text-muted-foreground">
                  {followers.named.length > 0 ? 'ほか' : ''}
                  {hidden}人（プロフィール未設定）
                </p>
              )}
              <p className="text-[11px] text-muted-foreground">この一覧はあなたにだけ表示されます。</p>
            </>
          )}
        </DialogContent>
      </Dialog>
    </>
  )
}
