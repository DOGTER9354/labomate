// 公開プロフィール（public_profiles テーブル）。
// user_profiles には本名や身体情報があるので、他の人に見せる項目はこのテーブルだけに入れる。
import { supabase } from '@/lib/supabase'

export const MAX_DISPLAY_NAME = 30
export const MAX_BIO = 300
export const MAX_LAB_NAME = 60
export const MAX_INTERESTS = 5
export const MAX_INTEREST_LENGTH = 20
export const AVATAR_MAX_EDGE = 400
export const HEADER_MAX_EDGE = 1600

export interface PublicProfile {
  displayName: string
  bio: string
  labName: string
  /** 学年・立場（lib/standing.ts の値）。未選択は null */
  standing: string | null
  standingUpdatedAt: string | null
  interests: string[]
  avatarPath: string | null
  headerPath: string | null
  isPublic: boolean
  /** 募集一覧とバッジを出すか（非公開なら出さない） */
  showPostings: boolean
  showBadge: boolean
  /** 表示名とアイコン以外をまとめて隠す */
  isPrivate: boolean
  /** ログインした人だけに見せる（ログインなしには出さない） */
  membersOnly: boolean
  /** ログインすれば詳しく見られる（get_profile で読んだときだけ入る） */
  loginRequired: boolean
  /** 認証先の大学名。get_profile で読んだときだけ入る */
  institution: string | null
}

export const EMPTY_PUBLIC_PROFILE: PublicProfile = {
  displayName: '',
  bio: '',
  labName: '',
  standing: null,
  standingUpdatedAt: null,
  interests: [],
  avatarPath: null,
  headerPath: null,
  isPublic: false,
  showPostings: true,
  showBadge: true,
  isPrivate: false,
  membersOnly: false,
  loginRequired: false,
  institution: null,
}

/** 本人の行（編集用）。行がなければ null。他の人の表示には fetchVisibleProfile を使う */
export async function fetchPublicProfile(userId: string): Promise<PublicProfile | null> {
  const { data, error } = await supabase
    .from('public_profiles')
    .select(
      'display_name, bio, lab_name, standing, standing_updated_at, interests, avatar_path, header_path, is_public, show_postings, show_badge, is_private, members_only'
    )
    .eq('id', userId)
    .maybeSingle()
  if (error) throw error
  return data ? toProfile(userId, data) : null
}

/** 他の人から見えるプロフィール。見る権限がなければ null。隠した項目は空で返る */
export async function fetchVisibleProfile(userId: string): Promise<PublicProfile | null> {
  const { data, error } = await supabase.rpc('get_profile', { p_id: userId })
  if (error) throw error
  return data ? toProfile(userId, data) : null
}

function toProfile(userId: string, data: any): PublicProfile {
  // 自分のフォルダの画像だけを表示する
  const ownPath = (path: unknown) =>
    typeof path === 'string' && path.startsWith(`${userId}/`) ? path : null
  return {
    displayName: data.display_name || '',
    bio: data.bio || '',
    labName: data.lab_name || '',
    standing: data.standing || null,
    standingUpdatedAt: data.standing_updated_at || null,
    interests: Array.isArray(data.interests) ? data.interests : [],
    avatarPath: ownPath(data.avatar_path),
    headerPath: ownPath(data.header_path),
    isPublic: Boolean(data.is_public),
    showPostings: data.show_postings !== false,
    showBadge: data.show_badge !== false,
    isPrivate: Boolean(data.is_private),
    membersOnly: Boolean(data.members_only),
    loginRequired: Boolean(data.login_required),
    institution: data.institution || null,
  }
}

// 非公開の設定は含めない（古い画面の保存で、非公開が戻らないように）
const contentColumns = (p: PublicProfile) => ({
  display_name: p.displayName.trim(),
  bio: p.bio.trim(),
  lab_name: p.labName.trim(),
  standing: p.standing,
  standing_updated_at: p.standingUpdatedAt,
  interests: p.interests,
  avatar_path: p.avatarPath,
  header_path: p.headerPath,
  // 非公開アカウントはないので、保存すると公開になる
  is_public: true,
  updated_at: new Date().toISOString(),
})

/** 保存したことをトップバーに知らせる（detail: { userId, avatarPath }） */
export const PROFILE_SAVED_EVENT = 'colabo:profile-saved'

export async function savePublicProfile(userId: string, profile: PublicProfile): Promise<void> {
  const { error } = await supabase
    .from('public_profiles')
    .upsert({ id: userId, ...contentColumns(profile) })
  if (error) throw error
  window.dispatchEvent(
    new CustomEvent(PROFILE_SAVED_EVENT, { detail: { userId, avatarPath: profile.avatarPath } })
  )
}

/** 学年が今も正しいと本人が確認した */
export async function confirmStanding(userId: string): Promise<string> {
  const now = new Date().toISOString()
  const { error } = await supabase
    .from('public_profiles')
    .update({ standing_updated_at: now })
    .eq('id', userId)
  if (error) throw error
  return now
}

export type ProfileVisibility = 'public' | 'members' | 'private'

export const visibilityOf = (p: PublicProfile): ProfileVisibility =>
  p.isPrivate ? 'private' : p.membersOnly ? 'members' : 'public'

export async function setProfileVisibility(userId: string, visibility: ProfileVisibility): Promise<void> {
  const { error } = await supabase
    .from('public_profiles')
    .update({
      is_private: visibility === 'private',
      members_only: visibility === 'members',
      updated_at: new Date().toISOString(),
    })
    .eq('id', userId)
  if (error) throw error
}

/** 自動で付ける表示名（本名が出ないように、Google の名前は使わない） */
export const isDefaultDisplayName = (name: string) => /^user_[a-z0-9]{6}$/.test(name)

function createDefaultDisplayName(): string {
  const chars = 'abcdefghijkmnpqrstuvwxyz23456789'
  const random = crypto.getRandomValues(new Uint8Array(6))
  return `user_${Array.from(random, (n) => chars[n % chars.length]).join('')}`
}

// 同時に呼ばれても、名前を2回作らないようにする
const ensuring = new Map<string, Promise<PublicProfile>>()

/** 本人の公開プロフィールを読む。まだ公開していなければ、公開の状態にしてから返す */
export function ensurePublicProfile(userId: string): Promise<PublicProfile> {
  let task = ensuring.get(userId)
  if (!task) {
    task = setUpProfile(userId).finally(() => ensuring.delete(userId))
    ensuring.set(userId, task)
  }
  return task
}

async function setUpProfile(userId: string): Promise<PublicProfile> {
  // 読み込みに失敗したら例外になる（空の内容で上書きしない）
  const current = await fetchPublicProfile(userId)
  if (current?.isPublic && current.displayName) return current

  const next: PublicProfile = {
    ...(current ?? EMPTY_PUBLIC_PROFILE),
    displayName: current?.displayName || createDefaultDisplayName(),
    isPublic: true,
  }
  await savePublicProfile(userId, next)
  return next
}
