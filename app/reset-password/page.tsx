'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { AlertCircle, CheckCircle2, Loader2, Lock } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { PasswordInput } from '@/components/labomate/password-input'
import { useAuth } from '@/lib/auth-context'
import { useLanguage } from '@/lib/language-context'
import { supabase } from '@/lib/supabase'
import { arrivedWithLinkError, isRecoveryPending, setRecoveryPending } from '@/lib/password-recovery'

export default function ResetPasswordPage() {
  const { user, loading } = useAuth()
  const { language } = useLanguage()
  const isJa = language === 'ja'

  // null は確認中。再設定のリンクから来たときだけ入力欄を出す
  // （ログイン中というだけで出すと、期限切れのリンクから別のアカウントを変えてしまう）
  const [fromLink, setFromLink] = useState<boolean | null>(null)
  const [password, setPassword] = useState('')
  const [confirm, setConfirm] = useState('')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [done, setDone] = useState(false)

  useEffect(() => {
    setFromLink(!arrivedWithLinkError && isRecoveryPending())
  }, [])

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setError(null)
    if (password.length < 6) {
      setError(isJa ? 'パスワードは6文字以上にしてください。' : 'Use at least 6 characters.')
      return
    }
    if (password !== confirm) {
      setError(isJa ? '確認用のパスワードが一致しません。' : 'Passwords do not match.')
      return
    }
    setSaving(true)
    const { error: updateError } = await supabase.auth.updateUser({ password })
    setSaving(false)
    if (updateError) {
      console.error('Reset password error:', updateError)
      setError(
        updateError.code === 'same_password'
          ? isJa ? '今までと違うパスワードにしてください。' : 'Choose a different password.'
          : isJa ? 'パスワードを変更できませんでした。もう一度お試しください。' : 'Could not update the password.'
      )
      return
    }
    setRecoveryPending(false)
    setDone(true)
  }

  return (
    <div className="min-h-dvh bg-background text-foreground flex flex-col justify-center px-4 py-12">
      <div className="mx-auto w-full max-w-md rounded-2xl border bg-card p-6 shadow-sm space-y-4 text-xs">
        <h1 className="text-lg font-bold">{isJa ? '新しいパスワードの設定' : 'Set a new password'}</h1>

        {done ? (
          <div className="space-y-4">
            <p className="flex items-start gap-2 font-semibold text-emerald-600 dark:text-emerald-400">
              <CheckCircle2 className="size-4 shrink-0" />
              <span>
                {isJa
                  ? 'パスワードを変更しました。このままログインしています。'
                  : 'Your password has been updated. You are signed in.'}
              </span>
            </p>
            <Link href="/" className="inline-block font-bold text-primary underline">
              {isJa ? 'ホームへ進む' : 'Go to home'}
            </Link>
          </div>
        ) : loading || fromLink === null ? (
          <p className="flex items-center gap-2 text-muted-foreground">
            <Loader2 className="size-4 animate-spin" />
            {isJa ? '確認しています…' : 'Checking…'}
          </p>
        ) : !fromLink || !user ? (
          <div className="space-y-3">
            <p className="flex items-start gap-2 font-semibold text-destructive">
              <AlertCircle className="size-4 shrink-0" />
              <span>
                {isJa
                  ? 'このリンクは使えません。期限が切れているか、すでに使われています。'
                  : 'This link is invalid, expired or already used.'}
              </span>
            </p>
            <Link href="/login?reset=1" className="inline-block font-bold text-primary underline">
              {isJa ? '再設定のメールをもう一度送る' : 'Send a new reset email'}
            </Link>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-3">
            <p className="text-muted-foreground">
              {isJa ? '変更するアカウント：' : 'Account: '}
              <span className="font-bold text-foreground break-all">{user.email}</span>
            </p>
            {[
              { id: 'new-password', label: isJa ? '新しいパスワード（6文字以上）' : 'New password (6+)', value: password, set: setPassword },
              { id: 'confirm-password', label: isJa ? '新しいパスワード（確認用）' : 'Confirm password', value: confirm, set: setConfirm },
            ].map((field) => (
              <div key={field.id} className="space-y-1">
                <label htmlFor={field.id} className="font-semibold text-muted-foreground">
                  {field.label}
                </label>
                <PasswordInput
                  id={field.id}
                  autoComplete="new-password"
                  required
                  minLength={6}
                  value={field.value}
                  onChange={(e) => field.set(e.target.value)}
                  className="h-9 text-xs"
                />
              </div>
            ))}
            {error && (
              <p role="alert" className="flex items-center gap-1.5 font-bold text-destructive">
                <AlertCircle className="size-3.5 shrink-0" />
                {error}
              </p>
            )}
            <Button type="submit" disabled={saving} className="w-full h-9 text-xs font-bold">
              {saving ? <Loader2 className="size-3.5 animate-spin" /> : <Lock className="size-3.5" />}
              <span>{isJa ? 'パスワードを変更する' : 'Update password'}</span>
            </Button>
          </form>
        )}
      </div>
    </div>
  )
}
