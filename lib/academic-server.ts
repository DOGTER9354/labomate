/**
 * 大学メール認証のサーバー側ユーティリティ（API ルート専用）。
 */
import { createHmac, timingSafeEqual } from 'node:crypto'
import type { User } from '@supabase/supabase-js'
import { getAdminClient } from '@/lib/supabase-admin'
import { isKeioEmail } from '@/lib/academic-auth'
import { escapeHtml, sendMail } from '@/lib/mail'

export { isMailConfigured, ResendError } from '@/lib/mail'

export const CODE_TTL_MS = 15 * 60 * 1000
export const RESEND_INTERVAL_SEC = 60
export const MAX_ATTEMPTS = 5

/**
 * 大学メールアドレスを1件だけ受け付け、@ より後ろのドメインで判定する。
 * 文字列全体で判定すると `x.ac.jp@gmail.com` や `a@gmail.com,b@keio.jp` が通ってしまう。
 */
export function parseAcademicEmail(input: unknown): { email: string; institutionName: string } | null {
  const email = String(input ?? '').trim().toLowerCase()
  if (email.length > 254) return null
  const match = /^[a-z0-9._%+'-]+@((?:[a-z0-9-]+\.)+[a-z]{2,})$/.exec(email)
  if (!match) return null
  const domain = match[1]
  if (isKeioEmail(email)) return { email, institutionName: '慶應義塾大学' }
  if (domain.endsWith('.ac.jp')) return { email, institutionName: '大学・研究機関' }
  return null
}

/** 重複判定用に正規化：前後の空白除去・小文字化・`+タグ` の除去（Taro+x@keio.jp → taro@keio.jp） */
export function normalizeAcademicEmail(email: string): string {
  const clean = String(email).trim().toLowerCase()
  const at = clean.lastIndexOf('@')
  if (at < 0) return clean
  const local = clean.slice(0, at).split('+')[0]
  return `${local}@${clean.slice(at + 1)}`
}

/** Authorization: Bearer <access_token> からログイン中の本人を割り出す（ブラウザ送信の userId は信用しない） */
export async function getAuthenticatedUser(request: Request): Promise<User | null> {
  const header = request.headers.get('authorization') || ''
  const token = header.toLowerCase().startsWith('bearer ') ? header.slice(7).trim() : ''
  if (!token) return null
  const { data, error } = await getAdminClient().auth.getUser(token)
  if (error || !data?.user) {
    console.error('getAuthenticatedUser: トークン検証に失敗:', error?.message)
    return null
  }
  return data.user
}

/** コードは平文で保存せず、ユーザーごとの HMAC で保存する（表が漏れてもコードが分からない） */
export function hashCode(code: string, userId: string): string {
  const secret = process.env.SUPABASE_SERVICE_ROLE_KEY || ''
  return createHmac('sha256', secret).update(`${userId}:${code}`).digest('hex')
}

export function hashesMatch(a: string, b: string): boolean {
  const ba = Buffer.from(a)
  const bb = Buffer.from(b)
  return ba.length === bb.length && timingSafeEqual(ba, bb)
}

// ---------------------------------------------------------------- 認証コードのメール

function buildMail(code: string, institutionName: string) {
  const inst = escapeHtml(institutionName)
  return {
    subject: `【CoLabo】大学所属の確認コード: ${code}`,
    text:
      `CoLabo をご利用いただきありがとうございます。\n` +
      `以下の6桁の認証コードを入力して、${institutionName}の所属認証を完了してください。\n\n` +
      `認証コード: ${code}\n\n` +
      `※このコードの有効期限は15分間です。\n※心当たりのない場合は、このメールを破棄してください。\n`,
    html: `
      <div style="font-family: sans-serif; max-width: 500px; margin: 0 auto; padding: 24px; border: 1px solid #eaeaea; border-radius: 12px;">
        <h2 style="color: #111; margin-bottom: 8px;">大学・研究機関 所属確認</h2>
        <p style="color: #555; font-size: 14px; line-height: 1.5;">
          CoLabo をご利用いただきありがとうございます。<br />
          以下の6桁の認証コードを入力して、${inst}の所属認証を完了してください。
        </p>
        <div style="margin: 24px 0; padding: 16px; background-color: #f4f4f5; text-align: center; border-radius: 8px;">
          <span style="font-size: 32px; font-weight: bold; letter-spacing: 6px; color: #000;">${code}</span>
        </div>
        <p style="color: #888; font-size: 12px; margin-top: 24px;">
          ※このコードの有効期限は15分間です。<br />
          ※心当たりのない場合は、このメールを破棄してください。
        </p>
      </div>`,
  }
}

/** 認証コードのメールを送る。失敗したら例外を投げる（呼び出し側でコードを破棄してエラーを返す） */
export async function sendAcademicCodeMail(to: string, code: string, institutionName: string): Promise<void> {
  await sendMail(to, buildMail(code, institutionName))
}
