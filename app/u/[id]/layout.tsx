import type { Metadata } from 'next'
import { getAdminClient } from '@/lib/supabase-admin'
import { experimentImageUrl } from '@/lib/experiment-images'
import { fetchVisibleProfile } from '@/lib/public-profile'
import { SITE_URL } from '@/lib/site'

// プロフィールはリンクから見るもので、検索エンジンには載せない
const robots: Metadata['robots'] = { index: false, follow: false }

const BIO_LENGTH = 80

/** 自己紹介の冒頭。改行は詰める */
function bioSummary(bio: string): string {
  // 絵文字が途中で切れないように、文字単位で数える
  const chars = Array.from(bio.replace(/\s+/g, ' ').trim())
  return chars.length > BIO_LENGTH ? `${chars.slice(0, BIO_LENGTH).join('')}…` : chars.join('')
}

// SNS に貼ったときのプレビューは、公開範囲が「誰でも」のプロフィールだけ表示名・アイコン・自己紹介を出す。
// それ以外と読み込みに失敗した場合は何も足さず、layout.tsx の共通設定を使う。
export async function generateMetadata({
  params,
}: {
  params: Promise<{ id: string }>
}): Promise<Metadata> {
  const { id } = await params
  if (!/^[0-9a-f-]{36}$/i.test(id)) return { robots }

  try {
    // ログインなし向けの get_profile は公開範囲を返さないので、列を直接読む（サーバーのみ）
    const { data, error } = await getAdminClient()
      .from('public_profiles')
      .select('display_name, avatar_path, is_public, is_private, members_only')
      .eq('id', id)
      .maybeSingle()
    if (error) throw error
    if (!data?.display_name || !data.is_public || data.is_private || data.members_only) {
      return { robots }
    }

    const title = `${data.display_name} | CoLabo`
    // 自己紹介は、ログインなしの人に見える内容だけを使う
    const profile = await fetchVisibleProfile(id)
    const description =
      bioSummary(profile?.bio ?? '') || 'SFC発の被験者募集＆プロジェクトマッチングプラットフォーム'
    // 自分のフォルダの画像だけを使う
    const images = [
      data.avatar_path?.startsWith(`${id}/`)
        ? experimentImageUrl(data.avatar_path)
        : '/colabo-icon-512.png',
    ]

    // openGraph / twitter は丸ごと置き換わるので、共通の項目もここで指定する
    return {
      title,
      description,
      robots,
      openGraph: {
        title: data.display_name,
        description,
        url: `${SITE_URL}/u/${id}`,
        siteName: 'CoLabo',
        images,
        locale: 'ja_JP',
        type: 'profile',
      },
      twitter: { card: 'summary', title: data.display_name, description, images },
    }
  } catch (e) {
    console.warn('Failed to build profile metadata:', e)
    return { robots }
  }
}

export default function PublicProfileLayout({ children }: { children: React.ReactNode }) {
  return children
}
