// 公開プロフィール（public_profiles テーブル）。
// user_profiles には本名や身体情報があるので、他の人に見せる項目はこのテーブルだけに入れる。
import { supabase } from '@/lib/supabase'

export const MAX_DISPLAY_NAME = 30
export const MAX_BIO = 300
export const MAX_LAB_NAME = 60
export const MAX_INTERESTS = 5
export const MAX_INTEREST_LENGTH = 20
export const AVATAR_MAX_EDGE = 400

/** 項目ごとに公開を選べるもの（表示名とアイコンは常に公開） */
export const PUBLIC_ITEMS = [
  ['showBio', '自己紹介'],
  ['showLab', '研究室・所属'],
  ['showInterests', '興味分野'],
  ['showPostings', 'プロフィールに募集の一覧を載せる（限定公開は載りません）'],
  ['showBadge', '認証バッジをプロフィールに表示する（募集には常に表示されます）'],
] as const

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
  showBadge: boolean
  /** 認証先の大学名。get_profile で読んだときだけ入る */
  institution: string | null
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
  showBadge: true,
  institution: null,
}

/** 本人の行（編集用）。行がなければ null。他の人の表示には fetchVisibleProfile を使う */
export async function fetchPublicProfile(userId: string): Promise<PublicProfile | null> {
  const { data, error } = await supabase
    .from('public_profiles')
    .select(
      'display_name, bio, lab_name, interests, avatar_path, is_public, show_bio, show_lab, show_interests, show_postings, show_badge'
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
    showBadge: data.show_badge !== false,
    institution: data.institution || null,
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
    // 非公開アカウントはないので、保存すると公開になる
    is_public: true,
    show_bio: profile.showBio,
    show_lab: profile.showLab,
    show_interests: profile.showInterests,
    show_postings: profile.showPostings,
    show_badge: profile.showBadge,
    updated_at: new Date().toISOString(),
  })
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
    // 非公開にしていた人の入力は、本人がオンにするまで見せない
    ...(current && !current.isPublic
      ? { showBio: false, showLab: false, showInterests: false, showBadge: false }
      : {}),
  }
  await savePublicProfile(userId, next)
  return next
}
