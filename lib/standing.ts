// プロフィールの学年・立場（自己申告・任意）。DB の check 制約と同じ値にする。
export const STANDINGS = [
  ...[1, 2, 3, 4, 5, 6].map((n) => ({ value: `b${n}`, ja: `学部${n}年`, en: `Undergraduate year ${n}` })),
  { value: 'm1', ja: '修士1年', en: "Master's year 1" },
  { value: 'm2', ja: '修士2年', en: "Master's year 2" },
  { value: 'd1', ja: '博士1年', en: 'PhD year 1' },
  { value: 'd2', ja: '博士2年', en: 'PhD year 2' },
  { value: 'd3', ja: '博士3年以上', en: 'PhD year 3+' },
  { value: 'researcher', ja: '研究員・ポスドク', en: 'Researcher / Postdoc' },
  { value: 'faculty', ja: '教員', en: 'Faculty' },
  { value: 'staff', ja: '職員', en: 'Staff' },
  { value: 'professional', ja: '社会人', en: 'Working professional' },
  { value: 'other', ja: 'その他', en: 'Other' },
]

export function standingLabel(value: string | null, isJa: boolean): string {
  const found = STANDINGS.find((s) => s.value === value)
  return found ? (isJa ? found.ja : found.en) : ''
}

/** 学年は自動で進めない。直近の4月1日より前に設定した学年は、本人に確認する */
export function needsStandingCheck(value: string | null, updatedAt: string | null): boolean {
  if (!value || !/^[bmd][1-6]$/.test(value)) return false
  if (!updatedAt) return true
  const now = new Date()
  const year = now.getMonth() >= 3 ? now.getFullYear() : now.getFullYear() - 1
  return new Date(updatedAt) < new Date(year, 3, 1)
}
