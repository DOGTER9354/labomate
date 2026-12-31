'use client'

import { BackLink } from '@/components/labomate/back-link'
import { useEffect, useState } from 'react'
import Link from 'next/link'
import { useParams } from 'next/navigation'
import { Badge } from '@/components/ui/badge'
import { UnverifiedOwnerBadge } from '@/components/labomate/experiment-badges'
import { PublicProfileCard } from '@/components/labomate/public-profile-view'
import { FollowButton } from '@/components/labomate/follow-button'
import { fetchMyFollowerCount } from '@/lib/follows'
import { parseSlotTime } from '@/components/labomate/participant-calendar'
import { useAuth } from '@/lib/auth-context'
import { experimentImageUrl } from '@/lib/experiment-images'
import { resolveImagePaths } from '@/lib/experiments'
import { fetchVisibleProfile, type PublicProfile } from '@/lib/public-profile'
import { supabase } from '@/lib/supabase'

interface Posting {
  id: string
  title: string
  labName: string
  cover: string | null
  ended: boolean
  unverified: boolean
}

/** 対面の募集で、すべての枠の日時が過ぎていれば終了。オンライン・継続実験には終了日がない */
function isEnded(row: any): boolean {
  if (row.is_long_term || row.survey_url) return false
  let slots = row.slots
  if (typeof slots === 'string') {
    try {
      slots = JSON.parse(slots)
    } catch {
      return false
    }
  }
  if (!Array.isArray(slots) || slots.length === 0) return false
  return slots.every((slot: any) => {
    const parsed = parseSlotTime(slot?.time ?? null, row.created_at)
    if (!parsed) return false
    const end = parsed.end ?? new Date(parsed.start.getTime() + 24 * 60 * 60 * 1000)
    return end.getTime() < Date.now()
  })
}

export default function PublicProfilePage() {
  const { id } = useParams<{ id: string }>()
  const { user, loading: authLoading } = useAuth()
  const [profile, setProfile] = useState<PublicProfile | null>(null)
  const [postings, setPostings] = useState<Posting[]>([])
  const [loading, setLoading] = useState(true)
  const [failed, setFailed] = useState(false)
  const [followers, setFollowers] = useState<{ userId: string; count: number } | null>(null)
  const isOwnPage = Boolean(user && user.id === id)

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
    // 非公開の自分のページを確認できるように、ログイン状態が分かってから読む
    if (authLoading) return
    let cancelled = false
    const load = async () => {
      setLoading(true)
      setFailed(false)
      try {
        // ログインしていない人は読めないので、問い合わせない
        const nextProfile = user && /^[0-9a-f-]{36}$/i.test(id) ? await fetchVisibleProfile(id) : null
        let nextPostings: Posting[] = []
        if (nextProfile?.showPostings) {
          const { data, error } = await supabase
            .from('experiments')
            .select('id, title, lab_name, image_paths, slots, survey_url, is_long_term, created_at, owner_verified')
            .eq('created_by', id)
            .is('withdrawn_at', null)
            .or('is_private.is.null,is_private.eq.false') // 限定公開は載せない
            .order('created_at', { ascending: false })
          if (error) throw error
          nextPostings = (data || []).map((row: any) => ({
            id: String(row.id),
            title: row.title || '無題の実験',
            labName: row.lab_name || '',
            cover: resolveImagePaths(row.image_paths)[0] ?? null,
            ended: isEnded(row),
            unverified: row.owner_verified === false,
          }))
          nextPostings.sort((a, b) => Number(a.ended) - Number(b.ended))
        }
        if (cancelled) return
        setProfile(nextProfile)
        setPostings(nextPostings)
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
        ) : !user ? (
          <p className="text-xs text-muted-foreground">
            プロフィールを見るには
            <Link href="/login" className="mx-1 font-bold text-primary underline">
              ログイン
            </Link>
            してください。
          </p>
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
            <PublicProfileCard profile={profile} />
            {profile.isPublic && !isOwnPage && <FollowButton key={id} targetId={id} />}
            {isOwnPage && followers?.userId === id && (
              <p className="text-xs text-muted-foreground">
                フォロワー {followers.count}人（この人数はあなたにだけ表示されます）
              </p>
            )}

            {profile.showPostings && (
            <section className="space-y-3">
              <h2 className="text-sm font-bold">募集一覧（{postings.length}件）</h2>
              {postings.length === 0 ? (
                <p className="text-xs text-muted-foreground">公開中の募集はありません。</p>
              ) : (
                <ul className="space-y-2">
                  {postings.map((posting) => (
                    <li key={posting.id}>
                      <Link
                        href={`/?exp=${encodeURIComponent(posting.id)}`}
                        className="flex items-center gap-3 rounded-xl border bg-card p-3 hover:border-primary/40"
                      >
                        {posting.cover && (
                          <img
                            src={experimentImageUrl(posting.cover)}
                            alt=""
                            className="size-14 shrink-0 rounded-lg object-cover"
                          />
                        )}
                        <div className="min-w-0 flex-1">
                          <p className="text-sm font-bold line-clamp-2">{posting.title}</p>
                          <p className="text-[11px] text-muted-foreground truncate">{posting.labName}</p>
                        </div>
                        {posting.unverified && <UnverifiedOwnerBadge />}
                        {posting.ended && <Badge variant="outline">終了</Badge>}
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
            </section>
            )}
          </>
        )}
      </main>
    </div>
  )
}
