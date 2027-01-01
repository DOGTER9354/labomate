import { NextResponse } from 'next/server'
import { getAdminClient, AdminConfigError } from '@/lib/supabase-admin'
import { getAuthenticatedUser } from '@/lib/academic-server'
import { COMPLETION_CODE_MAX_ATTEMPTS, normalizeCompletionCode } from '@/lib/completion-code'

const fail = (error: string, status: number) => NextResponse.json({ error }, { status })

/** 完了コードを照合して、本人の予約を「回答完了」にする */
export async function POST(request: Request) {
  try {
    const user = await getAuthenticatedUser(request)
    if (!user) return fail('ログインが必要です。ログインし直してください。', 401)

    const body = await request.json()
    const applicationId = String(body.applicationId ?? '')
    const code = normalizeCompletionCode(body.code)
    if (!applicationId || !code) return fail('完了コードを入力してください。', 400)

    const admin = getAdminClient()

    const { data: app } = await admin
      .from('applications')
      .select('id, experiment_id, applicant_id, applicant_email, status, applied_at')
      .eq('id', applicationId)
      .maybeSingle()

    const isOwn =
      // メールでの一致は、アカウント ID のない古い予約だけ
      app && (app.applicant_id ? app.applicant_id === user.id : Boolean(user.email && app.applicant_email === user.email))
    if (!app || !isOwn) return fail('回答枠が見つかりません。', 404)

    if (app.status !== '確定' && !app.status?.includes('回答中')) {
      return fail('この回答枠は、完了を記録できる状態ではありません。', 409)
    }

    const { data: exp } = await admin
      .from('experiments')
      .select('expiry_hours, is_long_term')
      .eq('id', app.experiment_id)
      .maybeSingle()
    if (!exp) return fail('募集が見つかりません。', 404)
    if (exp.is_long_term) return fail('継続実験の完了は、募集者が記録します。', 409)

    const expiryHours = exp.expiry_hours === null ? 24 : Number(exp.expiry_hours)
    if (expiryHours > 0 && Date.now() - new Date(app.applied_at).getTime() >= expiryHours * 3600_000) {
      return fail('回答の有効時間が過ぎています。', 409)
    }

    const { data: row, error: codeError } = await admin
      .from('experiment_completion_codes')
      .select('code')
      .eq('experiment_id', String(app.experiment_id))
      .maybeSingle()
    if (codeError) throw codeError
    if (!row) return fail('この募集には完了コードが設定されていません。画面を開き直してください。', 409)

    // 同時に送っても回数制限をすり抜けられないように、DB 側で先に数える
    const { data: attempts, error: countError } = await admin.rpc('bump_completion_attempt', {
      target_application_id: applicationId,
    })
    if (countError) throw countError
    const lockedMsg = '入力の上限回数を超えました。募集者に連絡して、完了を記録してもらってください。'
    if (Number(attempts) > COMPLETION_CODE_MAX_ATTEMPTS) return fail(lockedMsg, 429)

    if (normalizeCompletionCode(row.code) !== code) {
      const rest = COMPLETION_CODE_MAX_ATTEMPTS - Number(attempts)
      return rest > 0
        ? fail(`完了コードが正しくありません（残り${rest}回）。`, 400)
        : fail(lockedMsg, 429)
    }

    const update: Record<string, string> = { status: '回答完了' }
    const nameNative = String(body.nameNative ?? '').trim()
    const nameEnglish = String(body.nameEnglish ?? '').trim()
    if (nameNative) {
      update.applicant_name = nameNative
      update.applicant_name_native = nameNative
    }
    if (nameEnglish) update.applicant_name_english = nameEnglish

    // 処理中にキャンセル・期限切れになった予約は上書きしない
    const { data: updated, error: updateError } = await admin
      .from('applications')
      .update(update)
      .eq('id', app.id)
      .eq('status', app.status)
      .select('id')
    if (updateError) throw updateError
    if (!updated?.length) return fail('回答枠の状態が変わりました。画面を開き直してください。', 409)

    return NextResponse.json({ success: true })
  } catch (error: any) {
    if (error instanceof AdminConfigError) {
      console.error('complete config error:', error.message)
      return fail('現在この機能をご利用いただけません。', 503)
    }
    console.error('complete error:', error)
    return fail('回答完了の記録に失敗しました。もう一度お試しください。', 500)
  }
}
