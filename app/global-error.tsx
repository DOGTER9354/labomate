'use client'

// ルートレイアウトごと壊れたときの画面。globals.css が効かないので、スタイルは直接書く
export default function GlobalError({ retry }: { error: Error & { digest?: string }; retry: () => void }) {
  return (
    <html lang="ja">
      <body style={{ fontFamily: 'sans-serif', textAlign: 'center', padding: '30vh 24px', colorScheme: 'light dark' }}>
        <title>エラー | CoLabo</title>
        <h1 style={{ fontSize: 18 }}>エラーが発生しました</h1>
        <p style={{ fontSize: 13 }}>時間をおいて、もう一度お試しください。</p>
        <button type="button" onClick={() => retry()} style={{ fontSize: 16, padding: '8px 16px', marginRight: 8 }}>
          もう一度試す
        </button>
        <a href="/" style={{ fontSize: 14 }}>
          ホームに戻る
        </a>
      </body>
    </html>
  )
}
