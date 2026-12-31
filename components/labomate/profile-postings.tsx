'use client'

// プロフィールに載せる募集の一覧。公開ページとマイページで同じものを使う
import { useEffect, useState } from 'react'
import Link from 'next/link'
import { Badge } from '@/components/ui/badge'
import { parseSlotTime } from '@/components/labomate/participant-calendar'
import { experimentImageUrl } from '@/lib/experiment-images'
import { resolveImagePaths } from '@/lib/experiments'
import { supabase } from '@/lib/supabase'

interface Posting {
  id: string
  title: string
  labName: string
  cover: string | null
  ended: boolean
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

export function ProfilePostings({ userId }: { userId: string }) {
  const [postings, setPostings] = useState<Posting[] | null>(null)
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    let cancelled = false
    setPostings(null)
    setFailed(false)
    const load = async () => {
      const { data, error } = await supabase
        .from('experiments')
        .select('id, title, lab_name, image_paths, slots, survey_url, is_long_term, created_at')
        .eq('created_by', userId)
        .is('withdrawn_at', null)
        .or('is_private.is.null,is_private.eq.false') // 限定公開は載せない
        .order('created_at', { ascending: false })
      if (cancelled) return
      if (error) {
        console.warn('Failed to load profile postings:', error)
        setFailed(true)
        return
      }
      const next = (data || []).map((row: any) => ({
        id: String(row.id),
        title: row.title || '無題の実験',
        labName: row.lab_name || '',
        cover: resolveImagePaths(row.image_paths)[0] ?? null,
        ended: isEnded(row),
      }))
      next.sort((a, b) => Number(a.ended) - Number(b.ended))
      setPostings(next)
    }
    void load()
    return () => {
      cancelled = true
    }
  }, [userId])

  return (
    <section className="space-y-3">
      <h2 className="text-sm font-bold">募集一覧{postings ? `（${postings.length}件）` : ''}</h2>
      {failed ? (
        <p className="text-xs text-muted-foreground">募集を読み込めませんでした。</p>
      ) : !postings ? (
        <p className="text-xs text-muted-foreground">読み込み中...</p>
      ) : postings.length === 0 ? (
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
                {posting.ended && <Badge variant="outline">終了</Badge>}
              </Link>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}
