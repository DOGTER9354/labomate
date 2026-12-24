export type ExperimentCategory =
  | 'Cognitive Psychology'
  | 'Behavioral Economics'
  | 'VR / Eye-Tracking'
  | 'Online Survey'
  | 'Language & Communication'
  | 'Information & Media'
  | 'Design & Art'
  | 'Environment & Society'
  | 'Health & Sports'
  | 'Other'

/** 募集フォームの選択肢と表示ラベル。id は experiments.category にそのまま保存される */
export const CATEGORIES: { id: ExperimentCategory; ja: string; en: string }[] = [
  { id: 'Cognitive Psychology', ja: '認知・心理', en: 'Cognitive Psychology' },
  { id: 'Behavioral Economics', ja: '行動経済', en: 'Behavioral Economics' },
  { id: 'VR / Eye-Tracking', ja: 'VR・視線計測', en: 'VR / Eye-Tracking' },
  { id: 'Language & Communication', ja: '言語・コミュニケーション', en: 'Language & Communication' },
  { id: 'Information & Media', ja: '情報・メディア', en: 'Information & Media' },
  { id: 'Design & Art', ja: 'デザイン・アート', en: 'Design & Art' },
  { id: 'Environment & Society', ja: '環境・社会', en: 'Environment & Society' },
  { id: 'Health & Sports', ja: '健康・スポーツ', en: 'Health & Sports' },
  { id: 'Online Survey', ja: 'オンライン調査', en: 'Online Survey' },
  { id: 'Other', ja: 'その他', en: 'Other' },
]

export function isExperimentCategory(value: unknown): value is ExperimentCategory {
  return CATEGORIES.some((c) => c.id === value)
}

export function categoryLabel(category: ExperimentCategory, isJa: boolean): string {
  const found = CATEGORIES.find((c) => c.id === category)
  return found ? (isJa ? found.ja : found.en) : category
}

/** 1つの募集に付けられるカテゴリの上限 */
export const MAX_CATEGORIES = 3

/**
 * 募集のカテゴリ一覧を取り出す。experiments.categories（複数）を優先し、
 * 無ければ従来の category（1つ）を使う。どちらも無効なら空配列
 */
export function resolveCategories(categories: unknown, category: unknown): ExperimentCategory[] {
  const list = Array.isArray(categories) ? categories.filter(isExperimentCategory) : []
  if (list.length > 0) return Array.from(new Set(list)).slice(0, MAX_CATEGORIES)
  return isExperimentCategory(category) ? [category] : []
}

/** 1つの募集に付けられる画像の上限 */
export const MAX_IMAGES = 10

/** experiments.image_paths から、自分たちの形式のパスだけを取り出す（外部の URL は通さない） */
export function resolveImagePaths(value: unknown): string[] {
  if (!Array.isArray(value)) return []
  return value
    .filter((p): p is string => typeof p === 'string' && /^[\w-]+\/[\w-]+\.jpg$/.test(p))
    .slice(0, MAX_IMAGES)
}

export interface TimeSlot {
  id: string
  date: string
  time: string
  spotsLeft: number
  spotsTotal: number
}

export interface Experiment {
  id: string
  /** 募集を作ったユーザーのID */
  createdBy?: string
  title: string
  /** 代表カテゴリ（categories の1つ目） */
  category: ExperimentCategory
  categories?: ExperimentCategory[]
  /** Storage の画像パス。1枚目が表紙 */
  imagePaths?: string[]
  department: string
  location: string
  mode: 'in-person' | 'online'
  durationMins: number
  rewardAmount: number
  rewardType: string
  spotsLeft: number
  spotsTotal: number
  requirements: string[]
  description: string
  labName: string
  professor: string
  contact: string
  ethicsId: string
  surveyUrl?: string
  completionCode?: string
  slots: TimeSlot[]
}

export type FilterId =
  | 'all'
  | 'high-reward'
  | 'short-time'
  | 'today'
  | 'in-person'
  | 'online'

export const FILTERS: { id: FilterId; label: string }[] = [
  { id: 'all', label: 'すべて' },
  { id: 'high-reward', label: '¥2,000以上' },
  { id: 'short-time', label: '30分以内' },
  { id: 'in-person', label: '対面実験' },
  { id: 'online', label: 'オンライン' },
]

export function formatYen(amount: number): string {
  return `¥${amount.toLocaleString('ja-JP')}`
}

// バッジ・条件判定ヘルパー関数
export function isFewSpotsLeft(exp: Experiment): boolean {
  return exp.spotsLeft > 0 && exp.spotsLeft <= 3
}

export function isHighReward(exp: Experiment): boolean {
  return exp.rewardAmount >= 2000
}

export function isShortTime(exp: Experiment): boolean {
  return exp.durationMins <= 30
}

export function matchesFilter(exp: Experiment, filter: FilterId): boolean {
  switch (filter) {
    case 'high-reward':
      return exp.rewardAmount >= 2000
    case 'short-time':
      return exp.durationMins <= 30
    case 'in-person':
      return exp.mode === 'in-person'
    case 'online':
      return exp.mode === 'online'
    default:
      return true
  }
}

// サンプルデータ
export const EXPERIMENTS: Experiment[] = [
  {
    id: 'exp-1',
    title: '【視線計測】画面注視タスクと反応時間の測定',
    category: 'VR / Eye-Tracking',
    department: '認知科学研究室',
    location: 'SFC オミクロン館 O11',
    mode: 'in-person',
    durationMins: 45,
    rewardAmount: 1500,
    rewardType: 'Amazonギフト券',
    spotsLeft: 3,
    spotsTotal: 10,
    requirements: ['慶應義塾大学の学部生・院生', '裸眼またはコンタクトレンズ使用者'],
    description:
      'PC画面上のターゲットを注視しながらキーボードを押す簡単なタスクです。視線追跡装置（Eye-tracker）を装着していただきます。',
    labName: '認知科学・インタラクション研究室',
    professor: '佐藤 教授',
    contact: 'eye-study@keio.jp',
    ethicsId: 'ETH-2026-042',
    slots: [
      { id: 's-1', date: '10/12 (月)', time: '10:00 - 10:45', spotsLeft: 1, spotsTotal: 1 },
      { id: 's-2', date: '10/12 (月)', time: '11:00 - 11:45', spotsLeft: 1, spotsTotal: 1 },
      { id: 's-3', date: '10/12 (月)', time: '13:00 - 13:45', spotsLeft: 1, spotsTotal: 1 },
    ],
  },
  {
    id: 'exp-2',
    title: '【短時間Webアンケート】学生生活と課金習慣に関する意識調査',
    category: 'Online Survey',
    department: '行動経済学研究室',
    location: 'オンライン（Googleフォーム）',
    mode: 'online',
    durationMins: 10,
    rewardAmount: 300,
    rewardType: 'Amazonギフト券',
    spotsLeft: 24,
    spotsTotal: 50,
    requirements: ['大学生・大学院生'],
    description:
      '日常の購買意思決定やサブスクリプション利用傾向についての簡単なアンケートです。スマホから回答できます。',
    labName: '行動意思決定研究室',
    professor: '高橋 准教授',
    contact: 'econ-survey@keio.jp',
    ethicsId: 'ETH-2026-088',
    surveyUrl: 'https://forms.google.com/sample',
    completionCode: 'CAMPUS-2026',
    slots: [],
  },
]