// 参加条件（experiments.requirements）の読み方。
// DB からは JSON の文字列で返ることがあるので、使う前に必ず配列に戻す。

export function parseRequirements(raw: unknown): string[] {
  if (Array.isArray(raw)) return raw.map(String)
  if (typeof raw !== 'string' || !raw.trim()) return []
  try {
    const parsed = JSON.parse(raw)
    if (Array.isArray(parsed)) return parsed.map(String)
  } catch {
    // JSON でなければ、条件1件の文章として扱う
  }
  return [raw]
}

// バッジの条件は requires_keio_badge から作り直すので、独自の条件には戻さない
const BADGE_TEXTS = ['慶應認証バッジ限定', '慶應義塾大学の学生・院生']

/**
 * 編集画面の初期値。利き手などの条件は専用の列がなく requirements の文言にだけ残るので、
 * 募集作成画面が保存する文言（完全一致）から戻す。残りは独自の同意条件。
 */
export function restoreConditions(raw: unknown) {
  let rest = parseRequirements(raw).filter((r) => !BADGE_TEXTS.includes(r))
  const take = (text: string) => {
    const found = rest.includes(text)
    rest = rest.filter((r) => r !== text)
    return found
  }
  const filterPriorKnowledge = take('事前知識なし限定')
  const filterSameLab = take('同研究室所属者不可')
  const hand: 'right' | 'left' | 'any' = take('右利き限定') ? 'right' : take('左利き限定') ? 'left' : 'any'
  const vision: 'naked' | 'corrected' | 'any' = take('裸眼限定') ? 'naked' : take('矯正視力限定') ? 'corrected' : 'any'
  const gender: 'male' | 'female' | 'any' = take('男性限定') ? 'male' : take('女性限定') ? 'female' : 'any'
  return { filterPriorKnowledge, filterSameLab, hand, vision, gender, custom: rest }
}
