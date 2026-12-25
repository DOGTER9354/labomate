import { NextResponse } from 'next/server'
import { getAdminClient, AdminConfigError } from '@/lib/supabase-admin'
import { getAuthenticatedUser } from '@/lib/academic-server'
import { longFields, notifyDiscord } from '@/lib/discord'
import { INQUIRY_MESSAGE_MAX } from '@/lib/report'

const fail = (error: string, status: number) => NextResponse.json({ error }, { status })

export async function POST(request: Request) {
  try {
    // 送信者はログイン情報から決める（ブラウザが送る名前やメールは信用しない）
    const user = await getAuthenticatedUser(request)
    if (!user) return fail('ログインが必要です。ログインし直してください。', 401)

    const body = await request.json()
    const category = String(body.category ?? '').trim().slice(0, 50)
    const message = String(body.message ?? '').trim()
    if (!category || !message) return fail('必須項目が不足しています。', 400)
    if (message.length > INQUIRY_MESSAGE_MAX) {
      return fail(`お問い合わせ内容は${INQUIRY_MESSAGE_MAX}文字以内で入力してください。`, 400)
    }

    const admin = getAdminClient()
    const { data: profile } = await admin
      .from('user_profiles')
      .select('full_name, real_name_native, academic_email')
      .eq('id', user.id)
      .maybeSingle()
    const userName = profile?.real_name_native || profile?.full_name || '名前未登録'
    const userEmail = profile?.academic_email || user.email || ''

    const { data: result, error } = await admin.rpc('submit_inquiry', {
      p_user: user.id,
      p_name: userName,
      p_email: userEmail,
      p_category: category,
      p_message: message,
    })
    if (error) throw error
    if (result === 'cooldown') return fail('1分ほど待ってから、もう一度送信してください。', 429)
    if (result === 'daily_limit') {
      return fail('1日に送れる回数を超えました。時間をおいて送信してください。', 429)
    }

    await notifyDiscord(
      `📩 新規お問い合わせ: [${category}]`,
      category.includes('不具合') ? 0xe11d48 : 0x2563eb,
      [
        { name: '送信者名', value: userName, inline: true },
        { name: '返信用メール', value: `\`${userEmail}\``, inline: true },
        { name: '問い合わせ種別', value: category, inline: true },
        ...longFields('内容', message),
      ]
    )

    return NextResponse.json({ success: true })
  } catch (error: any) {
    if (error instanceof AdminConfigError) {
      console.error('contact config error:', error.message)
      return fail('現在この機能をご利用いただけません。', 503)
    }
    console.error('Contact API Error:', error)
    return fail('送信に失敗しました。時間をおいてもう一度お試しください。', 500)
  }
}
