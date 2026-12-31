import { supabase } from '@/lib/supabase'

/** 募集 ID ごとの、募集者の認証先。読めなくても一覧は出したいので、失敗したら空を返す */
export async function fetchOwnerBadges(experimentIds: string[]): Promise<Map<string, string>> {
  if (experimentIds.length === 0) return new Map()
  const { data, error } = await supabase.rpc('get_owner_badges', { p_ids: experimentIds })
  if (error) {
    console.warn('Failed to load owner badges:', error)
    return new Map()
  }
  return new Map(
    ((data as any[]) || []).map((row) => [String(row.experiment_id), String(row.institution)])
  )
}
