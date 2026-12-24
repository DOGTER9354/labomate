// 公開プロフィール（public_profiles テーブル）。
// user_profiles には本名や身体情報があるので、他の人に見せる項目はこのテーブルだけに入れる。
import { supabase } from '@/lib/supabase'

export const MAX_DISPLAY_NAME = 30
export const MAX_BIO = 300
export const MAX_LAB_NAME = 60
export const MAX_INTERESTS = 5
export const MAX_INTEREST_LENGTH = 20
export const AVATAR_MAX_EDGE = 400

export interface PublicProfile {
  displayName: string
  bio: string
  labName: string
  interests: string[]
  avatarPath: string | null
  isPublic: boolean
}

export const EMPTY_PUBLIC_PROFILE: PublicProfile = {
  displayName: '',
  bio: '',
  labName: '',
  interests: [],
  avatarPath: null,
  isPublic: false,
}

/** 行がなければ null。非公開の行は本人にしか返らない（RLS） */
export async function fetchPublicProfile(userId: string): Promise<PublicProfile | null> {
  const { data, error } = await supabase
    .from('public_profiles')
    .select('display_name, bio, lab_name, interests, avatar_path, is_public')
    .eq('id', userId)
    .maybeSingle()
  if (error) throw error
  if (!data) return null
  return {
    displayName: data.display_name || '',
    bio: data.bio || '',
    labName: data.lab_name || '',
    interests: Array.isArray(data.interests) ? data.interests : [],
    // 自分のフォルダの画像だけを表示する
    avatarPath:
      typeof data.avatar_path === 'string' && data.avatar_path.startsWith(`${userId}/`)
        ? data.avatar_path
        : null,
    isPublic: Boolean(data.is_public),
  }
}

export async function savePublicProfile(userId: string, profile: PublicProfile): Promise<void> {
  const { error } = await supabase.from('public_profiles').upsert({
    id: userId,
    display_name: profile.displayName.trim(),
    bio: profile.bio.trim(),
    lab_name: profile.labName.trim(),
    interests: profile.interests,
    avatar_path: profile.avatarPath,
    is_public: profile.isPublic,
    updated_at: new Date().toISOString(),
  })
  if (error) throw error
}
