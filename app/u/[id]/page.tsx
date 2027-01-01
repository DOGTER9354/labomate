'use client'

import { BackLink } from '@/components/labomate/back-link'
import { useEffect, useState } from 'react'
import Link from 'next/link'
import { useParams } from 'next/navigation'
import { PublicProfileCard } from '@/components/labomate/public-profile-view'
import { FollowButton } from '@/components/labomate/follow-button'
import { ShareProfileButton } from '@/components/labomate/share-profile-button'
import { fetchMyFollowerCount } from '@/lib/follows'
import { ProfilePostings } from '@/components/labomate/profile-postings'
import { PrivateNotice } from '@/components/labomate/private-notice'
import { useAuth } from '@/lib/auth-context'
import { loginHref } from '@/lib/login-return'
import { fetchPublicProfile, fetchVisibleProfile, type PublicProfile } from '@/lib/public-profile'

export default function PublicProfilePage() {
  const { id } = useParams<{ id: string }>()
  const { user, loading: authLoading } = useAuth()
  const [profile, setProfile] = useState<PublicProfile | null>(null)
  const [loading, setLoading] = useState(true)
  const [failed, setFailed] = useState(false)
  const [followers, setFollowers] = useState<{ userId: string; count: number } | null>(null)
  const isOwnPage = Boolean(user && user.id === id)
  const [ownPrivate, setOwnPrivate] = useState(false)

  useEffect(() => {
    setOwnPrivate(false)
    if (!isOwnPage) return
    let cancelled = false
    fetchPublicProfile(id)
      .then((own) => {
        if (!cancelled) setOwnPrivate(Boolean(own?.isPrivate))
      })
      .catch((e) => console.warn('Failed to load own profile:', e))
    return () => {
      cancelled = true
    }
  }, [isOwnPage, id])

  useEffect(() => {
    if (!isOwnPage) return
    let cancelled = false
    fetchMyFollowerCount().then((count) => {
      if (!cancelled && count !== null) setFollowers({ userId: id, count })
    })
    return () => {
      cancelled = true
    }
  }, [isOwnPage, id])

  useEffect(() => {
    // 本人かどうかで見える内容が変わるので、ログイン状態が分かってから読む
    if (authLoading) return
    let cancelled = false
    const load = async () => {
      setLoading(true)
      setFailed(false)
      try {
        const nextProfile = /^[0-9a-f-]{36}$/i.test(id) ? await fetchVisibleProfile(id) : null
        if (cancelled) return
        setProfile(nextProfile)
      } catch (e) {
        console.warn('Failed to load public profile page:', e)
        if (!cancelled) setFailed(true)
      } finally {
        if (!cancelled) setLoading(false)
      }
    }
    void load()
    return () => {
      cancelled = true
    }
  }, [id, user?.id, authLoading])

  return (
    <div className="min-h-dvh bg-background text-foreground pb-24">
      <div className="border-b bg-card/40 backdrop-blur px-4 py-3 sm:px-8 sticky top-0 z-30">
        <div className="mx-auto max-w-3xl">
          <BackLink className="flex w-fit items-center gap-1.5 text-xs text-muted-foreground hover:text-foreground font-medium" />
        </div>
      </div>

      <main className="mx-auto max-w-3xl px-4 py-6 sm:px-8 space-y-6">
        {loading ? (
          <p className="text-xs text-muted-foreground">読み込み中...</p>
        ) : failed ? (
          <p className="text-xs text-muted-foreground">読み込めませんでした。時間をおいて開き直してください。</p>
        ) : !profile ? (
          <p className="text-xs text-muted-foreground">このプロフィールは公開されていません。</p>
        ) : (
          <>
            {!profile.isPublic && (
              <p className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-3 text-xs">
                非公開です。このページはあなたにだけ表示されています。
              </p>
            )}
            {ownPrivate && <PrivateNotice />}
            <PublicProfileCard profile={profile} underName={<ShareProfileButton userId={id} />} />
            {profile.loginRequired && (
              <p className="text-xs text-muted-foreground">
                ログインすると詳しく見られます。
                <Link href={loginHref({ kind: 'u', id })} className="ml-1 font-bold text-primary underline">
                  ログイン
                </Link>
              </p>
            )}
            {profile.isPublic && !isOwnPage && <FollowButton key={id} targetId={id} />}
            {isOwnPage && followers?.userId === id && (
              <p className="text-xs text-muted-foreground">
                フォロワー {followers.count}人（この人数はあなたにだけ表示されます）
              </p>
            )}

            {profile.showPostings && <ProfilePostings userId={id} />}
          </>
        )}
      </main>
    </div>
  )
}
