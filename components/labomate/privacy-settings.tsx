'use client'

// 公開プロフィールのプライバシー設定。変えるとすぐに保存する
import { useEffect, useState } from 'react'
import { ensurePublicProfile, setProfilePrivate } from '@/lib/public-profile'

export function PrivacySettingsCard({ userId }: { userId: string }) {
  const [isPrivate, setIsPrivate] = useState<boolean | null>(null)
  const [failed, setFailed] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(false)

  useEffect(() => {
    let cancelled = false
    ensurePublicProfile(userId)
      .then((p) => {
        if (!cancelled) setIsPrivate(p.isPrivate)
      })
      .catch((e) => {
        console.warn('Failed to load privacy settings:', e)
        if (!cancelled) setFailed(true)
      })
    return () => {
      cancelled = true
    }
  }, [userId])

  const change = async (next: boolean) => {
    setIsPrivate(next)
    setBusy(true)
    setError(false)
    try {
      await setProfilePrivate(userId, next)
    } catch (e) {
      console.warn('Failed to save privacy settings:', e)
      setIsPrivate(!next)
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
      ) : isPrivate === null ? (
        <p className="text-muted-foreground">読み込み中...</p>
      ) : (
        <label className="flex items-start gap-2">
          <input
            type="checkbox"
            className="mt-0.5 size-4 accent-primary"
            checked={isPrivate}
            disabled={busy}
            onChange={(e) => void change(e.target.checked)}
          />
          <span className="space-y-0.5">
            <span className="block font-bold text-foreground">非公開にする</span>
            <span className="block text-muted-foreground">
              公開プロフィールの表示名とアイコン以外を隠します。募集そのものと、募集の認証バッジは表示されます。
            </span>
          </span>
        </label>
      )}

      {error && (
        <p role="alert" className="text-destructive">
          保存できませんでした。通信環境を確認してください。
        </p>
      )}
    </div>
  )
}
