import { NextResponse } from 'next/server'
import { getAdminClient, AdminConfigError } from '@/lib/supabase-admin'
import { getAuthenticatedUser } from '@/lib/academic-server'
import { longFields, notifyDiscord } from '@/lib/discord'
import { REPORT_DETAIL_MAX, REPORT_REASONS } from '@/lib/report'
import { SITE_URL } from '@/lib/site'

const fail = (error: string, status: number) => NextResponse.json({ error }, { status })

/** 募集の通報を保存して、運営に通知する（対応は手動） */
export async function POST(request: Request) {
  try {
    const user = await getAuthenticatedUser(request)
    if (!user) return fail('通報するにはログインが必要です。', 401)

    const body = await request.json()
    const experimentId = String(body.experimentId ?? '')
    const reason = String(body.reason ?? '')
    const detail = String(body.detail ?? '').trim()
    if (!/^[0-9a-f-]{36}$/i.test(experimentId) || !REPORT_REASONS.includes(reason)) {
      return fail('通報の理由を選んでください。', 400)
    }
    if (detail.length > REPORT_DETAIL_MAX) {
      return fail(`詳細は${REPORT_DETAIL_MAX}文字以内で入力してください。`, 400)
    }

    const admin = getAdminClient()
    const { data: result, error } = await admin.rpc('submit_report', {
      p_user: user.id,
      p_experiment: experimentId,
      p_reason: reason,
      p_detail: detail,
    })
    if (error) throw error
    if (result === 'not_found') return fail('募集が見つかりません。', 404)
    if (result === 'duplicate') return fail('この募集はすでに通報を受け付けています。', 409)
    if (result === 'daily_limit') return fail('1日に通報できる回数を超えました。', 429)

    const { data: exp } = await admin
      .from('experiments')
      .select('title')
      .eq('id', experimentId)
      .maybeSingle()

    await notifyDiscord(`🚨 募集の通報: [${reason}]`, 0xe11d48, [
      { name: '募集', value: exp?.title || experimentId },
      { name: 'リンク', value: `${SITE_URL}/?exp=${experimentId}` },
      { name: '通報者', value: `\`${user.email ?? user.id}\`` },
      ...longFields('詳細', detail),
    ])

    return NextResponse.json({ success: true })
  } catch (error: any) {
    if (error instanceof AdminConfigError) {
      console.error('report config error:', error.message)
      return fail('現在この機能をご利用いただけません。', 503)
    }
    console.error('report error:', error)
    return fail('通報の送信に失敗しました。時間をおいてもう一度お試しください。', 500)
  }
}
