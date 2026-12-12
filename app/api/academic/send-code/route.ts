import { NextResponse } from 'next/server'
import { randomInt } from 'node:crypto'
import { getAdminClient, AdminConfigError } from '@/lib/supabase-admin'
import {
  CODE_TTL_MS,
  RESEND_INTERVAL_MS,
  getAuthenticatedUser,
  hashCode,
  isMailConfigured,
  normalizeAcademicEmail,
  sendAcademicCodeMail,
} from '@/lib/academic-server'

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

    const cleanEmail = String(email).trim().toLowerCase()

    // 慶應および大学ドメインの判定
    let institutionName = '大学所属'
    if (cleanEmail.endsWith('@keio.jp') || cleanEmail.endsWith('@sfc.keio.ac.jp')) {
      institutionName = '慶應義塾大学'
    } else if (cleanEmail.includes('.ac.jp')) {
      institutionName = '大学・研究機関'
    } else {
      return NextResponse.json(
        { error: '慶應義塾大学（@keio.jp / @sfc.keio.ac.jp）または大学ドメイン（@*.ac.jp）のメールアドレスを入力してください。' },
        { status: 400 }
      )
    }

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

    // 再送は60秒に1回まで（有効期限から発行時刻を逆算）
    const { data: existing } = await admin
      .from('academic_verification_codes')
      .select('expires_at')
      .eq('user_id', user.id)
      .maybeSingle()
    if (existing?.expires_at) {
      const sentAt = new Date(existing.expires_at).getTime() - CODE_TTL_MS
      const waitMs = RESEND_INTERVAL_MS - (Date.now() - sentAt)
      if (waitMs > 0) {
        return NextResponse.json(
          { error: `再送信は少し時間をおいてからお試しください（あと${Math.ceil(waitMs / 1000)}秒）。` },
          { status: 429 }
        )
      }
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
      return NextResponse.json({ error: '認証コードの発行に失敗しました。' }, { status: 500 })
    }

    if (mailReady) {
      try {
        await sendAcademicCodeMail(cleanEmail, code, institutionName)
      } catch (mailErr) {
        console.error('Failed to send academic code mail:', mailErr)
        await admin.from('academic_verification_codes').delete().eq('user_id', user.id)
        return NextResponse.json(
          { error: '認証メールの送信に失敗しました。メールアドレスを確認して、もう一度お試しください。' },
          { status: 502 }
        )
      }
    }

    return NextResponse.json({
      success: true,
      institutionName,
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
