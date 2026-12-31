'use client'

import { useEffect, useState } from 'react'
import { UserCheck, UserPlus } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { AuthGuardDialog } from '@/components/labomate/auth-guard-dialog'
import { useAuth } from '@/lib/auth-context'
import { follow, isFollowing, unfollow } from '@/lib/follows'

export function FollowButton({ targetId }: { targetId: string }) {
  const { user, loading: authLoading } = useAuth()
  // null = まだ分からない、または利用できない（ボタンを出さない）
  const [following, setFollowing] = useState<boolean | null>(null)
  const [busy, setBusy] = useState(false)
  const [failed, setFailed] = useState(false)
  const [authGuardOpen, setAuthGuardOpen] = useState(false)
  useEffect(() => {
    if (authLoading) return
    if (!user) {
      setFollowing(false)
      return
    }
    let cancelled = false
    setFollowing(null)
    isFollowing(user.id, targetId)
      .then((result) => {
        if (!cancelled) setFollowing(result)
      })
      .catch((e) => console.warn('Failed to load follow state:', e))
    return () => {
      cancelled = true
    }
  }, [user?.id, authLoading, targetId])

  if (following === null || user?.id === targetId) return null

  const toggle = async () => {
    if (!user) {
      setAuthGuardOpen(true)
      return
    }
    setBusy(true)
    setFailed(false)
    try {
      if (following) await unfollow(user.id, targetId)
      else await follow(user.id, targetId)
      setFollowing(!following)
    } catch (e) {
      console.warn('Failed to update follow:', e)
      setFailed(true)
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="space-y-1">
      <Button
        type="button"
        variant={following ? 'outline' : 'default'}
        aria-pressed={following}
        disabled={busy}
        onClick={toggle}
        className="w-full gap-1.5 font-bold"
      >
        {following ? <UserCheck className="size-4" /> : <UserPlus className="size-4" />}
        {following ? 'フォロー中' : 'フォローする'}
      </Button>
      {user && (
        <p className="text-[11px] text-muted-foreground">
          フォローすると、相手のフォロワー一覧にあなたが表示されます。
        </p>
      )}
      {failed && (
        <p role="alert" className="text-xs text-destructive">
          更新できませんでした。時間をおいてもう一度お試しください。
        </p>
      )}
      <AuthGuardDialog
        open={authGuardOpen}
        onOpenChange={setAuthGuardOpen}
        description="フォローするには、ログインまたはアカウント登録が必要です。"
      />
    </div>
  )
}
