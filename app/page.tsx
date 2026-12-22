import type { Metadata } from 'next'
import { Dashboard } from '@/components/labomate/dashboard'
import { supabase } from '@/lib/supabase'
import { resolveImagePaths } from '@/lib/experiments'
import { experimentImageUrl } from '@/lib/experiment-images'

// 共有リンク（?exp=<id>）のプレビュー画像を、募集の表紙にする。
// 画像が無いときは何も返さず、layout.tsx の共通設定（CoLabo アイコン）を使う。
export async function generateMetadata({
  searchParams,
}: {
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>
}): Promise<Metadata> {
  const { exp } = await searchParams
  if (typeof exp !== 'string' || !exp) return {}

  const { data } = await supabase.from('experiments').select('*').eq('id', exp).maybeSingle()
  const cover = resolveImagePaths(data?.image_paths)[0]
  if (!data || !cover) return {}

  const title = `${data.title} | CoLabo`
  const description = '慶應義塾大学SFCのための被験者募集＆プロジェクトマッチングプラットフォーム'
  const images = [experimentImageUrl(cover)]

  // openGraph / twitter は丸ごと置き換わるので、共通の項目もここで指定する
  return {
    openGraph: {
      title,
      description,
      url: `https://labomate.vercel.app/?exp=${encodeURIComponent(exp)}`,
      siteName: 'CoLabo',
      images,
      locale: 'ja_JP',
      type: 'website',
    },
    twitter: { card: 'summary_large_image', title, description, images },
  }
}

export default function Page() {
  return <Dashboard />
}
