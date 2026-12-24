// フォロー（follows テーブル）。自分がフォローしている行だけが読み書きできる。
// フォロワーは本人だけが RPC で取る。名前が出るのはプロフィールを公開している人だけ。
import { supabase } from '@/lib/supabase'

export interface FollowedUser {
  id: string
  displayName: string
  labName: string
  avatarPath: string | null
}

/** フォロー中のうち、プロフィールを公開している人（非公開に戻した人は含めない） */
export async function fetchFollowing(userId: string): Promise<FollowedUser[]> {
  const { data: follows, error } = await supabase
    .from('follows')
    .select('followee_id')
    .eq('follower_id', userId)
    .order('created_at', { ascending: false })
  if (error) throw error
  const ids: string[] = (follows || []).map((row: any) => row.followee_id)
  if (ids.length === 0) return []

  const { data: profiles, error: profileError } = await supabase
    .from('public_profiles')
    .select('id, display_name, lab_name, avatar_path')
    .in('id', ids)
    .eq('is_public', true)
  if (profileError) throw profileError
  const byId = new Map((profiles || []).map((row: any) => [row.id, row]))

  return ids.flatMap((id) => {
    const row: any = byId.get(id)
    return row ? [toFollowedUser(row)] : []
  })
}

function toFollowedUser(row: any): FollowedUser {
  return {
    id: row.id,
    displayName: row.display_name || '',
    labName: row.lab_name || '',
    avatarPath:
      typeof row.avatar_path === 'string' && row.avatar_path.startsWith(`${row.id}/`)
        ? row.avatar_path
        : null,
  }
}

/** ログイン中の本人のフォロワー。named は公開中の人だけ、total は非公開の人も含む人数 */
export async function fetchMyFollowers(): Promise<{ named: FollowedUser[]; total: number }> {
  const [{ data, error }, total] = await Promise.all([
    supabase.rpc('my_followers'),
    fetchMyFollowerCount(),
  ])
  if (error) throw error
  const named = ((data as any[]) || []).map(toFollowedUser)
  return { named, total: Math.max(total ?? 0, named.length) }
}

export async function isFollowing(userId: string, targetId: string): Promise<boolean> {
  const { data, error } = await supabase
    .from('follows')
    .select('followee_id')
    .eq('follower_id', userId)
    .eq('followee_id', targetId)
    .maybeSingle()
  if (error) throw error
  return Boolean(data)
}

export async function follow(userId: string, targetId: string): Promise<void> {
  const { error } = await supabase
    .from('follows')
    .insert({ follower_id: userId, followee_id: targetId })
  // 23505 = すでにフォロー済み（別の端末で押した場合など）
  if (error && error.code !== '23505') throw error
}

export async function unfollow(userId: string, targetId: string): Promise<void> {
  const { error } = await supabase
    .from('follows')
    .delete()
    .eq('follower_id', userId)
    .eq('followee_id', targetId)
  if (error) throw error
}

/** ログイン中の本人のフォロワー数。取得できなければ null */
export async function fetchMyFollowerCount(): Promise<number | null> {
  const { data, error } = await supabase.rpc('my_follower_count')
  if (error) return null
  return Number(data) || 0
}
