// 新規募集の下書きをユーザーごとに1件だけ保存する。
// 本体は experiment_drafts テーブル（RLS で本人のみ）で、端末をまたいで再開できる。
// 通信できないとき・テーブルが無いときのために、ブラウザ（localStorage）にも控えを持つ。
// experiments テーブルには入れない（非公開の募集もクライアントに読み込まれるため）。
import { isBadgeId, type BadgeId } from '@/lib/badges'
import { supabase } from '@/lib/supabase'
import { isExperimentCategory, resolveImagePaths, type ExperimentCategory } from '@/lib/experiments'

export interface ExperimentDraft {
  mode: 'in-person' | 'online'
  isLongTerm: boolean
  durationSpan: string
  participationFrequency: string
  participantGuide: string
  isPrivate: boolean
  title: string
  labName: string
  categories: ExperimentCategory[]
  imagePaths: string[]
  location: string
  durationMins: string
  rewardType: string
  customRewardType: string
  rewardAmount: string
  description: string
  surveyUrl: string
  completionCode: string
  expiryHours: string
  hasClosingDate: boolean
  onlineClosingDate: string
  allowMultipleSlots: boolean
  requiredBadges: BadgeId[]
  /** '' は未選択 */
  realNameChoice: string
  /** '' は定型文 */
  realNameReason: string
  filterPriorKnowledge: boolean
  filterSameLab: boolean
  requiredDominantHand: 'any' | 'right' | 'left'
  requiredVision: 'any' | 'naked' | 'corrected'
  requiredGender: 'any' | 'male' | 'female'
  customQualifications: string[]
  slots: { id: string; time: string; capacity: number }[]
  totalSpots: number
  isTotalManuallyEdited: boolean
}

/** 何も入力していない新規フォームの状態 */
export const BLANK_DRAFT: ExperimentDraft = {
  mode: 'in-person',
  isLongTerm: false,
  durationSpan: '',
  participationFrequency: '',
  participantGuide: '',
  isPrivate: false,
  title: '',
  labName: '',
  categories: [],
  imagePaths: [],
  location: '',
  durationMins: '',
  rewardType: '',
  customRewardType: '',
  rewardAmount: '0',
  description: '',
  surveyUrl: '',
  completionCode: '',
  expiryHours: '24',
  hasClosingDate: false,
  onlineClosingDate: '',
  allowMultipleSlots: false,
  requiredBadges: [],
  realNameChoice: '',
  realNameReason: '',
  filterPriorKnowledge: false,
  filterSameLab: false,
  requiredDominantHand: 'any',
  requiredVision: 'any',
  requiredGender: 'any',
  customQualifications: [],
  slots: [],
  totalSpots: 0,
  isTotalManuallyEdited: false,
}

const draftKey = (userId: string) => `colabo:experiment-draft:v1:${userId}`

export function isBlankDraft(draft: ExperimentDraft): boolean {
  // 締切日を使わないときの日付欄は「今日」が入るだけなので、比較から外す
  // 完了コードは自動で入るので、同じく比較から外す
  const normalized = {
    ...draft,
    completionCode: '',
    onlineClosingDate: draft.hasClosingDate ? draft.onlineClosingDate : '',
  }
  return (Object.keys(BLANK_DRAFT) as (keyof ExperimentDraft)[]).every(
    (key) => JSON.stringify(normalized[key]) === JSON.stringify(BLANK_DRAFT[key])
  )
}

/** 型が合う項目だけ採用し、残りは初期値のままにする */
function sanitizeDraft(value: any): ExperimentDraft | null {
  if (!value || typeof value !== 'object') return null

  const draft: any = { ...BLANK_DRAFT }
  for (const [key, blank] of Object.entries(BLANK_DRAFT)) {
    const item = value[key]
    if (Array.isArray(blank) ? Array.isArray(item) : typeof item === typeof blank) {
      draft[key] = item
    }
  }
  draft.categories = draft.categories.filter(isExperimentCategory)
  // 以前の形（慶應限定の ON/OFF）で保存された下書きは、制限が外れないように引き継ぐ
  if (!Array.isArray(value.requiredBadges) && value.requiresKeioBadge === true) {
    draft.requiredBadges = ['keio']
  }
  draft.requiredBadges = draft.requiredBadges.filter(isBadgeId)
  draft.imagePaths = resolveImagePaths(draft.imagePaths)
  draft.customQualifications = draft.customQualifications.filter((q: unknown) => typeof q === 'string')
  draft.slots = draft.slots.filter((s: any) => s && typeof s.time === 'string')
  // オンラインは今は「謝礼なし」だけなので、下書きのほかの謝礼は選び直してもらう
  if (draft.mode === 'online' && draft.rewardType !== '謝礼なし') {
    draft.rewardType = ''
    draft.customRewardType = ''
    draft.rewardAmount = '0'
  }
  return draft
}

