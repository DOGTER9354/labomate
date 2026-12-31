'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { Edit3, ExternalLink, X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { PublicProfileCard, ProfileAvatar } from '@/components/labomate/public-profile-view'
import { ProfilePostings } from '@/components/labomate/profile-postings'
import { PrivateNotice } from '@/components/labomate/private-notice'
import { FollowStats } from '@/components/labomate/follow-lists'
import { experimentImageUrl, removeUnusedImages, uploadExperimentImage } from '@/lib/experiment-images'
import {
  AVATAR_MAX_EDGE,
  EMPTY_PUBLIC_PROFILE,
  HEADER_MAX_EDGE,
  MAX_BIO,
  MAX_DISPLAY_NAME,
  MAX_INTERESTS,
  MAX_INTEREST_LENGTH,
  MAX_LAB_NAME,
  ensurePublicProfile,
  fetchVisibleProfile,
  savePublicProfile,
  type PublicProfile,
} from '@/lib/public-profile'

export function PublicProfileEditor({
  userId,
  onSaved,
}: {
  userId: string
  onSaved?: (profile: PublicProfile) => void
}) {
  const [saved, setSaved] = useState<PublicProfile>(EMPTY_PUBLIC_PROFILE)
  const [form, setForm] = useState<PublicProfile>(EMPTY_PUBLIC_PROFILE)
  const [state, setState] = useState<'loading' | 'ready' | 'unavailable'>('loading')
  const [interestInput, setInterestInput] = useState('')
  const [busy, setBusy] = useState(false)
  const [editing, setEditing] = useState(false)
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null)

  useEffect(() => {
    let cancelled = false
    setState('loading')
    ensurePublicProfile(userId)
      .then(async (own) => {
        // プレビューに出す認証先は、表示用の関数から読む
        const visible = await fetchVisibleProfile(userId).catch(() => null)
        return { ...own, institution: visible?.institution ?? null }
      })
      .then((row) => {
        if (cancelled) return
        const next = row
        setSaved(next)
        setForm(next)
        setState('ready')
        onSaved?.(next)
      })
      .catch((e) => {
        // 読み込めないまま保存すると既存の内容を空で上書きするので、編集させない
        console.warn('Failed to load public profile:', e)
        if (!cancelled) setState('unavailable')
      })
    return () => {
      cancelled = true
    }
    // onSaved は毎回作り直されるので依存に含めない
  }, [userId])

  const update = (patch: Partial<PublicProfile>) => {
    setForm((prev) => ({ ...prev, ...patch }))
    setMessage(null)
  }

  const addInterest = () => {
    const value = interestInput.trim()
    if (!value || form.interests.length >= MAX_INTERESTS) return
    if (!form.interests.includes(value)) update({ interests: [...form.interests, value] })
    setInterestInput('')
  }

  const handleImage = async (key: 'avatarPath' | 'headerPath', file: File | undefined) => {
    if (!file) return
    setBusy(true)
    setMessage(null)
    try {
      const path = await uploadExperimentImage(
        userId,
        file,
        key === 'avatarPath'
          ? { maxEdge: AVATAR_MAX_EDGE, prefix: 'avatar-' }
          : { maxEdge: HEADER_MAX_EDGE, prefix: 'header-' }
      )
      // 保存前に選び直したときの画像は残さない
      const previous = form[key]
      if (previous && previous !== saved[key]) void removeUnusedImages(userId, [previous])
      update({ [key]: path })
    } catch (e: any) {
      setMessage({ ok: false, text: e.message || '画像をアップロードできませんでした。' })
    } finally {
      setBusy(false)
    }
  }

  /** from にあって to で使わなくなった画像を消す */
  const removeReplacedImages = (from: PublicProfile, to: PublicProfile) => {
    const paths = (['avatarPath', 'headerPath'] as const).flatMap((key) => {
      const path = from[key]
      return path && path !== to[key] ? [path] : []
    })
    if (paths.length > 0) void removeUnusedImages(userId, paths)
  }

  const startEdit = () => {
    setForm(saved)
    setInterestInput('')
    setMessage(null)
    setEditing(true)
  }

  const cancelEdit = () => {
    // 保存しなかった画像は残さない
    removeReplacedImages(form, saved)
    setForm(saved)
    setInterestInput('')
    setMessage(null)
    setEditing(false)
  }

  const handleSave = async () => {
    if (!form.displayName.trim()) {
      setMessage({ ok: false, text: '表示名を入力してください。' })
      return
    }
    // 「追加」を押さずに保存しても、入力した興味分野は残す
    const typed = interestInput.trim()
    const draft =
      typed && !form.interests.includes(typed) && form.interests.length < MAX_INTERESTS
        ? { ...form, interests: [...form.interests, typed] }
        : form
    setBusy(true)
    setMessage(null)
    try {
      await savePublicProfile(userId, draft)
      removeReplacedImages(saved, draft)
      const next = { ...draft, isPublic: true }
      setSaved(next)
      setForm(next)
      onSaved?.(next)
      setInterestInput('')
      setEditing(false)
      setMessage({ ok: true, text: '保存しました。' })
    } catch (e) {
      console.warn('Failed to save public profile:', e)
      setMessage({ ok: false, text: '保存できませんでした。通信環境を確認してください。' })
    } finally {
      setBusy(false)
    }
  }

  if (state !== 'ready') {
    return (
      <p className="text-xs text-muted-foreground">
        {state === 'loading' ? '読み込み中...' : '公開プロフィールは現在利用できません。'}
      </p>
    )
  }

  const messageLine = message && (
    <p
      role="status"
      className={`text-xs ${message.ok ? 'text-emerald-600 dark:text-emerald-400' : 'text-destructive'}`}
    >
      {message.text}
    </p>
  )

  if (!editing) {
    // 本人には、非公開でも全部の内容を見せる
    return (
      <div className="space-y-4">
        {saved.isPrivate && <PrivateNotice />}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-xs text-muted-foreground">
            {saved.isPrivate ? 'あなたの公開プロフィール' : 'ログインした人には、次のように表示されます。'}
          </p>
          <div className="flex items-center gap-3">
            <Link href={`/u/${userId}`} className="flex items-center gap-1 text-xs font-bold text-primary">
              自分の公開ページを見る
              <ExternalLink className="size-3" />
            </Link>
            <Button type="button" size="sm" variant="outline" onClick={startEdit} className="gap-1.5">
              <Edit3 className="size-3.5" />
              編集する
            </Button>
          </div>
        </div>
        {messageLine}
        <PublicProfileCard
          profile={{ ...saved, showBadge: true }}
          underName={<FollowStats userId={userId} />}
        />
        {!saved.isPrivate && (
          <p className="text-xs text-muted-foreground">
            非公開にする場合は、「設定」タブの「プライバシー設定」で変えられます。
          </p>
        )}
        <ProfilePostings userId={userId} />
      </div>
    )
  }

  return (
    <div className="rounded-2xl border bg-card p-5 space-y-4 text-xs">
      <div className="space-y-0.5">
        <h3 className="text-sm font-bold text-foreground">公開プロフィールを編集</h3>
        <p className="text-muted-foreground">
          本名・メールアドレス・身体情報は公開されません。
        </p>
      </div>

      <div className="space-y-2">
        <span className="font-medium text-muted-foreground">ヘッダー画像（任意）</span>
        {form.headerPath && (
          <img
            src={experimentImageUrl(form.headerPath)}
            alt=""
            className="aspect-[3/1] w-full rounded-lg object-cover"
          />
        )}
        <div className="flex items-center gap-3">
          <label className="cursor-pointer rounded-lg border px-3 py-1.5 font-bold hover:bg-muted">
            画像を選ぶ
            <input
              type="file"
              accept="image/*"
              className="sr-only"
              disabled={busy}
              onChange={(e) => {
                void handleImage('headerPath', e.target.files?.[0])
                e.target.value = ''
              }}
            />
          </label>
          {form.headerPath && (
            <button
              type="button"
              className="text-muted-foreground hover:text-foreground"
              onClick={() => update({ headerPath: null })}
            >
              画像を外す
            </button>
          )}
        </div>
      </div>

      <div className="flex items-center gap-3">
        <ProfileAvatar path={form.avatarPath} />
        <label className="cursor-pointer rounded-lg border px-3 py-1.5 font-bold hover:bg-muted">
          画像を選ぶ
          <input
            type="file"
            accept="image/*"
            className="sr-only"
            disabled={busy}
            onChange={(e) => {
              void handleImage('avatarPath', e.target.files?.[0])
              e.target.value = ''
            }}
          />
        </label>
        {form.avatarPath && (
          <button
            type="button"
            className="text-muted-foreground hover:text-foreground"
            onClick={() => update({ avatarPath: null })}
          >
            画像を外す
          </button>
        )}
      </div>

      <label className="block space-y-1">
        <span className="font-medium text-muted-foreground">表示名（必須）</span>
        <Input
          value={form.displayName}
          maxLength={MAX_DISPLAY_NAME}
          placeholder="他の人に見せる名前"
          onChange={(e) => update({ displayName: e.target.value })}
        />
      </label>

      <label className="block space-y-1">
        <span className="font-medium text-muted-foreground">研究室・所属（任意）</span>
        <Input
          value={form.labName}
          maxLength={MAX_LAB_NAME}
          placeholder="例: ○○研究会"
          onChange={(e) => update({ labName: e.target.value })}
        />
      </label>

      <label className="block space-y-1">
        <span className="font-medium text-muted-foreground">
          自己紹介（{form.bio.length}/{MAX_BIO}）
        </span>
        <textarea
          value={form.bio}
          maxLength={MAX_BIO}
          rows={4}
          className="w-full rounded-lg border border-input bg-transparent px-2.5 py-2 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50"
          onChange={(e) => update({ bio: e.target.value })}
        />
      </label>

      <div className="space-y-1.5">
        <span className="font-medium text-muted-foreground">
          興味分野（{form.interests.length}/{MAX_INTERESTS}）
        </span>
        {form.interests.length > 0 && (
          <div className="flex flex-wrap gap-1.5">
            {form.interests.map((interest) => (
              <button
                key={interest}
                type="button"
                aria-label={`${interest} を削除`}
                className="flex items-center gap-1 rounded-full border px-2.5 py-1 hover:bg-muted"
                onClick={() => update({ interests: form.interests.filter((i) => i !== interest) })}
              >
                {interest}
                <X className="size-3" />
              </button>
            ))}
          </div>
        )}
        {form.interests.length < MAX_INTERESTS && (
          <div className="flex gap-2">
            <Input
              value={interestInput}
              maxLength={MAX_INTEREST_LENGTH}
              placeholder="例: 認知科学"
              onChange={(e) => setInterestInput(e.target.value)}
              onKeyDown={(e) => {
                // 日本語入力の変換確定の Enter は無視する
                if (e.key === 'Enter' && !e.nativeEvent.isComposing) {
                  e.preventDefault()
                  addInterest()
                }
              }}
            />
            <Button type="button" variant="outline" onClick={addInterest}>
              追加
            </Button>
          </div>
        )}
      </div>

      {messageLine}

      <div className="flex gap-2">
        <Button type="button" variant="outline" onClick={cancelEdit} disabled={busy}>
          キャンセル
        </Button>
        <Button type="button" onClick={handleSave} disabled={busy}>
          {busy ? '処理中...' : '保存する'}
        </Button>
      </div>
    </div>
  )
}
