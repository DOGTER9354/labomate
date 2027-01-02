import type { Metadata } from 'next'
import Link from 'next/link'
import { ChevronDown } from 'lucide-react'
import { BackLink } from '@/components/labomate/back-link'
import { SUPPORT_EMAIL } from '@/components/labomate/legal-page'

export const metadata: Metadata = {
  title: '使い方ガイド | CoLabo',
  description: 'CoLabo で実験の参加者を募集する方法と、参加する方法',
}

// short は目次に出す短い見出し
type Step = { title: string; short?: string; items: string[] }

// 画面のボタン名や動きを変えたら、ここも直す
const PARTICIPANT_STEPS: Step[] = [
  {
    title: '募集を探す',
    items: [
      '「探す」で、キーワードや条件から募集を探します。ログインしなくても見られます。',
      '募集を開いて、内容、場所、謝礼、参加条件を確認します。',
    ],
  },
  {
    title: '予約・回答する',
    items: [
      '対面：日時枠を選び、必要な項目を確認して「応募を確定する」を押します。',
      'オンライン（単発）：回答枠を確保してフォームに回答し、最後に表示される完了コードを CoLabo に入力します。回答期限を過ぎると枠は取り消されます。',
      '継続実験：「継続実験に参加登録する」を押すと、参加者限定の案内が表示されます。',
      '予約完了の画面から、Google カレンダーに予定を追加できます。',
    ],
  },
  {
    title: '予約を確認・キャンセルする',
    items: [
      'ホームの予約一覧で、これからの予定を確認できます。',
      '行けなくなった場合は、予約一覧の「キャンセル」（オンラインは「辞退」）を早めに押してください。',
    ],
  },
]

const ORGANIZER_STEPS: Step[] = [
  {
    title: 'ログインして、大学メールを認証する',
    short: '大学メールを認証する',
    items: [
      'Google アカウント、またはメールアドレスとパスワードでログインします。',
      '「マイページ」の「プロフィール」にある「バッジ」で「大学メールを認証する」を押し、大学のメールアドレスに届く6桁のコードを入力します。',
      '認証しなくても募集できますが、募集に認証バッジが付かず、投稿は1日3件までです。',
    ],
  },
  {
    title: '募集を作る',
    items: [
      '下の「募集」を開き、「新しい実験を募集する」を押します。',
      '① 形式：対面かオンライン、単発か継続を選びます。',
      '② 内容：タイトル、研究室名、カテゴリ（1〜3つ）、概要、画像を入れます。',
      '③ 日時・場所・人数：対面は場所と所要時間を決めてから、日時枠を追加します。オンラインは回答URLなどを入れます。',
      '④ 謝礼：種類を選びます。オンラインは今は「謝礼なし」だけです。',
      '⑤ 公開範囲・参加条件：本名が必要かを必ず選びます。限定公開や参加に必要なバッジもここで指定できます。',
      '途中で閉じるときに下書きを保存すると、あとで続きから作れます。',
    ],
  },
  {
    title: '（単発のオンライン回答だけ）完了コードをフォームに貼る',
    short: '完了コードを貼る（単発オンライン）',
    items: [
      '募集の作成画面に出る6文字の完了コードの「コピー」を押します。',
      'Google フォームの「設定」→「プレゼンテーション」→「確認メッセージ」に貼り付けます。',
      '参加者は、回答後に表示されるこのコードを入力すると「回答完了」になります。',
    ],
  },
  {
    title: 'リンクを共有する',
    items: [
      '公開後の画面、または「募集」の一覧から募集のリンクをコピーして、LINE や SNS に貼ります。',
      '限定公開の募集は一覧に出ません。リンクを知っている人だけが見られます。',
    ],
  },
  {
    title: '参加者を管理する',
    items: [
      '「募集」の一覧の「名簿・枠確認」で、応募した人を確認します。',
      '出席・欠席（オンラインは提出状況）を選んだら、「変更を保存」を押します。',
      'メモを残したり、「CSV出力」で名簿を書き出したりできます。',
      '内容を直すときは「編集」、募集をやめるときは取り下げのボタンを押します。',
    ],
  },
]