interface LocalRecord {
  draft: ExperimentDraft
  updatedAt: number
  /** DB にも同じ内容を保存できたか */
  synced: boolean
}

function readLocal(userId: string): LocalRecord | null {
  try {
    const raw = window.localStorage.getItem(draftKey(userId))
    if (!raw) return null
    const parsed = JSON.parse(raw)
    const draft = sanitizeDraft(parsed?.draft)
    if (!draft) return null
    return { draft, updatedAt: Number(parsed.updatedAt) || 0, synced: Boolean(parsed.synced) }
  } catch {
    return null
  }
}

function writeLocal(userId: string, record: LocalRecord): boolean {
  try {
    window.localStorage.setItem(draftKey(userId), JSON.stringify(record))
    return true
  } catch {
    return false
  }
}

function removeLocal(userId: string): void {
  try {
    window.localStorage.removeItem(draftKey(userId))
  } catch {
    // 保存領域が使えない環境では何もしない
  }
}

// 通信が固まってもフォームが開かない・閉じられない状態にならないようにする
const TIMEOUT_MS = 8000

// DB への書き込みは順番に実行する（削除のあとに古い保存が届いて復活しないように）
let remoteQueue: Promise<unknown> = Promise.resolve()

function enqueue(task: () => PromiseLike<{ error: unknown }>): Promise<boolean> {
  const result = remoteQueue.then(async () => {
    try {
      const { error } = await task()
      if (error) console.warn('Draft sync failed:', error)
      return !error
    } catch (e) {
      console.warn('Draft sync failed:', e)
      return false
    }
  })
  remoteQueue = result
  return result
}

/** 保存済みの下書きを読む。無い場合は null。synced は DB と同じ内容かどうか */
export async function loadDraft(
  userId: string
): Promise<{ draft: ExperimentDraft; synced: boolean } | null> {
  await remoteQueue
  const local = readLocal(userId)

  let row: { data: unknown; updated_at: string } | null = null
  try {
    const { data, error } = await supabase
      .from('experiment_drafts')
      .select('data, updated_at')
      .eq('user_id', userId)
      .abortSignal(AbortSignal.timeout(TIMEOUT_MS))
      .maybeSingle()
    if (error) throw error
    row = data
  } catch (e) {
    console.warn('Draft load failed:', e)
    return local ? { draft: local.draft, synced: false } : null
  }

  const remote = row ? sanitizeDraft(row.data) : null
  // 端末にだけ残っている新しい内容（通信失敗など）があれば、そちらを使う
  if (local && !local.synced && (!row || local.updatedAt > Date.parse(row.updated_at))) {
    return { draft: local.draft, synced: false }
  }
  // それ以外は DB が正。DB に無ければ、別の端末で削除・公開されたということ
  if (!remote) removeLocal(userId)
  return remote ? { draft: remote, synced: true } : null
}

/** synced: 端末をまたいで再開できる / local: この端末のみ / failed: 保存できなかった */
export async function saveDraft(
  userId: string,
  draft: ExperimentDraft
): Promise<'synced' | 'local' | 'failed'> {
  const updatedAt = Date.now()
  const savedLocally = writeLocal(userId, { draft, updatedAt, synced: false })

  const synced = await enqueue(() =>
    supabase
      .from('experiment_drafts')
      .upsert({ user_id: userId, data: draft, updated_at: new Date(updatedAt).toISOString() })
      .abortSignal(AbortSignal.timeout(TIMEOUT_MS))
  )
  if (!synced) return savedLocally ? 'local' : 'failed'

  // 保存中にさらに入力されていなければ、控えを同期済みにする
  if (readLocal(userId)?.updatedAt === updatedAt) {
    writeLocal(userId, { draft, updatedAt, synced: true })
  }
  return 'synced'
}

export async function clearDraft(userId: string): Promise<void> {
  removeLocal(userId)
  await enqueue(() =>
    supabase
      .from('experiment_drafts')
      .delete()
      .eq('user_id', userId)
      .abortSignal(AbortSignal.timeout(TIMEOUT_MS))
  )
}
