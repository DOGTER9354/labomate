import {
  categoryLabel,
  resolveCategories,
  type Experiment,
  type ExperimentCategory,
} from '@/lib/experiments'

/** 探す画面の絞り込み条件。すべて AND で組み合わせる */
export interface ExperimentFilters {
  categories: ExperimentCategory[]
  /** 謝礼の有無 */
  reward: 'any' | 'yes' | 'no'
  /** 謝礼の種類（複数選択・OR）。「謝礼あり」のものに対してのみ意味を持つ */
  rewardTypes: RewardTypeId[]
  /** 謝礼が ¥2,000 以上 */
  highReward: boolean
  /** 所要時間が30分以内 */
  shortTime: boolean
  /** 空き枠がある */
  hasSpots: boolean
  /** プロフィール（利き手・視力・性別）に合うものだけ */
  matchProfile: boolean
  /** フォロー中の人の募集だけ */
  followingOnly: boolean
}

export const DEFAULT_FILTERS: ExperimentFilters = {
  categories: [],
  reward: 'any',
  rewardTypes: [],
  highReward: false,
  shortTime: false,
  hasSpots: false,
  matchProfile: false,
  followingOnly: false,
}

export type RewardTypeId = 'amazon' | 'cash' | 'other'

export const REWARD_TYPE_OPTIONS: { id: RewardTypeId; ja: string; en: string }[] = [
  { id: 'amazon', ja: 'Amazonギフト券', en: 'Amazon gift card' },
  { id: 'cash', ja: '現金', en: 'Cash' },
  { id: 'other', ja: 'その他', en: 'Other' },
]

export type SortId = 'newest' | 'reward-high' | 'duration-short' | 'spots-many'

export const SORT_OPTIONS: { id: SortId; ja: string; en: string }[] = [
  { id: 'newest', ja: '新着順', en: 'Newest' },
  { id: 'reward-high', ja: '謝礼が高い順', en: 'Highest reward' },
  { id: 'duration-short', ja: '所要時間が短い順', en: 'Shortest first' },
  { id: 'spots-many', ja: '空きが多い順', en: 'Most spots left' },
]

/** プロフィール（labomate_user_profile）のうち、適性判定に使う項目 */
export interface FilterProfile {
  dominantHand: string
  vision: string
  gender: string
}

const UNSET = '設定なし'

export function isProfileUnset(p: FilterProfile): boolean {
  const set = (v: string) => Boolean(v) && v !== UNSET
  return !set(p.dominantHand) && !set(p.vision) && !set(p.gender)
}

export function countActiveFilters(f: ExperimentFilters): number {
  return (
    f.categories.length +
    (f.reward !== 'any' ? 1 : 0) +
    (f.reward === 'yes' ? f.rewardTypes.length : 0) +
    (f.highReward ? 1 : 0) +
    (f.shortTime ? 1 : 0) +
    (f.hasSpots ? 1 : 0) +
    (f.matchProfile ? 1 : 0) +
    (f.followingOnly ? 1 : 0)
  )
}

function hasReward(exp: Experiment): boolean {
  return exp.rewardAmount > 0 || Boolean(exp.rewardType && exp.rewardType !== '謝礼なし')
}

function rewardTypeOf(exp: Experiment): RewardTypeId {
  const t = exp.rewardType || ''
  if (t.includes('Amazon')) return 'amazon'
  if (t.includes('現金')) return 'cash'
  return 'other'
}

function spotsLeftOf(exp: Experiment): number {
  const e = exp as any
  return Number(e.spotsLeft ?? e.spots_left ?? 0)
}

/** 募集側の条件（利き手・視力・性別）。DB列がなければ requirements の文言から推測する（カード/詳細と同じ判定） */
function requirementsOf(exp: Experiment) {
  const e = exp as any
  const reqs: string[] = Array.isArray(e.requirements) ? e.requirements : []
  const has = (s: string) => reqs.some((r) => r.includes(s))
  return {
    hand: e.required_dominant_hand || (has('右利き') ? 'right' : has('左利き') ? 'left' : 'any'),
    vision: e.required_vision || (has('裸眼') ? 'naked' : has('矯正視力') ? 'corrected' : 'any'),
    gender: e.required_gender || (has('男性限定') ? 'male' : has('女性限定') ? 'female' : 'any'),
  }
}

