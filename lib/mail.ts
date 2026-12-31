/**
 * サーバー専用のメール送信（API ルートからのみ import する）。
 * MAIL_PROVIDER が smtp なら Gmail などの SMTP、resend なら Resend で送る。
 */
import nodemailer from 'nodemailer'

type MailProvider = 'smtp' | 'resend'

function resolveProvider(): MailProvider | null {
  const explicit = (process.env.MAIL_PROVIDER || '').toLowerCase()
  if (explicit === 'smtp' || explicit === 'resend') {
    if (explicit === 'smtp' && process.env.SMTP_USER && process.env.SMTP_PASSWORD) return 'smtp'
    if (explicit === 'resend' && process.env.RESEND_API_KEY) return 'resend'
    return null
  }
  // 未指定なら、設定されているほうを使う
  if (process.env.RESEND_API_KEY) return 'resend'
  if (process.env.SMTP_USER && process.env.SMTP_PASSWORD) return 'smtp'
  return null
}

export function isMailConfigured(): boolean {
  return resolveProvider() !== null
}

function mailFrom(provider: MailProvider): string {
  if (process.env.MAIL_FROM) return process.env.MAIL_FROM
  return provider === 'smtp'
    ? `CoLabo 認証 <${process.env.SMTP_USER}>`
    : 'CoLabo 認証事務局 <onboarding@resend.dev>' // Resend の検証前は登録者本人にしか届かない
}

/** Resend が送信を断ったとき。name は Resend のエラー種別（daily_quota_exceeded など） */
export class ResendError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    detail: string
  ) {
    super(`Resend error ${status} ${code}: ${detail}`)
  }
}

export type Mail = { subject: string; text: string; html: string }

export const escapeHtml = (s: string) =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')

/** 1人に1通送る。失敗したら例外を投げる */
export async function sendMail(to: string, mail: Mail): Promise<void> {
  const provider = resolveProvider()
  if (!provider) throw new Error('メール送信が設定されていません。')
  const from = mailFrom(provider)

  if (provider === 'resend') {
    const res = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${process.env.RESEND_API_KEY}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ from, to, subject: mail.subject, html: mail.html, text: mail.text }),
    })
    if (!res.ok) {
      const detail = await res.text().catch(() => '')
      let name = ''
      try {
        name = String(JSON.parse(detail).name ?? '')
      } catch {}
      throw new ResendError(res.status, name, detail.slice(0, 200))
    }
    return
  }

  const port = Number(process.env.SMTP_PORT || 465)
  const transporter = nodemailer.createTransport({
    host: process.env.SMTP_HOST || 'smtp.gmail.com',
    port,
    secure: port === 465,
    auth: { user: process.env.SMTP_USER, pass: process.env.SMTP_PASSWORD },
  })
  await transporter.sendMail({ from, to, subject: mail.subject, text: mail.text, html: mail.html })
}
