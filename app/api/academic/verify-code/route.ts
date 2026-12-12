import { NextResponse } from 'next/server'
import { getAdminClient, AdminConfigError } from '@/lib/supabase-admin'
import {
  MAX_ATTEMPTS,
  getAuthenticatedUser,
  hashCode,
  hashesMatch,
  normalizeAcademicEmail,
} from '@/lib/academic-server'

const INVALID_MSG = '認証コードが正しくないか、有効期限が切れています。'

export async function POST(request: Request) {
  try {
    const user = await getAuthenticatedUser(request)
    if (!user) {
      return NextResponse.json({ error: 'ログインが必要です。ログインし直してください。' }, { status: 401 })
    }

    const { code } = await request.json()
    const cleanCode = String(code ?? '').trim()
    if (!/^\d{6}$/.test(cleanCode)) {
      return NextResponse.json({ error: '6桁の認証コードを入力してください。' }, { status: 400 })
    }

    const admin = getAdminClient()

    const { data: row } = await admin
      .from('academic_verification_codes')
      .select('*')
      .eq('user_id', user.id)
      .maybeSingle()

    if (!row) {
      return NextResponse.json({ error: INVALID_MSG }, { status: 400 })
    }

    if (new Date(row.expires_at).getTime() < Date.now()) {
      await admin.from('academic_verification_codes').delete().eq('id', row.id)
      return NextResponse.json(
        { error: '認証コードの有効期限（15分）が切れています。再送信してください。' },
        { status: 400 }
      )
    }

    const attempts = Number(row.attempts) || 0
    if (attempts >= MAX_ATTEMPTS) {
      await admin.from('academic_verification_codes').delete().eq('id', row.id)
      return NextResponse.json(
        { error: '入力の上限回数を超えたため、コードを無効にしました。コードを再送信してください。' },
        { status: 429 }
      )
    }

    if (!hashesMatch(hashCode(cleanCode, user.id), String(row.code))) {
      const nextAttempts = attempts + 1
      if (nextAttempts >= MAX_ATTEMPTS) {
        await admin.from('academic_verification_codes').delete().eq('id', row.id)
        return NextResponse.json(
          { error: '入力の上限回数を超えたため、コードを無効にしました。コードを再送信してください。' },
          { status: 429 }
        )
      }
      await admin.from('academic_verification_codes').update({ attempts: nextAttempts }).eq('id', row.id)
      return NextResponse.json(
        { error: `認証コードが正しくありません（残り${MAX_ATTEMPTS - nextAttempts}回）。` },
        { status: 400 }
      )
    }

    // バッジの付与はサーバー（service_role）だけが行う
    const academicEmail = normalizeAcademicEmail(row.email)
    const { error: upsertError } = await admin.from('user_profiles').upsert(
      {
        id: user.id,
        email: user.email ?? null,
        is_academic_verified: true,
        academic_email: academicEmail,
        academic_institution: row.institution_name,
        updated_at: new Date().toISOString(),
      },
      { onConflict: 'id' }
    )

    if (upsertError) {
      console.error('verify-code upsert error:', upsertError)
      return NextResponse.json({ error: '認証結果の保存に失敗しました。もう一度お試しください。' }, { status: 500 })
    }

    await admin.from('academic_verification_codes').delete().eq('id', row.id)

    return NextResponse.json({
      success: true,
      academicEmail,
      institutionName: row.institution_name,
    })
  } catch (error: any) {
    if (error instanceof AdminConfigError) {
      console.error('verify-code config error:', error.message)
      return NextResponse.json({ error: '現在メール認証をご利用いただけません。' }, { status: 503 })
    }
    console.error('verify-code error:', error)
    return NextResponse.json({ error: '検証中にエラーが発生しました。' }, { status: 500 })
  }
}
