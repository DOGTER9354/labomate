// 募集の枠を編集するときに、予約（applications）が持つ時刻のコピーと食い違わないようにする
import { supabase } from '@/lib/supabase'
import { isPastSlot, parseSlotTime } from '@/lib/slot-time'

export type SlotBooking = {
  id: string
  slot_id: string | null
  slot_time: string | null
  status: string | null
  applied_at: string
}

export type Slot = { id: string; time: string }

export type TimeChange = { from: string; to: string; ids: string[] }

// 枠を使っていない扱いの状態（DB の定員チェックと同じ）
const INACTIVE = ['キャンセル済み', '中止・募集終了', '期限切れ（未回答）']

export function parseSlots(raw: unknown): Slot[] {
  let value = raw
  if (typeof value === 'string') {
    try {
      value = JSON.parse(value)
    } catch {
      return []
    }
  }
  if (!Array.isArray(value)) return []
  return value.map((s: any, idx) => ({ ...s, id: String(s.id || idx + 1), time: s.time || '' }))
}

export async function fetchSlotBookings(experimentId: string): Promise<SlotBooking[]> {
  const { data, error } = await supabase
    .from('applications')
    .select('id, slot_id, slot_time, status, applied_at')
    .eq('experiment_id', experimentId)
  if (error) throw error
  return (data || []).filter((b) => !INACTIVE.includes(b.status ?? '')) as SlotBooking[]
}

export const bookingsOfSlot = (bookings: SlotBooking[], slotId: string) =>
  bookings.filter((b) => String(b.slot_id) === String(slotId))

/** 予約がある終了済みの枠。記録が別の日時に移らないように、時刻を変えさせない */
export function isLockedSlot(original: Slot | undefined, bookings: SlotBooking[]) {
  if (!original) return false
  return bookingsOfSlot(bookings, original.id).some((b) => isPastSlot(original.time, b.applied_at))
}

/** 時刻を直す必要がある「これからの確定予約」を、旧→新ごとにまとめる */
export function findTimeChanges(
  slots: Slot[],
  originalSlots: Slot[],
  bookings: SlotBooking[]
): TimeChange[] {
  const changes = new Map<string, TimeChange>()
  for (const slot of slots) {
    const original = originalSlots.find((o) => o.id === slot.id)
    // 時刻が読めない枠（空欄など）には予約を合わせない
    if (isLockedSlot(original, bookings) || !parseSlotTime(slot.time, new Date().toISOString())) continue
    for (const b of bookingsOfSlot(bookings, slot.id)) {
      if (b.status !== '確定' || b.slot_time === slot.time) continue
      if (isPastSlot(b.slot_time, b.applied_at)) continue
      const from = b.slot_time || '日時指定なし'
      const key = JSON.stringify([from, slot.time])
      const change = changes.get(key)
      if (change) change.ids.push(b.id)
      else changes.set(key, { from, to: slot.time, ids: [b.id] })
    }
  }
  return [...changes.values()]
}

/** 枠の編集内容に問題があればメッセージを返す */
export function validateSlotEdit(
  slots: Slot[],
  originalSlots: Slot[],
  bookings: SlotBooking[]
): string | null {
  for (const original of originalSlots) {
    const slot = slots.find((s) => s.id === original.id)
    if (!slot) {
      if (bookingsOfSlot(bookings, original.id).length > 0) {
        return `予約がある枠は削除できません：${original.time}`
      }
      continue
    }
    if (slot.time === original.time) continue
    if (isLockedSlot(original, bookings)) {
      return `予約がある終了済みの枠は、時刻を変えられません：${original.time}`
    }
    if (!parseSlotTime(slot.time, new Date().toISOString())?.hasTime) {
      return `枠の日時は「10/20 (火) 13:00-13:30」の形で入力してください：${slot.time || '（空欄）'}`
    }
    // 過去にしてしまうと枠がロックされて直せなくなる
    if (bookingsOfSlot(bookings, original.id).some((b) => isPastSlot(slot.time, b.applied_at))) {
      return `予約がある枠は、過ぎた日時に変更できません：${slot.time}`
    }
  }
  return null
}

/**
 * 予約の時刻を枠に合わせる。何度実行しても同じ結果になる。
 * 書き換えた予約は updated に足す（途中で失敗しても、そこまでの分をお知らせできるように）
 */
export async function syncBookingTimes(
  experimentId: string,
  slots: Slot[],
  originalSlots: Slot[],
  updated: { id: string; from: string }[] = []
): Promise<void> {
  const changes = findTimeChanges(slots, originalSlots, await fetchSlotBookings(experimentId))
  for (const { from, to, ids } of changes) {
    const { data, error } = await supabase
      .from('applications')
      .update({ slot_time: to })
      .in('id', ids)
      .eq('status', '確定')
      .select('id')
    if (error) throw error
    updated.push(...(data ?? []).map((row) => ({ id: String(row.id), from })))
    // 権限で止められた更新はエラーにならないので、件数で確かめる
    if ((data?.length ?? 0) !== ids.length) throw new Error('一部の予約を更新できませんでした')
  }
}
