import type { Metadata } from 'next'

// プロフィールはリンクから見るもので、検索エンジンには載せない
export const metadata: Metadata = { robots: { index: false, follow: false } }

export default function PublicProfileLayout({ children }: { children: React.ReactNode }) {
  return children
}
