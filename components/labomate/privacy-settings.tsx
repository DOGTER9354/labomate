'use client'

// 公開プロフィールの公開範囲。選んだら確認してから保存する
import { useEffect, useState } from 'react'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import {
  ensurePublicProfile,
  setProfileVisibility,
  visibilityOf,
  type ProfileVisibility,
} from '@/lib/public-profile'

const OPTIONS: { value: ProfileVisibility | 'friends'; label: string; description: string }[] = [
  { value: 'public', label: '誰でも', description: 'ログインしていない人にも表示されます。' },
  { value: 'members', label: 'ログインした人', description: 'ログインしていない人には、表示名とアイコンだけが表示されます。' },
  { value: 'friends', label: 'フレンド（準備中）', description: 'フレンド機能ができたら選べるようになります。' },
  { value: 'private', label: '非公開', description: 'だれに対しても、表示名とアイコンだけが表示されます。' },
]

/** 変更後に何が起きるか（確認の画面で出す） */
const EFFECTS: Record<ProfileVisibility, string> = {
  public:
    'ログインしていない人も、自己紹介や募集の一覧などを見られるようになります。SNS に貼ったリンクのプレビューには、表示名・アイコン・自己紹介が出ます。',
  members:
    '自己紹介や募集の一覧などは、ログインした人だけが見られるようになります。ログインしていない人には、表示名とアイコンだけが表示されます。',
  private:
    'あなた以外には、表示名とアイコンだけが表示されます。SNS にすでに貼ったリンクのプレビューは、しばらく残ることがあります。',
}

const labelOf = (value: ProfileVisibility) => OPTIONS.find((o) => o.value === value)?.label ?? ''

export function PrivacySettingsCard({ userId }: { userId: string }) {
  const [visibility, setVisibility] = useState<ProfileVisibility | null>(null)
  const [failed, setFailed] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(false)
  // 確認中の変更先。閉じる動きの間も文言が消えないように、開閉は別に持つ
  const [pending, setPending] = useState<ProfileVisibility>('private')
  const [confirmOpen, setConfirmOpen] = useState(false)

  useEffect(() => {
    let cancelled = false
    ensurePublicProfile(userId)
      .then((p) => {
        if (!cancelled) setVisibility(visibilityOf(p))
      })
      .catch((e) => {
        console.warn('Failed to load privacy settings:', e)
        if (!cancelled) setFailed(true)
      })
    return () => {
      cancelled = true
    }
  }, [userId])

  const change = async (next: ProfileVisibility) => {
    const previous = visibility
    setVisibility(next)
    setBusy(true)
    setError(false)
    try {
      await setProfileVisibility(userId, next)
    } catch (e) {
      console.warn('Failed to save privacy settings:', e)
      setVisibility(previous)
      setError(true)
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="rounded-2xl border bg-card p-5 space-y-4 text-xs">
      <h3 className="text-sm font-bold text-foreground border-b pb-3">プライバシー設定</h3>

      {failed ? (
        <p className="text-muted-foreground">プライバシー設定は現在利用できません。</p>
      ) : visibility === null ? (
        <p className="text-muted-foreground">読み込み中...</p>
      ) : (
        <fieldset className="space-y-3">
          <legend className="mb-3 font-bold text-foreground">公開プロフィールの公開範囲</legend>
          {OPTIONS.map(({ value, label, description }) => (
            <label
              key={value}
              className={`flex items-start gap-2 ${value === 'friends' ? 'opacity-50' : ''}`}
            >
              <input
                type="radio"
                name="visibility"
                className="mt-0.5 size-4 accent-primary"
                checked={visibility === value}
                disabled={busy || value === 'friends'}
                onChange={() => {
                  if (value === 'friends') return
                  setPending(value)
                  setConfirmOpen(true)
                }}
              />
              <span className="space-y-0.5">
                <span className="block font-bold text-foreground">{label}</span>
                <span className="block text-muted-foreground">{description}</span>
              </span>
            </label>
          ))}
          <p className="text-muted-foreground">
            募集そのものと、募集の認証バッジは、公開範囲に関係なく表示されます。
          </p>
        </fieldset>
      )}

      {error && (
        <p role="alert" className="text-destructive">
          保存できませんでした。通信環境を確認してください。
        </p>
      )}

      <Dialog open={confirmOpen} onOpenChange={setConfirmOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>
              {visibility && `「${labelOf(visibility)}」から「${labelOf(pending)}」に変えますか？`}
            </DialogTitle>
            <DialogDescription className="text-xs leading-relaxed">{EFFECTS[pending]}</DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setConfirmOpen(false)}>
              キャンセル
            </Button>
            <Button
              type="button"
              onClick={() => {
                setConfirmOpen(false)
                void change(pending)
              }}
            >
              変更する
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}
