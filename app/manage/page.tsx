'use client'

import { useState, useEffect, useCallback, useMemo } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import {
  Plus,
  Users,
  Building2,
  Globe2,
  ArrowRight,
  ClipboardList,
  Loader2,
  ArrowLeft,
  Trash2,
  AlertTriangle,
  LogIn,
  Edit,
  ShieldCheck,
  Check,
  Copy,
  Lock,
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { Input } from '@/components/ui/input'
import { useLanguage } from '@/lib/language-context'
import { isPastSlot } from '@/lib/slot-time'
import { notifyParticipants } from '@/lib/notify-participants'
import { supabase } from '@/lib/supabase'
import { CreateExperimentDialog } from '@/components/labomate/create-experiment-dialog'
import { resolveImagePaths } from '@/lib/experiments'
import { removeUnusedImages } from '@/lib/experiment-images'
import { useAuth } from '@/lib/auth-context'
import { AuthGuardDialog } from '@/components/labomate/auth-guard-dialog'
import { RosterDialog } from '@/components/labomate/roster-dialog'
import {
  RecruiterCalendar,
  buildRecruiterEvents,
  type RecruiterCalendarApplication,
} from '@/components/labomate/recruiter-calendar'

/** 取り下げで中止になる予約（これから参加するもの。完了した記録と、終わった対面の枠は含めない） */
async function fetchActiveBookings(experimentId: string) {
  const { data, error } = await supabase
    .from('applications')
    .select('id, applicant_id, applicant_email, slot_id, slot_time, format, applied_at')
    .eq('experiment_id', experimentId)
    .or('status.eq.確定,status.like.*回答中*')
  const active = (data || []).filter(
    (a) =>
      a.format === 'オンライン' ||
      a.slot_id === 'online_survey' ||
      !isPastSlot(a.slot_time, a.applied_at)
  )
  return { data: active, error }
}

export default function ManagePage() {
  const router = useRouter()
  const { language } = useLanguage()
  const isJa = language === 'ja'
  const { user, loading: authLoading } = useAuth()

  const [createDialogOpen, setCreateDialogOpen] = useState(false)
  const [editingExp, setEditingExp] = useState<any | null>(null)
  const [authGuardOpen, setAuthGuardOpen] = useState(false)
  const [myExperiments, setMyExperiments] = useState<any[]>([])
  const [loading, setLoading] = useState(false)

  // リンクをコピーした募集（ボタンの表示を一時的に切り替える）
  const [copiedId, setCopiedId] = useState<string | null>(null)

  // 限定公開は一覧に出ないので、ここから共有リンクを取り出せるようにする
  const handleCopyLink = async (id: string) => {
    const url = `${window.location.origin}/?exp=${encodeURIComponent(id)}`
    try {
      await navigator.clipboard.writeText(url)
      setCopiedId(id)
      setTimeout(() => setCopiedId((current) => (current === id ? null : current)), 2000)
    } catch {
      // コピーできない環境では、手で選択できるように表示する
      window.prompt(isJa ? 'このリンクをコピーしてください' : 'Copy this link', url)
    }
  }

  // 削除確認ダイアログ用ステート
  const [deletingId, setDeletingId] = useState<string | null>(null)
  const [deletingTitle, setDeletingTitle] = useState<string>('')
  const [isDeleting, setIsDeleting] = useState(false)
  // 中止になる参加者の人数。null は確認中
  const [affected, setAffected] = useState<number | 'unknown' | null>(null)
  const [confirmText, setConfirmText] = useState('')

  // 名簿確認ダイアログ用ステート
  const [rosterExp, setRosterExp] = useState<any | null>(null)
  const [rosterOpen, setRosterOpen] = useState(false)

  // 募集カレンダー用：自分の募集に入っている応募（個人情報を含まない最小項目のみ）
  const [calendarApps, setCalendarApps] = useState<RecruiterCalendarApplication[]>([])

  // 募集作成ボタン押下時のガード処理
  const handleOpenCreateModal = () => {
    if (!user) {
      setAuthGuardOpen(true)
      return
    }
    setEditingExp(null) // 新規モード
    setCreateDialogOpen(true)
  }

  // ★ 編集ボタン押下時
  const handleOpenEditModal = (exp: any) => {
    setEditingExp(exp) // 編集モード
    setCreateDialogOpen(true)
  }

  // ログイン中のユーザーが作成した募集実験一覧を取得（DB基準）
  const fetchMyExperiments = useCallback(async () => {
    if (!user) {
      setMyExperiments([])
      return
    }

    setLoading(true)

    try {
      const { data, error } = await supabase
        .from('experiments')
        .select('*')
        .eq('created_by', user.id)
        .order('created_at', { ascending: false })

      if (error) {
        console.error('Fetch my experiments error:', error)
        setMyExperiments([])
      } else {
        setMyExperiments(data || [])
      }
    } catch (e) {
      console.error('Error fetching experiments:', e)
      setMyExperiments([])
    } finally {
      setLoading(false)
    }
  }, [user])

  useEffect(() => {
    if (!authLoading) {
      fetchMyExperiments()
    }
  }, [authLoading, fetchMyExperiments])

  const activeExperiments = useMemo(
    () => myExperiments.filter((e) => !e.withdrawn_at),
    [myExperiments]
  )
  const withdrawnExperiments = useMemo(
    () => myExperiments.filter((e) => e.withdrawn_at),
    [myExperiments]
  )

  const fetchCalendarApps = useCallback(async () => {
    const ids = activeExperiments.map((e) => e.id)
    if (ids.length === 0) {
      setCalendarApps([])
      return
    }
    try {
      const { data, error } = await supabase
        .from('applications')
        .select('experiment_id, slot_id, slot_time, format, status, applied_at')
        .in('experiment_id', ids)
      if (error) throw error
      setCalendarApps((data as RecruiterCalendarApplication[]) || [])
    } catch (e) {
      console.error('Fetch calendar applications error:', e)
      setCalendarApps([])
    }
  }, [activeExperiments])

  useEffect(() => {
    fetchCalendarApps()
  }, [fetchCalendarApps])

  const calendarEvents = useMemo(
    () =>
      buildRecruiterEvents(activeExperiments, calendarApps, {
        deadline: isJa ? '募集締切日' : 'Closing date',
        applicants: (count, capacity) =>
          isJa
            ? `応募 ${count}${capacity ? `/${capacity}` : ''}名`
            : `${count}${capacity ? `/${capacity}` : ''} applicant${count === 1 ? '' : 's'}`,
      }),
    [activeExperiments, calendarApps, isJa]
  )

  // 確認画面に出す、中止になる参加者の人数
  useEffect(() => {
    setAffected(null)
    setConfirmText('')
    if (!deletingId) return
    let cancelled = false
    fetchActiveBookings(deletingId).then(({ data, error }) => {
      if (cancelled) return
      if (error) {
        console.error('Count bookings error:', error)
        setAffected('unknown')
        return
      }
      // 1人が複数の枠を予約していても、1名と数える
      setAffected(new Set(data.map((a) => a.applicant_id || a.applicant_email || a.id)).size)
    })
    return () => {
      cancelled = true
    }
  }, [deletingId])

  const deletingTarget = myExperiments.find((exp) => exp.id === deletingId)
  // 継続の実験で参加中の人がいる（または人数を確認できない）ときは、入力してもらう
  const needsConfirmText = Boolean(deletingTarget?.is_long_term) && affected !== null && affected !== 0
  const confirmWord = isJa ? '取り下げ' : 'withdraw'
  const canWithdraw =
    affected !== null && (!needsConfirmText || confirmText.trim().toLowerCase() === confirmWord)

  // 取り下げ実行処理。行は消さずに非表示にして、参加記録を残す
  const handleConfirmDelete = async () => {
    if (!deletingId || !user) return
    setIsDeleting(true)

    try {
      const target = myExperiments.find((exp) => exp.id === deletingId)
      const withdrawnAt = new Date().toISOString()
      // 先に取り下げて、新しい予約が入らないようにする
      const { data: updated, error: dbError } = await supabase
        .from('experiments')
        .update({ withdrawn_at: withdrawnAt, image_paths: [] })
        .eq('id', deletingId)
        .eq('created_by', user.id)
        .select('id')

      if (dbError) throw dbError
      if (!updated?.length) throw new Error('募集の取り下げに失敗しました。')

      removeUnusedImages(user.id, resolveImagePaths(target?.image_paths))

      const { data: active, error: activeError } = await fetchActiveBookings(deletingId)
      const cancelIds = active.map((a) => a.id)
      let appError = activeError
      if (!appError && cancelIds.length > 0) {
        const { error } = await supabase
          .from('applications')
          .update({ status: '中止・募集終了' })
          .in('id', cancelIds)
        appError = error
      }

      const mailWarning = await notifyParticipants({
        experimentId: String(deletingId),
        kind: 'withdrawn',
        applicationIds: cancelIds.map(String),
      })

      setMyExperiments((prev) =>
        prev.map((exp) =>
          exp.id === deletingId ? { ...exp, withdrawn_at: withdrawnAt, image_paths: [] } : exp
        )
      )
      setDeletingId(null)
      if (appError) {
        console.error('Cancel applications error:', appError)
        alert('募集は取り下げましたが、予約を中止にできませんでした。参加予定の方へ直接連絡してください。')
      }
      if (mailWarning) alert(mailWarning)
    } catch (err: any) {
      console.error('Delete experiment error:', err)
      alert(err.message || '募集の取り下げに失敗しました。')
    } finally {
      setIsDeleting(false)
    }
  }

  const handleOpenRoster = (exp: any) => {
    setRosterExp(exp)
    setRosterOpen(true)
  }

  return (
    <div className="min-h-dvh bg-background text-foreground pb-24">
      {/* 画面トップバー */}
      <div className="border-b bg-card/40 backdrop-blur px-4 py-3 sm:px-8 sticky top-0 z-30">
        <div className="mx-auto max-w-5xl flex items-center justify-between">
          <Link
            href="/"
            className="flex items-center gap-1.5 text-xs text-muted-foreground hover:text-foreground transition-colors font-medium"
          >
            <ArrowLeft className="size-4" />
            <span>{isJa ? '探す（トップ）に戻る' : 'Back to Explore'}</span>
          </Link>

          <Button
            size="sm"
            onClick={handleOpenCreateModal}
            className="h-8 text-xs font-bold gap-1.5 bg-primary text-primary-foreground shadow-sm"
          >
            <Plus className="size-3.5 stroke-[2.5]" />
            <span>{isJa ? '新しい実験を募集' : 'Create Study'}</span>
          </Button>
        </div>
      </div>

      <main className="mx-auto max-w-5xl px-4 py-6 sm:px-8 space-y-6">
        {/* ヘッダーカード */}
        <section className="rounded-2xl border bg-gradient-to-br from-primary/10 via-card to-card p-5 sm:p-6 shadow-xs flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <span className="flex size-7 items-center justify-center rounded-lg bg-primary text-primary-foreground">
                <ClipboardList className="size-4" />
              </span>
              <h1 className="text-base sm:text-lg font-bold text-foreground">
                {isJa ? '研究者ダッシュボード・募集管理' : 'Researcher Dashboard'}
              </h1>
            </div>
            <p className="text-xs text-muted-foreground">
              {isJa
                ? 'あなたが企画した実験の募集状況確認、被験者名簿の確認、新規募集や編集・取り下げがここで行えます。'
                : 'Manage active studies, view applicants, edit details, and launch or withdraw recruitments.'}
            </p>
          </div>

          <Button
            onClick={handleOpenCreateModal}
            className="h-9 px-4 text-xs font-bold gap-1.5 shrink-0 bg-primary text-primary-foreground shadow-sm self-start sm:self-auto"
          >
            <Plus className="size-4 stroke-[2.5]" />
            <span>{isJa ? '新しい実験を募集する' : 'Launch New Study'}</span>
          </Button>
        </section>

        {/* 募集カレンダー（募集が1件以上ある場合のみ・初期は折りたたみ） */}
        {user && activeExperiments.length > 0 && (
          <RecruiterCalendar
            events={calendarEvents}
            onOpenRoster={(expId) => {
              const target = myExperiments.find((e) => String(e.id) === String(expId))
              if (target) handleOpenRoster(target)
            }}
            onOpenListing={(expId) => router.push(`/?exp=${encodeURIComponent(expId)}`)}
          />
        )}

        {/* 募集一覧セクション */}
        <section className="space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-bold text-foreground flex items-center gap-1.5">
              <span>{isJa ? 'あなたの募集中の実験' : 'Your Active Studies'}</span>
              <Badge variant="secondary" className="text-[10px] px-1.5 py-0">
                {activeExperiments.length}
              </Badge>
            </h2>
          </div>

          {authLoading || loading ? (
            <div className="flex items-center justify-center py-12 text-muted-foreground text-xs gap-2">
              <Loader2 className="size-4 animate-spin" />
              <span>{isJa ? '読み込み中...' : 'Loading...'}</span>
            </div>
          ) : !user ? (
            <div className="rounded-2xl border border-dashed bg-card/40 p-8 text-center space-y-3">
              <div className="flex size-10 items-center justify-center rounded-full bg-primary/10 text-primary mx-auto">
                <LogIn className="size-5" />
              </div>
              <p className="text-xs font-bold text-foreground">
                {isJa ? '募集を管理するにはログインが必要です' : 'Please sign in to manage studies'}
              </p>
              <p className="text-[11px] text-muted-foreground max-w-sm mx-auto">
                {isJa
                  ? 'ログインすると、作成した募集実験の管理や被験者名簿の確認ができます。'
                  : 'Sign in to manage your studies and view participants.'}
              </p>
              <Link href="/login" className="inline-block pt-1">
                <Button size="sm" className="text-xs font-bold gap-1.5">
                  <LogIn className="size-3.5" />
                  <span>{isJa ? 'ログインする' : 'Sign In'}</span>
                </Button>
              </Link>
            </div>
          ) : activeExperiments.length === 0 ? (
            <div className="rounded-2xl border border-dashed bg-card/40 p-8 text-center space-y-2">
              <p className="text-xs font-bold text-foreground">
                {isJa ? '現在募集中の実験はありません' : 'No active recruitments'}
              </p>
              <p className="text-[11px] text-muted-foreground">
                {isJa
                  ? '右上のボタンから最初の被験者募集を公開してみましょう！'
                  : 'Click the button above to publish your study!'}
              </p>
              <Button
                size="sm"
                onClick={handleOpenCreateModal}
                className="mt-2 text-xs font-bold"
              >
                {isJa ? '実験を作成する' : 'Create Study'}
              </Button>
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-3.5">
              {activeExperiments.map((exp) => (
                <div
                  key={exp.id}
                  className={`rounded-xl border p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 transition-colors shadow-xs ${
                    exp.is_private
                      ? 'border-amber-500/40 border-l-4 border-l-amber-500 bg-amber-50/70 dark:bg-amber-950/20 hover:border-amber-500'
                      : 'bg-card hover:border-primary/40'
                  }`}
                >
                  <div className="space-y-1.5 min-w-0">
                    <div className="flex items-center gap-2">
                      <Badge variant="outline" className="text-[10px] px-1.5 py-0">
                        {exp.format === 'オンライン' || exp.survey_url ? (
                          <span className="flex items-center gap-1">
                            <Globe2 className="size-3" /> オンライン
                          </span>
                        ) : (
                          <span className="flex items-center gap-1">
                            <Building2 className="size-3" /> 対面
                          </span>
                        )}
                      </Badge>
                      {exp.requires_keio_badge && (
                        <Badge variant="secondary" className="text-[9px] px-1.5 py-0 bg-primary/10 text-primary border-primary/20 flex items-center gap-0.5">
                          <ShieldCheck className="size-2.5" /> 慶應生限定
                        </Badge>
                      )}
                      <span className="text-[10px] text-emerald-600 font-bold bg-emerald-50 dark:bg-emerald-950/40 px-1.5 py-0.5 rounded">
                        募集中
                      </span>
                      {exp.is_private && (
                        <Badge
                          variant="secondary"
                          className="text-[9px] px-1.5 py-0 flex items-center gap-0.5 bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/30"
                        >
                          <Lock className="size-2.5" /> {isJa ? '限定公開' : 'Private'}
                        </Badge>
                      )}
                    </div>

                    <h3 className="text-sm font-bold text-foreground truncate">
                      {exp.title}
                    </h3>

                    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-muted-foreground">
                      <span className="flex items-center gap-1">
                        <Building2 className="size-3" />
                        <span>{exp.lab_name || exp.labName || '研究室'}</span>
                      </span>
                      <span className="flex items-center gap-1">
                        <Users className="size-3 text-primary" />
                        <span>定員: {exp.spots_total || exp.spotsTotal || 0}名</span>
                      </span>
                      <span className="flex items-center gap-1 text-foreground/80 font-medium">
                        謝礼: {String(exp.reward_type || exp.reward || '謝礼あり').replace('学内協力・ボランティア型', 'ボランティア')}
                      </span>
                    </div>
                  </div>

                  {/* アクション群 */}
                  <div className="flex flex-wrap items-center gap-2 shrink-0 border-t sm:border-t-0 pt-2 sm:pt-0">
                    {/* 削除（ゴミ箱） */}
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={() => {
                        setDeletingId(exp.id)
                        setDeletingTitle(exp.title)
                      }}
                      className="h-8 px-2 text-xs text-muted-foreground hover:text-destructive hover:bg-destructive/10"
                      title={isJa ? '募集を取り下げる' : 'Cancel Study'}
                    >
                      <Trash2 className="size-3.5" />
                    </Button>

                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => handleCopyLink(String(exp.id))}
                      className="h-8 text-xs font-semibold gap-1"
                      title={isJa ? '募集ページのURLをコピー' : 'Copy study link'}
                    >
                      {copiedId === String(exp.id) ? (
                        <Check className="size-3.5 text-emerald-500" />
                      ) : (
                        <Copy className="size-3.5" />
                      )}
                      <span>
                        {copiedId === String(exp.id)
                          ? isJa ? 'コピー完了' : 'Copied'
                          : isJa ? 'リンクコピー' : 'Copy link'}
                      </span>
                    </Button>

                    {/* ★ 編集ボタン（ゴミ箱の隣） */}
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => handleOpenEditModal(exp)}
                      className="h-8 text-xs font-semibold gap-1"
                      title={isJa ? '募集内容を編集' : 'Edit Study'}
                    >
                      <Edit className="size-3.5" />
                      <span>{isJa ? '編集' : 'Edit'}</span>
                    </Button>

                    {/* 名簿・枠確認ボタン */}
                    <Button
                      size="sm"
                      onClick={() => handleOpenRoster(exp)}
                      className="h-8 text-xs font-bold gap-1 bg-primary text-primary-foreground"
                    >
                      <span>{isJa ? '名簿・枠確認' : 'Manage'}</span>
                      <ArrowRight className="size-3" />
                    </Button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>

        {/* 取り下げた募集（参加記録の確認用） */}
        {user && withdrawnExperiments.length > 0 && (
          <details className="rounded-xl border bg-card p-4 text-xs">
            <summary className="cursor-pointer font-bold text-muted-foreground">
              {isJa ? '取り下げた募集' : 'Withdrawn studies'}（{withdrawnExperiments.length}）
            </summary>
            <ul className="mt-3 space-y-2">
              {withdrawnExperiments.map((exp) => (
                <li key={exp.id} className="flex items-center justify-between gap-2 border-t pt-2">
                  <span className="truncate">{exp.title}</span>
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => handleOpenRoster(exp)}
                    className="h-7 shrink-0 text-xs"
                  >
                    {isJa ? '名簿を見る' : 'Roster'}
                  </Button>
                </li>
              ))}
            </ul>
          </details>
        )}
      </main>

      {/* 名簿・枠確認ダイアログ */}
      <RosterDialog
        experiment={rosterExp}
        open={rosterOpen}
        onOpenChange={(open) => {
          setRosterOpen(open)
          // 名簿で応募の取り消し・変更があり得るので、閉じたときにカレンダーを更新
          if (!open) fetchCalendarApps()
        }}
      />

      {/* 募集削除・取り下げ確認モーダル */}
      {deletingId && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-4 animate-in fade-in duration-200">
          <div className="w-full max-w-sm rounded-2xl border bg-card p-5 shadow-2xl space-y-4 animate-in zoom-in-95 duration-200">
            <div className="flex items-center gap-3 text-destructive">
              <div className="p-2 rounded-xl bg-destructive/10">
                <AlertTriangle className="size-5" />
              </div>
              <div>
                <h3 className="font-bold text-sm text-foreground">
                  {isJa ? '実験募集を取り下げますか？' : 'Cancel Experiment?'}
                </h3>
                <p className="text-[11px] text-muted-foreground">この操作は取り消せません</p>
              </div>
            </div>

            <p className="text-xs text-muted-foreground leading-relaxed">
              「<strong className="text-foreground">{deletingTitle}</strong>」の募集を取り下げます。
              一覧と共有リンクから非表示になり、これからの予約は「中止・募集終了」になります。参加記録は残ります。
              参加予定の方にはメールで知らせます。画像は削除されます。
            </p>

            {affected === null && (
              <p className="text-xs text-muted-foreground">予約を確認しています…</p>
            )}
            {typeof affected === 'number' && affected > 0 && (
              <p className="text-xs font-bold text-destructive">
                参加予定の{affected}名の予約が中止になります。
              </p>
            )}
            {affected === 'unknown' && (
              <p className="text-xs font-bold text-destructive">
                予約の人数を確認できませんでした。参加予定の人がいないか、名簿で確認してください。
              </p>
            )}

            {needsConfirmText && (
              <div className="space-y-1.5">
                <label htmlFor="withdraw-confirm" className="text-[11px] text-muted-foreground">
                  継続実験の途中です。取り下げる場合は「{confirmWord}」と入力してください。
                </label>
                <Input
                  id="withdraw-confirm"
                  value={confirmText}
                  onChange={(e) => setConfirmText(e.target.value)}
                  autoComplete="off"
                  className="h-9 text-sm"
                />
              </div>
            )}

            <div className="flex items-center justify-end gap-2 pt-2">
              <Button
                variant="outline"
                size="sm"
                onClick={() => setDeletingId(null)}
                disabled={isDeleting}
                className="h-8 text-xs font-medium"
              >
                {isJa ? '戻る' : 'Cancel'}
              </Button>
              <Button
                variant="destructive"
                size="sm"
                onClick={handleConfirmDelete}
                disabled={isDeleting || !canWithdraw}
                className="h-8 text-xs font-bold gap-1"
              >
                {isDeleting && <Loader2 className="size-3 animate-spin" />}
                <span>{isJa ? '取り下げる' : 'Withdraw'}</span>
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* 新規募集作成 / 編集モーダル */}
      <CreateExperimentDialog
        open={createDialogOpen}
        onOpenChange={(open) => {
          setCreateDialogOpen(open)
          if (!open) setEditingExp(null)
        }}
        initialData={editingExp}
        onSuccess={() => {
          fetchMyExperiments()
        }}
      />

      {/* ログインガードダイアログ */}
      <AuthGuardDialog
        open={authGuardOpen}
        onOpenChange={setAuthGuardOpen}
        feature="recruit"
      />
    </div>
  )
}