const FAQ: { q: string; a: string }[] = [
  {
    q: '慶應限定の募集に参加できません',
    a: '「マイページ」の「プロフィール」にある「バッジ」で、慶應のメール（@keio.jp など）を認証してください。ログインに使うメールとは別に認証が必要です。',
  },
  {
    q: '日時枠を削除できません',
    a: '予約がある枠は削除できません。都合が悪くなった場合は、時刻を変更するか、名簿から予約を取り消してください。',
  },
  {
    q: '募集を変更したら、参加者に知らせは届きますか？',
    a: '日時の変更、募集者による予約の取り消し、募集の取り下げはメールで知らせます。場所の変更は自動では届かないので、参加者に直接連絡してください。',
  },
  {
    q: '本名は必要ですか？',
    a: '募集によります。本名が必要な募集では、理由を表示したうえで予約のときに入力します。',
  },
  {
    q: 'パスワードを忘れました',
    a: 'ログイン画面の「パスワードを忘れた場合」から、再設定のメールを送れます。Google で登録した人は「Google アカウントで続ける」を使ってください。',
  },
  {
    q: '不適切な募集を見つけました',
    a: 'ログインして、募集の詳細画面から通報してください。',
  },
]

const SECTIONS = [
  { id: 'participant', title: '参加する人へ', steps: PARTICIPANT_STEPS },
  { id: 'organizer', title: '募集する人へ', steps: ORGANIZER_STEPS },
]

function Steps({ id, steps }: { id: string; steps: Step[] }) {
  return (
    <ol className="space-y-3">
      {steps.map((step, index) => (
        <li key={step.title} id={`${id}-${index + 1}`} className="scroll-mt-4 rounded-2xl border bg-card p-4 space-y-2">
          <h3 className="flex items-start gap-2 text-sm font-bold">
            <span className="flex size-5 shrink-0 items-center justify-center rounded-full bg-primary text-[11px] text-primary-foreground">
              {index + 1}
            </span>
            {step.title}
          </h3>
          <ul className="list-disc space-y-1 pl-5 text-sm leading-relaxed text-muted-foreground">
            {step.items.map((item) => (
              <li key={item}>{item}</li>
            ))}
          </ul>
        </li>
      ))}
    </ol>
  )
}

function BackToContents() {
  return (
    <p className="text-right">
      <a href="#contents" className="text-xs text-primary underline">
        目次へ戻る
      </a>
    </p>
  )
}

export default function GuidePage() {
  return (
    <div className="min-h-dvh bg-background text-foreground pb-24">
      <main className="mx-auto max-w-2xl px-4 py-6 sm:px-8 space-y-6">
        <BackLink className="inline-flex items-center gap-1.5 text-xs font-medium text-muted-foreground hover:text-foreground" />
        <header className="space-y-2">
          <h1 className="text-xl font-bold">CoLabo の使い方</h1>
          <p className="text-sm leading-relaxed">
            CoLabo は、実験や調査の参加者募集と参加をまとめて行えるサービスです。
          </p>
        </header>

        <nav id="contents" aria-label="目次" className="scroll-mt-4 rounded-2xl border bg-card p-4 space-y-3">
          <h2 className="text-sm font-bold">目次</h2>
          {SECTIONS.map((section) => (
            <div key={section.id} className="space-y-1">
              <a href={`#${section.id}`} className="block py-1 text-sm font-bold hover:text-primary">
                {section.title}
              </a>
              <ol className="pl-3">
                {section.steps.map((step, index) => (
                  <li key={step.title}>
                    <a
                      href={`#${section.id}-${index + 1}`}
                      className="block py-1.5 text-sm text-muted-foreground hover:text-primary"
                    >
                      {index + 1}. {step.short ?? step.title}
                    </a>
                  </li>
                ))}
              </ol>
            </div>
          ))}
          <a href="#faq" className="block py-1 text-sm font-bold hover:text-primary">
            よくある質問
          </a>
        </nav>

        {SECTIONS.map((section) => (
          <section key={section.id} id={section.id} className="scroll-mt-4 space-y-3">
            <h2 className="text-base font-bold">{section.title}</h2>
            <Steps id={section.id} steps={section.steps} />
            <BackToContents />
          </section>
        ))}

        <section id="faq" className="scroll-mt-4 space-y-2">
          <h2 className="text-base font-bold">よくある質問</h2>
          {FAQ.map((item) => (
            <details key={item.q} className="group rounded-xl border bg-card p-3">
              <summary className="flex cursor-pointer list-none items-center justify-between gap-2 text-sm font-bold">
                {item.q}
                <ChevronDown className="size-4 shrink-0 transition-transform group-open:rotate-180" />
              </summary>
              <p className="pt-2 text-sm leading-relaxed text-muted-foreground">{item.a}</p>
            </details>
          ))}
          <BackToContents />
        </section>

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
