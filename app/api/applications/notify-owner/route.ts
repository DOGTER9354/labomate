import { NextResponse } from 'next/server'
import { getAdminClient, AdminConfigError } from '@/lib/supabase-admin'
import { getAuthenticatedUser } from '@/lib/academic-server'
import { isMailConfigured, sendMail } from '@/lib/mail'
import { BOOKING_DAILY_CAP, buildBookingMail } from '@/lib/notification-mail'

const fail = (error: string, status: number) => NextResponse.json({ error }, { status })
const done = (sent: number) => NextResponse.json({ sent })

const RECENT_MS = 10 * 60 * 1000
// 予約と取り消しを繰り返して、募集者にメールを送り続けられないようにする
const PER_PERSON_DAILY = 5

/** 予約した本人の操作で、募集者に予約が入ったことをメールで知らせる */
export async function POST(request: Request) {
  try {
    const user = await getAuthenticatedUser(request)
    if (!user) return fail('ログインが必要です。', 401)

    const body = await request.json()
    const experimentId = String(body.experimentId ?? '')
    if (!/^[0-9a-f-]{36}$/i.test(experimentId)) return fail('送信内容が正しくありません。', 400)
    if (!isMailConfigured()) return fail('メール送信が設定されていません。', 503)

    const admin = getAdminClient()
    const { data: exp, error: expError } = await admin
      .from('experiments')
      .select('id, title, created_by, withdrawn_at, is_long_term')
      .eq('id', experimentId)
      .maybeSingle()
    if (expError) throw expError
    if (!exp?.created_by || exp.withdrawn_at || exp.created_by === user.id) return done(0)

    const { data: rows, error: rowsError } = await admin
      .from('applications')
      .select('*')
      .eq('experiment_id', experimentId)
      .eq('applicant_id', user.id)
    if (rowsError) throw rowsError
    if (!rows?.length) return done(0)

    const { data: logs, error: logError } = await admin
      .from('notification_mail_log')
      .select('application_id, mail_id, sent_at')
      .eq('kind', 'booked')
      .in('application_id', rows.map((a) => String(a.id)))
    if (logError) throw logError
    const notified = new Set((logs || []).map((l) => l.application_id))
    const today = (logs || []).filter((l) => Date.now() - new Date(l.sent_at).getTime() < 86400_000)
    if (new Set(today.map((l) => l.mail_id)).size >= PER_PERSON_DAILY) return done(0)

    // 予約したばかりで、まだ知らせていないもの。単発のオンライン回答は件数が多いので送らない
    const targets = rows.filter((a) => {
      const isOnline = a.format === 'オンライン' || a.slot_id === 'online_survey'
      return (
        a.status === '確定' &&
        !(isOnline && !exp.is_long_term) &&
        !notified.has(String(a.id)) &&
        Math.abs(Date.now() - new Date(a.applied_at).getTime()) < RECENT_MS
      )
    })
    if (targets.length === 0) return done(0)

    const { data: owner } = await admin.auth.admin.getUserById(exp.created_by)
    const email = owner?.user?.email
    if (!email) return done(0)

    const { data: reserved, error: reserveError } = await admin.rpc('reserve_notification_mail', {
      p_kind: 'booked',
      p_daily_cap: BOOKING_DAILY_CAP,
      p_mails: [
        {
          key: user.id,
          items: targets.map((a) => ({ application_id: String(a.id), detail: 'booked' })),
        },
      ],
    })
    if (reserveError) throw reserveError
    const result = (reserved as { mail_id: string | null; result: string; ids: string[] }[])[0]
    if (result?.result !== 'ok') return done(0)

    const booked = targets.filter((a) => result.ids.includes(String(a.id)))
    try {
      await sendMail(
        email,
        buildBookingMail({
          title: exp.title,
          name: booked[0].applicant_name_native || booked[0].applicant_name || '名前未登録',
          slots: booked.map((a) => a.slot_time),
        })
      )
    } catch (mailError) {
      console.error('notify-owner: メールを送れませんでした:', mailError)
      await admin.from('notification_mail_log').delete().eq('mail_id', result.mail_id)
      return fail('お知らせメールを送れませんでした。', 502)
    }
    return done(1)
  } catch (error: any) {
    if (error instanceof AdminConfigError) {
      console.error('notify-owner config error:', error.message)
      return fail('現在この機能をご利用いただけません。', 503)
    }
    console.error('notify-owner error:', error)
    return fail('お知らせメールを送れませんでした。', 500)
  }
}
