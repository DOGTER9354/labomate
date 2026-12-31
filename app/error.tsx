'use client'

import { useEffect } from 'react'

export default function ErrorPage({
  error,
  retry,
}: {
  error: Error & { digest?: string }
  retry: () => void
}) {
  useEffect(() => {
    console.error(error)
  }, [error])

  return (
    <main className="min-h-dvh flex flex-col items-center justify-center gap-3 px-6 pb-20 text-center">
      <h1 className="text-lg font-bold text-foreground">エラーが発生しました</h1>
      <p className="text-xs text-muted-foreground">時間をおいて、もう一度お試しください。</p>
      <div className="mt-2 flex gap-2">
        <button
          type="button"
          onClick={() => retry()}
          className="rounded-lg bg-primary px-4 py-2 text-xs font-bold text-primary-foreground"
        >
          もう一度試す
        </button>
        {/* 壊れた状態を引き継がないように、ページごと読み込み直す */}
        <a href="/" className="rounded-lg border px-4 py-2 text-xs font-bold text-foreground">
          ホームに戻る
        </a>
      </div>
    </main>
  )
}
