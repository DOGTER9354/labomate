'use client'

import { useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import Link from 'next/link'
import {
  Compass,
  Mail,
  Lock,
  User,
  Loader2,
  CheckCircle2,
  AlertCircle,
  Building2,
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Badge } from '@/components/ui/badge'
import { useLanguage } from '@/lib/language-context'
import { supabase } from '@/lib/supabase'
import { BackLink } from '@/components/labomate/back-link'
import { PasswordInput } from '@/components/labomate/password-input'
import { returnHref, returnTargetFromSearch, saveReturnTarget, type ReturnTarget } from '@/lib/login-return'

export default function LoginPage() {
  const router = useRouter()
  const { language } = useLanguage()
  const isJa = language === 'ja'

  const [mode, setMode] = useState<'signin' | 'signup' | 'reset'>('signin')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [name, setName] = useState('')
  const [faculty, setFaculty] = useState('')

  const [loading, setLoading] = useState(false)
  const [googleLoading, setGoogleLoading] = useState(false)
  const [message, setMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null)

  // 募集（?exp=）やプロフィール（?u=）から来た場合は、ログイン後や「戻る」で同じ画面を開く
  const [returnTarget, setReturnTarget] = useState<ReturnTarget | null>(null)
  useEffect(() => {
    setReturnTarget(returnTargetFromSearch(window.location.search))
    if (new URLSearchParams(window.location.search).has('reset')) setMode('reset')
  }, [])

  // メール＋パスワードの認証処理
  const handleEmailAuth = async (e: React.FormEvent) => {
    e.preventDefault()
    setMessage(null)
    setLoading(true)

    try {
      if (mode === 'signin') {
        // ログイン
        const { error } = await supabase.auth.signInWithPassword({
          email,
          password,
        })
        if (error) throw error

        setMessage({
          type: 'success',
          text: isJa ? 'ログインしました。ダッシュボードへ移動します...' : 'Signed in! Redirecting...',
        })
        setTimeout(() => {
          saveReturnTarget(null)
          router.push(returnHref(returnTarget))
          router.refresh()
        }, 1000)
      } else {
        // 新規登録
        saveReturnTarget(returnTarget)
        const { data, error } = await supabase.auth.signUp({
          email,
          password,
          options: {
            data: {
              full_name: name,
              faculty: faculty,
            },
          },
        })
        if (error) throw error

        // ローカルプロフィールの初期設定も兼ねる
        try {
          const initialProfile = {
            name: name || '学生ユーザー',
            email: email,
            faculty: faculty || '未設定',
            grade: '学部生',
            dominantHand: '右利き',
            vision: '裸眼',
            laboCoins: 0,
          }
          localStorage.setItem('CoLabo_user_profile', JSON.stringify(initialProfile))
        } catch (e) {
          console.error(e)
        }

        setMessage({
          type: 'success',
          // 登録済みのメールには何も届かない。登録の有無が他の人に分からないように、全員に同じ文を出す
          text: isJa
            ? '確認メールを送信しました。メール内のリンクをクリックして登録を完了してください。届かない場合は、すでに登録されている可能性があります。「Google アカウントで続ける」か、ログインをお試しください。'
            : 'Confirmation email sent! Please check your inbox. If nothing arrives, the address may already be registered: try "Continue with Google" or sign in.',
        })
      }
    } catch (err: any) {
      console.error(err)
      setMessage({
        type: 'error',
        text:
          err.code === 'invalid_credentials'
            ? isJa
              ? 'メールアドレスかパスワードが違います。Google で登録した人は「Google アカウントで続ける」を使ってください。パスワードでもログインしたい場合は「パスワードを忘れた場合」から設定できます。'
              : 'Wrong email or password. If you signed up with Google, use "Continue with Google", or set a password via "Forgot your password?".'
            : err.message || (isJa ? '認証エラーが発生しました。' : 'Authentication failed.'),
      })
    } finally {
      setLoading(false)
    }
  }

  // パスワード再設定のメールを送る
  const handleResetRequest = async (e: React.FormEvent) => {
    e.preventDefault()
    setMessage(null)
    setLoading(true)
    const { error } = await supabase.auth.resetPasswordForEmail(email, {
      redirectTo: `${window.location.origin}/reset-password`,
    })
    setLoading(false)
    // 続けて押したときの制限は、登録の有無が分からないように成功と同じ扱いにする
    if (error && !/only request this after/i.test(error.message)) {
      console.error('Reset request error:', error)
      setMessage({
        type: 'error',
        text: isJa
          ? 'メールを送れませんでした。時間をおいてもう一度お試しください。'
          : 'Could not send the email. Please try again later.',
      })
      return
    }
    setMessage({
      type: 'success',
      text: isJa
        ? '登録されているメールアドレスには、再設定のメールを送りました。メール内のリンクを開いてください。届かない場合は、迷惑メールを確認するか、1分ほど待ってもう一度お試しください。Google で登録した人は「Google アカウントで続ける」でログインできます。'
        : 'If the address is registered, we sent a reset email. Check your spam folder or try again in a minute. Google users can sign in with "Continue with Google".',
    })
  }

  // Google ログイン
  const handleGoogleSignIn = async () => {
    // Google は LINE などのアプリ内ブラウザからのログインを禁止しているので、外部ブラウザで開き直す
    if (/\bLine\//.test(navigator.userAgent)) {
      setMessage({
        type: 'error',
        text: isJa
          ? 'LINE内のブラウザではGoogleログインできません。開き直したブラウザで、もう一度ボタンを押してください。切り替わらない場合は、画面のメニューから「ブラウザで開く」を選んでください。'
          : 'Google sign-in does not work inside LINE. Press the button again in your browser. If nothing happens, choose "Open in browser" from the menu.',
      })
      const url = new URL(window.location.href)
      url.searchParams.set('openExternalBrowser', '1')
      window.location.href = url.toString()
      return
    }

    try {
      setLoading(true)
      saveReturnTarget(returnTarget)
      const { error } = await supabase.auth.signInWithOAuth({
        provider: 'google',
        options: {
          // 直接トップページへリダイレクト
          redirectTo: typeof window !== 'undefined' ? `${window.location.origin}/` : undefined,
        },
      })
      if (error) throw error
    } catch (err: any) {
      setMessage({
        type: 'error',
        text: err.message || (isJa ? 'Google ログインに失敗しました' : 'Failed to sign in with Google'),
      })
      setLoading(false)
    }
  }

  return (
    <div className="min-h-dvh bg-background text-foreground flex flex-col justify-center py-12 px-4 sm:px-6 lg:px-8">
      {/* 戻るリンク */}
      <div className="sm:mx-auto sm:w-full sm:max-w-md mb-4">
        <BackLink
          fallback={returnHref(returnTarget)}
          className="inline-flex items-center gap-1.5 text-xs text-muted-foreground hover:text-foreground transition-colors font-medium"
        />
      </div>

      <div className="sm:mx-auto sm:w-full sm:max-w-md space-y-6">
        {/* ロゴとヘッダー */}
        <div className="text-center space-y-2">
          <div className="inline-flex size-12 items-center justify-center rounded-2xl bg-primary text-primary-foreground shadow-sm">
            <Compass className="size-7" />
          </div>
          <h1 className="text-2xl font-bold tracking-tight text-foreground">
            {mode === 'reset'
              ? isJa ? 'パスワードの再設定' : 'Reset your password'
              : mode === 'signin'
              ? isJa ? 'CoLabo にログイン' : 'Sign in to CoLabo'
              : isJa ? '新規アカウントを作成' : 'Create an Account'}
          </h1>
          <p className="text-xs text-muted-foreground max-w-xs mx-auto">
            {isJa
              ? '大学の実験参加・被験者募集をスムーズにつなぐプラットフォーム'
              : 'Connecting academic research and participants seamlessly'}
          </p>
        </div>

        {/* 認証カード */}
        <div className="rounded-2xl border bg-card p-6 shadow-sm space-y-5">
          {mode !== 'reset' && (
            <div className="grid grid-cols-2 gap-1 rounded-xl bg-muted p-1 text-xs font-bold">
              <button
                type="button"
                onClick={() => {
                  setMode('signin')
                  setMessage(null)
                }}
                className={`py-2 rounded-lg transition-all ${
                  mode === 'signin'
                    ? 'bg-background text-foreground shadow-xs'
                    : 'text-muted-foreground hover:text-foreground'
                }`}
              >
                {isJa ? 'ログイン' : 'Sign In'}
              </button>
              <button
                type="button"
                onClick={() => {
                  setMode('signup')
                  setMessage(null)
                }}
                className={`py-2 rounded-lg transition-all ${
                  mode === 'signup'
                    ? 'bg-background text-foreground shadow-xs'
                    : 'text-muted-foreground hover:text-foreground'
                }`}
              >
                {isJa ? '新規作成' : 'Sign Up'}
              </button>
            </div>
          )}

          {/* 通知メッセージ */}
          {message && (
            <div
              className={`p-3 rounded-xl border text-xs font-semibold flex items-start gap-2.5 ${
                message.type === 'success'
                  ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-600 dark:text-emerald-400'
                  : 'bg-destructive/10 border-destructive/30 text-destructive'
              }`}
            >
              {message.type === 'success' ? (
                <CheckCircle2 className="size-4 shrink-0 mt-0.5" />
              ) : (
                <AlertCircle className="size-4 shrink-0 mt-0.5" />
              )}
              <span>{message.text}</span>
            </div>
          )}

          {mode === 'reset' ? (
            <form onSubmit={handleResetRequest} className="space-y-3.5 text-xs">
              <div className="space-y-1">
                <label htmlFor="reset-email" className="text-muted-foreground font-semibold">
                  {isJa ? '登録したメールアドレス' : 'Your email address'} *
                </label>
                <div className="relative">
                  <Mail className="absolute left-3 top-1/2 -translate-y-1/2 size-4 text-muted-foreground" />
                  <Input
                    id="reset-email"
                    required
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    className="pl-9 h-9 text-xs"
                  />
                </div>
              </div>
              <Button type="submit" disabled={loading} className="w-full h-9 text-xs font-bold">
                {loading && <Loader2 className="size-3.5 animate-spin mr-1.5" />}
                <span>{isJa ? '再設定のメールを送る' : 'Send reset email'}</span>
              </Button>
              <button
                type="button"
                onClick={() => {
                  setMode('signin')
                  setMessage(null)
                }}
                className="block mx-auto text-primary underline"
              >
                {isJa ? 'ログインに戻る' : 'Back to sign in'}
              </button>
            </form>
          ) : (
          <>
          <p className="text-center text-[11px] leading-relaxed text-muted-foreground">
            {isJa ? 'ログイン・登録すると、' : 'By signing in, you agree to the '}
            <Link href="/terms" className="text-primary underline">
              {isJa ? '利用規約' : 'Terms'}
            </Link>
            {isJa ? 'と' : ' and '}
            <Link href="/privacy" className="text-primary underline">
              {isJa ? 'プライバシーポリシー' : 'Privacy Policy'}
            </Link>
            {isJa ? 'に同意したことになります。' : '.'}
          </p>

          {/* Google ログインボタン */}
          <div>
            <Button
              type="button"
              variant="outline"
              disabled={googleLoading || loading}
              onClick={handleGoogleSignIn}
              className="w-full h-10 text-xs font-bold gap-2.5 border-muted-foreground/30 hover:bg-muted/60"
            >
              {googleLoading ? (
                <Loader2 className="size-4 animate-spin" />
              ) : (
                <svg className="size-4" viewBox="0 0 24 24">
                  <path
                    fill="#4285F4"
                    d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
                  />
                  <path
                    fill="#34A853"
                    d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
                  />
                  <path
                    fill="#FBBC05"
                    d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.06H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.94l2.85-2.22.81-.63z"
                  />
                  <path
                    fill="#EA4335"
                    d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.06l3.66 2.84c.87-2.6 3.3-4.52 6.16-4.52z"
                  />
                </svg>
              )}
              <span>{isJa ? 'Google アカウントで続ける' : 'Continue with Google'}</span>
            </Button>

            <div className="relative my-4">
              <div className="absolute inset-0 flex items-center">
                <span className="w-full border-t" />
              </div>
              <div className="relative flex justify-center text-[10px] uppercase">
                <span className="bg-card px-2 text-muted-foreground font-semibold">
                  {isJa ? 'またはメールで' : 'Or with email'}
                </span>
              </div>
            </div>
          </div>

          {/* メール/パスワードフォーム */}
          <form onSubmit={handleEmailAuth} className="space-y-3.5 text-xs">
            {mode === 'signup' && (
              <>
                <div className="space-y-1">
                  <label className="text-muted-foreground font-semibold">
                    {isJa ? '氏名 (フルネーム)' : 'Full Name'} *
                  </label>
                  <div className="relative">
                    <User className="absolute left-3 top-1/2 -translate-y-1/2 size-4 text-muted-foreground" />
                    <Input
                      required
                      type="text"
                      placeholder={isJa ? '山田 太郎' : 'Taro Yamada'}
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      className="pl-9 h-9 text-xs"
                    />
                  </div>
                </div>

                <div className="space-y-1">
                  <label className="text-muted-foreground font-semibold">
                    {isJa ? '所属大学・学部・研究室' : 'University / Faculty'}
                  </label>
                  <div className="relative">
                    <Building2 className="absolute left-3 top-1/2 -translate-y-1/2 size-4 text-muted-foreground" />
                    <Input
                      type="text"
                      placeholder={isJa ? '例: ○○大学 ○○学部' : 'e.g. University / Faculty'}
                      value={faculty}
                      onChange={(e) => setFaculty(e.target.value)}
                      className="pl-9 h-9 text-xs"
                    />
                  </div>
                </div>
              </>
            )}

            <div className="space-y-1">
              <label className="text-muted-foreground font-semibold">
                {isJa ? 'メールアドレス' : 'Email address'} *
              </label>
              <div className="relative">
                <Mail className="absolute left-3 top-1/2 -translate-y-1/2 size-4 text-muted-foreground" />
                <Input
                  required
                  type="email"
                  placeholder="name@university.ac.jp"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="pl-9 h-9 text-xs"
                />
              </div>
              <p className="text-[10px] text-muted-foreground">
                ※ 大学ドメイン（ac.jp等）を推奨
              </p>
            </div>

            <div className="space-y-1">
              <label className="text-muted-foreground font-semibold">
                {isJa ? 'パスワード' : 'Password'} *
              </label>
              <div className="relative">
                <Lock className="absolute left-3 top-1/2 -translate-y-1/2 size-4 text-muted-foreground" />
                <PasswordInput
                  required
                  placeholder="••••••••"
                  minLength={6}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="pl-9 h-9 text-xs"
                />
              </div>
              {mode === 'signin' && (
                <button
                  type="button"
                  onClick={() => {
                    setMode('reset')
                    setMessage(null)
                  }}
                  className="text-[11px] text-primary underline"
                >
                  {isJa ? 'パスワードを忘れた場合' : 'Forgot your password?'}
                </button>
              )}
            </div>

            <Button
              type="submit"
              disabled={loading || googleLoading}
              className="w-full h-9 text-xs font-bold bg-primary text-primary-foreground shadow-sm mt-2"
            >
              {loading && <Loader2 className="size-3.5 animate-spin mr-1.5" />}
              <span>
                {mode === 'signin'
                  ? isJa ? 'ログイン' : 'Sign In'
                  : isJa ? '新規アカウント登録' : 'Create Account'}
              </span>
            </Button>
          </form>
          </>
          )}
        </div>
      </div>
    </div>
  )
}