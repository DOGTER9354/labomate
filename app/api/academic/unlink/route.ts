import { NextResponse } from 'next/server'
import { getAdminClient, AdminConfigError } from '@/lib/supabase-admin'
import { getAuthenticatedUser } from '@/lib/academic-server'

/** 大学認証の解除。バッジ関連の列はブラウザから書き換えられないため、サーバー経由で行う。 */
export async function POST(request: Request) {
  try {
    const user = await getAuthenticatedUser(request)
    if (!user) {
      return NextResponse.json({ error: 'ログインが必要です。ログインし直してください。' }, { status: 401 })
    }

    const { error } = await getAdminClient()
      .from('user_profiles')
      .update({
        is_academic_verified: false,
        academic_email: null,
        academic_institution: null,
        updated_at: new Date().toISOString(),
      })
      .eq('id', user.id)

    if (error) {
      console.error('unlink error:', error)
      return NextResponse.json({ error: '認証の解除に失敗しました。' }, { status: 500 })
    }
    return NextResponse.json({ success: true })
  } catch (error: any) {
    if (error instanceof AdminConfigError) {
      return NextResponse.json({ error: '現在この操作をご利用いただけません。' }, { status: 503 })
    }
    console.error('unlink error:', error)
    return NextResponse.json({ error: '内部エラーが発生しました。' }, { status: 500 })
  }
}
