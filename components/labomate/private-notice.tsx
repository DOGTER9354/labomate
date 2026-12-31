import Link from 'next/link'
import { Lock } from 'lucide-react'

/** 本人にだけ出す、非公開中の案内 */
export function PrivateNotice() {
  return (
    <div className="flex items-start gap-2 rounded-xl border border-amber-500/30 bg-amber-500/10 p-3 text-xs">
      <Lock className="mt-0.5 size-3.5 shrink-0" aria-hidden="true" />
      <p>
        <span className="font-bold">プロフィールは非公開中です。</span>
        ログインした人に、表示名とアイコンだけが表示されます。
        <Link href="/settings/privacy" className="ml-1 font-bold text-primary underline">
          設定を変える
        </Link>
      </p>
    </div>
  )
}
