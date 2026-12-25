import { NextResponse } from 'next/server'
import { randomInt } from 'node:crypto'
import { getAdminClient, AdminConfigError } from '@/lib/supabase-admin'
import {
  CODE_TTL_MS,
  RESEND_INTERVAL_SEC,
  ResendError,
  getAuthenticatedUser,
  hashCode,
  isMailConfigured,
  normalizeAcademicEmail,
  parseAcademicEmail,
  sendAcademicCodeMail,
} from '@/lib/academic-server'

// Resend が断った理由ごとの表示
function mailErrorResponse(error: unknown) {
  if (error instanceof ResendError && error.status === 429) {
    const message =
      error.code === 'daily_quota_exceeded'
        ? '本日のメール送信数が上限に達しました。日本時間の午前9時以降にもう一度お試しください。'
        : error.code === 'monthly_quota_exceeded'
          ? '今月のメール送信数が上限に達しました。お手数ですが、運営にお問い合わせください。'
          : 'アクセスが集中しています。少し待ってから、もう一度お試しください。'
    return NextResponse.json({ error: message }, { status: 429 })
  }
  return NextResponse.json(
    { error: '認証メールの送信に失敗しました。メールアドレスを確認して、もう一度お試しください。' },
    { status: 502 }
  )
}

export async function POST(request: Request) {
  try {
    const user = await getAuthenticatedUser(request)
    if (!user) {
      return NextResponse.json({ error: 'ログインが必要です。ログインし直してください。' }, { status: 401 })
    }

    const { email } = await request.json()
    if (!email) {
      return NextResponse.json({ error: 'メールアドレスは必須です。' }, { status: 400 })
    }

    const parsed = parseAcademicEmail(email)
    if (!parsed) {
      return NextResponse.json(
        { error: '慶應義塾大学（@keio.jp / @sfc.keio.ac.jp）または大学ドメイン（@*.ac.jp）のメールアドレスを入力してください。' },
        { status: 400 }
      )
    }
    const { email: cleanEmail, institutionName } = parsed

    const isProduction = process.env.NODE_ENV === 'production'
    const mailReady = isMailConfigured()

    // 本番でメール送信が未設定なら、コードを発行しない（画面にコードを出して通すことは絶対にしない）
    if (!mailReady && isProduction) {
      console.error('send-code: メール送信が未設定のため、認証コードを発行できません。')
      return NextResponse.json(
        { error: '現在メール認証をご利用いただけません。しばらくしてからお試しください。' },
        { status: 503 }
      )
    }

    const admin = getAdminClient()

    // 送信枠の確保（同じユーザー・同じアドレスは60秒に1回、1人24時間で5通まで）
    const { data: slot, error: slotError } = await admin.rpc('reserve_academic_mail', {
      p_user: user.id,
      p_email: normalizeAcademicEmail(cleanEmail),
    })
    if (slotError || !slot) {
      console.error('send-code: 送信枠の確認に失敗:', slotError)
      return NextResponse.json({ error: '現在メール認証をご利用いただけません。' }, { status: 503 })
    }
    if (!slot.ok) {
      const error =
        slot.reason === 'daily_limit'
          ? '認証コードの送信は24時間で5通までです。時間をおいてからお試しください。'
          : `再送信は少し時間をおいてからお試しください（あと${slot.wait_seconds}秒）。`
      return NextResponse.json(
        { error, retryAfter: slot.reason === 'cooldown' ? slot.wait_seconds : undefined },
        { status: 429 }
      )
    }
    // 送れなかったときは枠を返す
    const releaseSlot = async () => {
      const { error } = await admin.from('academic_mail_log').delete().eq('id', slot.log_id)
      if (error) console.error('send-code: 送信枠を返せませんでした:', error)
    }

    // 6桁のコードを暗号論的乱数で生成し、ハッシュで保存
    const code = String(randomInt(100000, 1000000))
    const expiresAt = new Date(Date.now() + CODE_TTL_MS).toISOString()

    await admin.from('academic_verification_codes').delete().eq('user_id', user.id)
    const { error: insertError } = await admin.from('academic_verification_codes').insert({
      user_id: user.id,
      email: cleanEmail,
      code: hashCode(code, user.id),
      institution_name: institutionName,
      expires_at: expiresAt,
      attempts: 0,
    })
    if (insertError) {
      console.error('Failed to store code:', insertError)
      await releaseSlot()
      return NextResponse.json({ error: '認証コードの発行に失敗しました。' }, { status: 500 })
    }

    if (mailReady) {
      try {
        await sendAcademicCodeMail(cleanEmail, code, institutionName)
      } catch (mailErr) {
        console.error('Failed to send academic code mail:', mailErr)
        await admin.from('academic_verification_codes').delete().eq('user_id', user.id)
        await releaseSlot()
        return mailErrorResponse(mailErr)
      }
    }

    return NextResponse.json({
      success: true,
      institutionName,
      retryAfter: RESEND_INTERVAL_SEC,
      // ローカル開発のときだけ返す（本番では絶対に返さない）
      // テスト用コードは「開発環境かつメール送信が未設定」のときだけ返す（実際にメールを送った場合は返さない）
      devCode: !isProduction && !mailReady ? code : undefined,
    })
  } catch (error: any) {
    if (error instanceof AdminConfigError) {
      console.error('send-code config error:', error.message)
      return NextResponse.json({ error: '現在メール認証をご利用いただけません。' }, { status: 503 })
    }
    console.error('send-code error:', error)
    return NextResponse.json({ error: '内部エラーが発生しました。' }, { status: 500 })
  }
}
