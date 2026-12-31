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
  showBio: boolean
  showLab: boolean
  showInterests: boolean
  showPostings: boolean
}

export const EMPTY_PUBLIC_PROFILE: PublicProfile = {
  displayName: '',
  bio: '',
  labName: '',
  interests: [],
  avatarPath: null,
  isPublic: false,
  showBio: true,
  showLab: true,
  showInterests: true,
  showPostings: true,
}

/** 本人の行（編集用）。行がなければ null。他の人の表示には fetchVisibleProfile を使う */
export async function fetchPublicProfile(userId: string): Promise<PublicProfile | null> {
  const { data, error } = await supabase
    .from('public_profiles')
    .select(
      'display_name, bio, lab_name, interests, avatar_path, is_public, show_bio, show_lab, show_interests, show_postings'
    )
    .eq('id', userId)
    .maybeSingle()
  if (error) throw error
  return data ? toProfile(userId, data) : null
}

/** 他の人から見えるプロフィール。ログインしていない・非公開なら null。隠した項目は空で返る */
export async function fetchVisibleProfile(userId: string): Promise<PublicProfile | null> {
  const { data, error } = await supabase.rpc('get_profile', { p_id: userId })
  if (error) throw error
  return data ? toProfile(userId, data) : null
}

function toProfile(userId: string, data: any): PublicProfile {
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
    showBio: data.show_bio !== false,
    showLab: data.show_lab !== false,
    showInterests: data.show_interests !== false,
    showPostings: data.show_postings !== false,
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
    show_bio: profile.showBio,
    show_lab: profile.showLab,
    show_interests: profile.showInterests,
    show_postings: profile.showPostings,
    updated_at: new Date().toISOString(),
  })
  if (error) throw error
}
