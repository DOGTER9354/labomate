import { NextResponse } from 'next/server'
import { getAdminClient, AdminConfigError } from '@/lib/supabase-admin'
import { getAuthenticatedUser } from '@/lib/academic-server'
import { isMailConfigured, ResendError, sendMail } from '@/lib/mail'
import { isPastSlot } from '@/lib/slot-time'
import {
  buildNotificationMail,
  NOTIFY_DAILY_CAP,
  SLOT_TIME_PATTERN,
  type NotifyKind,
} from '@/lib/notification-mail'

export const maxDuration = 120

const fail = (error: string, status: number) => NextResponse.json({ error }, { status })
const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))

const KINDS: NotifyKind[] = ['time_changed', 'withdrawn', 'cancelled']

/**
 * 募集者の操作（時間変更・取り下げ・予約の取り消し）を参加者にメールで知らせる。
 * 宛先と本文はサーバー側で DB から作る。ブラウザから受け取るのは予約の ID と変更前の日時だけ。
 */
export async function POST(request: Request) {
  try {
    const user = await getAuthenticatedUser(request)
    if (!user) return fail('ログインが必要です。', 401)

    const body = await request.json()
    const experimentId = String(body.experimentId ?? '')
    const kind = body.kind as NotifyKind
    const ids: string[] = Array.isArray(body.applicationIds)
      ? body.applicationIds.map(String).filter(Boolean).slice(0, 500)
      : []
    const oldTimes: Record<string, unknown> = body.oldTimes ?? {}
    if (!/^[0-9a-f-]{36}$/i.test(experimentId) || !KINDS.includes(kind) || ids.length === 0) {
      return fail('送信内容が正しくありません。', 400)
    }
    if (!isMailConfigured()) return fail('メール送信が設定されていません。', 503)

    const admin = getAdminClient()
    const { data: exp, error: expError } = await admin
      .from('experiments')
      .select('id, title, lab_name, contact, created_by, withdrawn_at')
      .eq('id', experimentId)
      .maybeSingle()
    if (expError) throw expError
    if (!exp || exp.created_by !== user.id) return fail('この募集のお知らせは送れません。', 403)
    if (kind === 'withdrawn' && !exp.withdrawn_at) return fail('募集が取り下げられていません。', 400)

    const { data: rows, error: rowsError } = await admin
      .from('applications')
      .select('*')
      .eq('experiment_id', experimentId)
      .in('id', ids)
    if (rowsError) throw rowsError

    // 操作の内容と合う、これからの予約だけに送る
    const targets = (rows || []).filter((a) => {
      const isOnline = a.format === 'オンライン' || a.slot_id === 'online_survey'
      if (!isOnline && isPastSlot(a.slot_time, a.applied_at)) return false
      if (kind === 'time_changed') return a.status === '確定' && !exp.withdrawn_at
      if (kind === 'cancelled') return a.status === 'キャンセル済み'
      // 予約を「中止」にできなかった場合も、募集は取り下げ済みなので知らせる
      return a.status === '中止・募集終了' || a.status === '確定' || a.status?.includes('回答中')
    })
    // 日時が近い人から送る（上限に達したときに、急ぐ人を残さない）
    const startOf = (a: any) => {
      const m = String(a.slot_time ?? '').match(/(\d{1,2})\/(\d{1,2}).*?(\d{1,2}):(\d{2})/)
      if (!m) return Number.MAX_SAFE_INTEGER
      const applied = new Date(a.applied_at)
      const t = Date.UTC(applied.getUTCFullYear(), +m[1] - 1, +m[2], +m[3], +m[4])
      return t < applied.getTime() - 60 * 86400_000
        ? Date.UTC(applied.getUTCFullYear() + 1, +m[1] - 1, +m[2], +m[3], +m[4])
        : t
    }
    targets.sort((a, b) => startOf(a) - startOf(b))

    // 1人に1通にまとめる
    const people = new Map<string, any[]>()
    for (const a of targets) {
      const key = String(a.applicant_id || a.applicant_email || a.id)
      people.set(key, [...(people.get(key) || []), a])
    }
    if (people.size === 0) return NextResponse.json({ sent: 0, unsent: [] })

    const detailOf = (a: any) => (kind === 'time_changed' ? String(a.slot_time ?? '') : kind)
    const { data: reserved, error: reserveError } = await admin.rpc('reserve_notification_mail', {
      p_kind: kind,
      p_daily_cap: NOTIFY_DAILY_CAP,
      p_mails: [...people].map(([key, apps]) => ({
        key,
        items: apps.map((a) => ({ application_id: String(a.id), detail: detailOf(a) })),
      })),
    })
    if (reserveError) throw reserveError

    let sent = 0
    let quotaExceeded = false
    const unsent: { name: string; email: string; reason: 'limit' | 'failed' }[] = []

    for (const result of reserved as { key: string; mail_id: string | null; result: string; ids: string[] }[]) {
      if (result.result === 'duplicate') continue
      const apps = people.get(result.key)!.filter(
        (a) => result.result !== 'ok' || result.ids.includes(String(a.id))
      )
      let email: string = apps[0].applicant_email || ''
      if (apps[0].applicant_id) {
        const { data } = await admin.auth.admin.getUserById(apps[0].applicant_id)
        email = data?.user?.email || email
      }
      const name = apps[0].applicant_name_native || apps[0].applicant_name || '名前未登録'
      const release = async () => {
        const { error } = await admin.from('notification_mail_log').delete().eq('mail_id', result.mail_id)
        if (error) console.error('notify: 送信枠を返せませんでした:', error)
      }

      if (result.result === 'over_limit') {
        unsent.push({ name, email, reason: 'limit' })
        continue
      }
      if (quotaExceeded || !email) {
        await release()
        unsent.push({ name, email, reason: quotaExceeded ? 'limit' : 'failed' })
        continue
      }

      try {
        await sendMail(
          email,
          buildNotificationMail(kind, {
            title: exp.title,
            labName: exp.lab_name,
            contact: exp.contact,
            experimentId,
            slots: apps.map((a) => {
              const old = String(oldTimes[String(a.id)] ?? '')
              return { time: a.slot_time, oldTime: SLOT_TIME_PATTERN.test(old) ? old : null }
            }),
          })
        )
        sent++
      } catch (mailError) {
        console.error('notify: メールを送れませんでした:', mailError)
        if (mailError instanceof ResendError && mailError.code.endsWith('quota_exceeded')) {
          quotaExceeded = true
        }
        await release()
        unsent.push({ name, email, reason: quotaExceeded ? 'limit' : 'failed' })
      }
      // Resend の送信間隔の制限を超えないようにする
      await wait(600)
    }

    return NextResponse.json({ sent, unsent })
  } catch (error: any) {
    if (error instanceof AdminConfigError) {
      console.error('notify config error:', error.message)
      return fail('現在この機能をご利用いただけません。', 503)
    }
    console.error('notify error:', error)
    return fail('お知らせメールを送れませんでした。', 500)
  }
}
