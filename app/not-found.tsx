import Link from 'next/link'

export default function NotFound() {
  return (
    <main className="min-h-dvh flex flex-col items-center justify-center gap-3 px-6 pb-20 text-center">
      <p className="text-4xl font-black text-muted-foreground">404</p>
      <h1 className="text-lg font-bold text-foreground">ページが見つかりません</h1>
      <p className="text-xs text-muted-foreground">URL が間違っているか、ページが移動した可能性があります。</p>
      <Link href="/" className="mt-2 rounded-lg bg-primary px-4 py-2 text-xs font-bold text-primary-foreground">
        ホームに戻る
      </Link>
    </main>
  )
}
