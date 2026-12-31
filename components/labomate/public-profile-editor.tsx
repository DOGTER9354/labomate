'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { ExternalLink, X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { PublicProfileCard, ProfileAvatar } from '@/components/labomate/public-profile-view'
import { removeUnusedImages, uploadExperimentImage } from '@/lib/experiment-images'
import {
  AVATAR_MAX_EDGE,
  EMPTY_PUBLIC_PROFILE,
  MAX_BIO,
  MAX_DISPLAY_NAME,
  MAX_INTERESTS,
  MAX_INTEREST_LENGTH,
  MAX_LAB_NAME,
  fetchPublicProfile,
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
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null)

  useEffect(() => {
    let cancelled = false
    setState('loading')
    fetchPublicProfile(userId)
      .then((row) => {
        if (cancelled) return
        const next = row ?? EMPTY_PUBLIC_PROFILE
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

  const handleAvatar = async (file: File | undefined) => {
    if (!file) return
    setBusy(true)
    setMessage(null)
    try {
      const path = await uploadExperimentImage(userId, file, {
        maxEdge: AVATAR_MAX_EDGE,
        prefix: 'avatar-',
      })
      // 保存前に選び直したときの画像は残さない
      if (form.avatarPath && form.avatarPath !== saved.avatarPath) {
        void removeUnusedImages(userId, [form.avatarPath])
      }
      update({ avatarPath: path })
    } catch (e: any) {
      setMessage({ ok: false, text: e.message || '画像をアップロードできませんでした。' })
    } finally {
      setBusy(false)
    }
  }

  const handleSave = async () => {
    if (!form.displayName.trim()) {
      setMessage({ ok: false, text: '表示名を入力してください。' })
      return
    }
    setBusy(true)
    setMessage(null)
    try {
      await savePublicProfile(userId, form)
      if (saved.avatarPath && saved.avatarPath !== form.avatarPath) {
        void removeUnusedImages(userId, [saved.avatarPath])
      }
      setSaved(form)
      onSaved?.(form)
      setMessage({
        ok: true,
        text: form.isPublic ? '保存して公開しました。' : '保存しました（非公開）。',
      })
    } catch (e) {
      console.warn('Failed to save public profile:', e)
      setMessage({ ok: false, text: '保存できませんでした。通信環境を確認してください。' })
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="rounded-2xl border bg-card p-5 space-y-4 text-xs">
      <div className="space-y-0.5">
        <h3 className="text-sm font-bold text-foreground">公開プロフィール</h3>
        <p className="text-muted-foreground">
          本名・メールアドレス・身体情報は公開されません。公開をオンにするまで、他の人には見えません。見られるのはログインした人だけです。
        </p>
      </div>

      {state === 'loading' && <p className="text-muted-foreground">読み込み中...</p>}
      {state === 'unavailable' && (
        <p className="text-muted-foreground">公開プロフィールは現在利用できません。</p>
      )}

      {state === 'ready' && (
        <>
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
                  void handleAvatar(e.target.files?.[0])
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

          <label className="flex items-center gap-2 font-bold text-foreground">
            <input
              type="checkbox"
              className="size-4 accent-primary"
              checked={form.isPublic}
              onChange={(e) => update({ isPublic: e.target.checked })}
            />
            プロフィールを公開する（ログインした人が見られます）
          </label>

          <fieldset className="space-y-1.5">
            <legend className="font-medium text-muted-foreground">
              公開する項目（表示名とアイコンは常に公開されます）
            </legend>
            {(
              [
                ['showBio', '自己紹介'],
                ['showLab', '研究室・所属'],
                ['showInterests', '興味分野'],
                ['showPostings', 'プロフィールに募集の一覧を載せる（限定公開は載りません）'],
              ] as const
            ).map(([key, label]) => (
              <label key={key} className="flex items-center gap-2 text-foreground">
                <input
                  type="checkbox"
                  className="size-4 accent-primary"
                  checked={form[key]}
                  onChange={(e) => update({ [key]: e.target.checked })}
                />
                {label}
              </label>
            ))}
          </fieldset>

          <div className="space-y-1.5">
            <p className="font-medium text-muted-foreground">他の人からの見え方</p>
            <PublicProfileCard
              profile={{
                ...form,
                bio: form.showBio ? form.bio : '',
                labName: form.showLab ? form.labName : '',
                interests: form.showInterests ? form.interests : [],
              }}
            />
          </div>

          {message && (
            <p
              role="status"
              className={message.ok ? 'text-emerald-600 dark:text-emerald-400' : 'text-destructive'}
            >
              {message.text}
            </p>
          )}

          <div className="flex flex-wrap items-center gap-3">
            <Button type="button" onClick={handleSave} disabled={busy}>
              {busy ? '処理中...' : '公開プロフィールを保存'}
            </Button>
            {saved.displayName && (
              <Link href={`/u/${userId}`} className="flex items-center gap-1 font-bold text-primary">
                自分の公開ページを見る
                <ExternalLink className="size-3" />
              </Link>
            )}
          </div>
        </>
      )}
    </div>
  )
}
