import { ShieldCheck } from 'lucide-react'

/** 大学メール認証をした人の募集とプロフィールに付けるバッジ */
export function VerifiedBadge({ institution }: { institution: string }) {
  return (
    <span className="inline-flex items-center gap-1 rounded-full bg-blue-600 px-2 py-0.5 text-[10px] font-bold text-white">
      <ShieldCheck className="size-3" aria-hidden="true" />
      {institution === '大学・研究機関' ? '大学認証済み' : `${institution} 認証済み`}
    </span>
  )
}
