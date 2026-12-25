import Link from 'next/link'
import { ArrowLeft } from 'lucide-react'

export const SUPPORT_EMAIL = 'colabo.support@gmail.com'

export type LegalSection = {
  title: string
  body?: string[]
  items?: string[]
}

// 利用規約・プライバシーポリシーの共通レイアウト
export function LegalPage({
  title,
  intro,
  sections,
}: {
  title: string
  intro: string
  sections: LegalSection[]
}) {
  return (
    <div className="min-h-dvh bg-background text-foreground pb-24">
      <main className="mx-auto max-w-2xl px-4 py-6 sm:px-8 space-y-6">
        <Link
          href="/"
          className="inline-flex items-center gap-1.5 text-xs font-medium text-muted-foreground hover:text-foreground"
        >
          <ArrowLeft className="size-4" />
          <span>ホームに戻る</span>
        </Link>
        <header className="space-y-2">
          <h1 className="text-xl font-bold">{title}</h1>
          <p className="text-xs text-muted-foreground">制定日：2026年12月24日　改定日：2026年12月26日　CoLabo 運営チーム</p>
          <p className="text-sm leading-relaxed">{intro}</p>
        </header>
        {sections.map((section) => (
          <section key={section.title} className="space-y-2">
            <h2 className="text-sm font-bold">{section.title}</h2>
            {section.body?.map((text) => (
              <p key={text} className="text-sm leading-relaxed">
                {text}
              </p>
            ))}
            {section.items && (
              <ul className="list-disc space-y-1 pl-5 text-sm leading-relaxed">
                {section.items.map((text) => (
                  <li key={text}>{text}</li>
                ))}
              </ul>
            )}
          </section>
        ))}
        <p className="border-t pt-4 text-sm">
          お問い合わせ：
          <a href={`mailto:${SUPPORT_EMAIL}`} className="text-primary underline">
            {SUPPORT_EMAIL}
          </a>
        </p>
        <p className="flex gap-4 text-xs">
          <Link href="/terms" className="text-primary underline">
            利用規約
          </Link>
          <Link href="/privacy" className="text-primary underline">
            プライバシーポリシー
          </Link>
        </p>
      </main>
    </div>
  )
}