/**
 * プロフィールに合うか。プロフィールが未設定の項目は条件にしない（除外しない）。
 * 設定済みで条件に反するものだけ「合わない」とする。
 */
export function matchesProfile(exp: Experiment, p: FilterProfile): boolean {
  const req = requirementsOf(exp)
  const set = (v: string) => Boolean(v) && v !== UNSET

  if (req.hand !== 'any' && set(p.dominantHand)) {
    if (req.hand === 'right' && !p.dominantHand.includes('右')) return false
    if (req.hand === 'left' && !p.dominantHand.includes('左')) return false
  }
  if (req.vision !== 'any' && set(p.vision)) {
    const corrected = p.vision.includes('コンタクト') || p.vision.includes('メガネ')
    if (req.vision === 'naked' && !p.vision.includes('裸眼')) return false
    if (req.vision === 'corrected' && !corrected) return false
  }
  if (req.gender !== 'any' && set(p.gender)) {
    if (req.gender === 'male' && p.gender !== '男性') return false
    if (req.gender === 'female' && p.gender !== '女性') return false
  }
  return true
}

/** キーワード検索（タイトル・学部・場所・カテゴリ（日英）・研究室・条件・謝礼） */
export function matchesQuery(exp: Experiment, rawQuery: string): boolean {
  const q = rawQuery.trim().toLowerCase()
  if (!q) return true
  const e = exp as any
  return [
    exp.title,
    exp.department,
    exp.location,
    ...resolveCategories(exp.categories, exp.category).flatMap((c) => [c, categoryLabel(c, true)]),
    exp.labName,
    exp.rewardType,
    e.reward,
    ...(exp.requirements || []),
  ]
    .join(' ')
    .toLowerCase()
    .includes(q)
}

export function matchesFilters(
  exp: Experiment,
  f: ExperimentFilters,
  profile: FilterProfile,
  /** フォロー中のユーザーID。null は未ログインなどで使えない状態 */
  followingIds: Set<string> | null = null
): boolean {
  if (f.followingOnly && followingIds && !(exp.createdBy && followingIds.has(exp.createdBy)))
    return false

  // 募集のカテゴリが1つでも選択中のものに当てはまれば表示
  if (
    f.categories.length > 0 &&
    !resolveCategories(exp.categories, exp.category).some((c) => f.categories.includes(c))
  )
    return false

  if (f.reward === 'yes') {
    if (!hasReward(exp)) return false
    if (f.rewardTypes.length > 0 && !f.rewardTypes.includes(rewardTypeOf(exp))) return false
  }
  if (f.reward === 'no' && hasReward(exp)) return false

  if (f.highReward && exp.rewardAmount < 2000) return false
  if (f.shortTime && !(exp.durationMins <= 30)) return false
  if (f.hasSpots && spotsLeftOf(exp) <= 0) return false
  if (f.matchProfile && !matchesProfile(exp, profile)) return false
  return true
}

/** 並び替え。newest は取得順（DB側で作成日の新しい順）をそのまま使う */
export function sortExperiments(list: Experiment[], sort: SortId): Experiment[] {
  if (sort === 'newest') return list
  const indexed = list.map((exp, i) => ({ exp, i }))
  const key = (exp: Experiment): number => {
    switch (sort) {
      case 'reward-high':
        return -exp.rewardAmount
      case 'duration-short':
        return exp.durationMins
      case 'spots-many':
        return -spotsLeftOf(exp)
      default:
        return 0
    }
  }
  // 同値は元の順（新着順）を保つ
  indexed.sort((a, b) => key(a.exp) - key(b.exp) || a.i - b.i)
  return indexed.map((x) => x.exp)
}
