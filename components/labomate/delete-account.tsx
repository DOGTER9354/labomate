'use client'

import { useState } from 'react'
import { Loader2, UserX } from 'lucide-react'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { supabase } from '@/lib/supabase'
import { DELETE_ACCOUNT_CONFIRM } from '@/lib/account'

export function DeleteAccount() {
  const [open, setOpen] = useState(false)
  // 1回目で内容の確認と入力、2回目で最後の確認をする
  const [finalStep, setFinalStep] = useState(false)
  const [confirm, setConfirm] = useState('')
  const [sending, setSending] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const handleDelete = async () => {
    setSending(true)
    setError(null)
    try {
      const { data } = await supabase.auth.getSession()
      const res = await fetch('/api/account/delete', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${data.session?.access_token ?? ''}`,
        },
        body: JSON.stringify({ confirm }),
      })
      const result = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(result.error || '退会の処理に失敗しました。')

      // この端末に残った情報を消して、トップに戻る
      await supabase.auth.signOut({ scope: 'local' })
      try {
        Object.keys(localStorage)
          .filter((key) => /profile|draft|academic_verified/i.test(key))
          .forEach((key) => localStorage.removeItem(key))
      } catch {}
      window.location.assign('/')
    } catch (err: any) {
      setError(err.message || '退会の処理に失敗しました。')
      setSending(false)
    }
  }

  return (
    // ログアウトの行と同じ形にして、上に線を引く
    <div className="flex items-center justify-between gap-3 border-t pt-4">
      <div className="space-y-0.5">
        <p className="font-bold text-destructive flex items-center gap-1.5">
          <UserX className="size-3.5" />
          <span>退会</span>
        </p>
        <p className="text-[11px] text-muted-foreground">アカウントを削除します。元に戻せません</p>
      </div>
      <Button
        size="sm"
        variant="outline"
        onClick={() => {
          setConfirm('')
          setError(null)
          setFinalStep(false)
          setOpen(true)
        }}
        className="h-8 shrink-0 text-xs font-semibold text-destructive hover:text-destructive"
      >
        退会する
      </Button>

      <Dialog open={open} onOpenChange={(next) => !sending && setOpen(next)}>
        <DialogContent className="max-w-sm">
          {finalStep ? (
            <>
              <DialogHeader>
                <DialogTitle>最後の確認です</DialogTitle>
                <DialogDescription>
                  アカウントを削除すると、元に戻せません。本当に退会しますか？
                </DialogDescription>
              </DialogHeader>
              {error && <p className="text-xs text-destructive">{error}</p>}
              <DialogFooter>
                <Button variant="outline" size="sm" disabled={sending} onClick={() => setOpen(false)}>
                  やめる
                </Button>
                <Button
                  variant="destructive"
                  size="sm"
                  disabled={sending}
                  onClick={handleDelete}
                  className="gap-1"
                >
                  {sending && <Loader2 className="size-3.5 animate-spin" />}
                  退会する
                </Button>
              </DialogFooter>
            </>
          ) : (
            <>
              <DialogHeader>
                <DialogTitle>本当に退会しますか？</DialogTitle>
                <DialogDescription>この操作は元に戻せません。</DialogDescription>
              </DialogHeader>
              <ul className="list-disc space-y-1 pl-4 text-xs text-muted-foreground">
                <li>プロフィール、フォロー、下書き、画像、お問い合わせ、ログイン情報を削除します。</li>
                <li>これから参加する予約はキャンセルします。募集者には自動で通知されません。</li>
                <li>過去の参加記録は、名前とメールアドレスを消して残します。</li>
                <li>あなたの募集は非表示にします（本文は残ります）。参加予定の人がいる募集があると退会できません。</li>
                <li>運営への通知に送ったお問い合わせや通報の内容は、通知の履歴に残ります。</li>
              </ul>
              <label className="space-y-1.5 text-xs font-bold">
                <span>確認のため「{DELETE_ACCOUNT_CONFIRM}」と入力してください</span>
                <Input value={confirm} onChange={(e) => setConfirm(e.target.value)} />
              </label>
              <DialogFooter>
                <Button variant="outline" size="sm" onClick={() => setOpen(false)}>
                  キャンセル
                </Button>
                <Button
                  variant="destructive"
                  size="sm"
                  disabled={confirm !== DELETE_ACCOUNT_CONFIRM}
                  onClick={() => setFinalStep(true)}
                >
                  次へ
                </Button>
              </DialogFooter>
            </>
          )}
        </DialogContent>
      </Dialog>
    </div>
  )
}
