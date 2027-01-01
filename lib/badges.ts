// 募集の「参加に必要なバッジ」の選択肢。
// 複数指定したときは、どれか1つを持っていれば参加できる（決定事項）。
// 今の DB は requires_keio_badge（慶應だけ）なので、バッジを増やすときは列の追加が必要。
export const BADGES = [{ id: 'keio', label: '慶應' }] as const

export type BadgeId = (typeof BADGES)[number]['id']

export const isBadgeId = (value: unknown): value is BadgeId => BADGES.some((b) => b.id === value)
