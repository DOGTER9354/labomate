// 募集の画像（Storage の experiment-images バケット）。
// パスは `<ユーザーID>/<ファイル名>.jpg`。追加・削除できるのは本人のフォルダだけ（Storage のポリシー）。
import { supabase } from '@/lib/supabase'
import { resolveImagePaths } from '@/lib/experiments'

const BUCKET = 'experiment-images'
const MAX_EDGE = 1600

export function experimentImageUrl(path: string): string {
  return supabase.storage.from(BUCKET).getPublicUrl(path).data.publicUrl
}

/** 長辺 maxEdge（既定 1600px）の JPEG に作り直す。撮影位置（GPS）などの情報もここで落ちる */
async function toJpeg(file: File, maxEdge: number): Promise<Blob> {
  const unreadable = new Error(
    `「${file.name}」は読み込めない形式です。JPEG か PNG の画像を選んでください。`
  )
  const bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' }).catch(() => {
    throw unreadable
  })

  const scale = Math.min(1, maxEdge / Math.max(bitmap.width, bitmap.height))
  const canvas = document.createElement('canvas')
  canvas.width = Math.max(1, Math.round(bitmap.width * scale))
  canvas.height = Math.max(1, Math.round(bitmap.height * scale))
  const context = canvas.getContext('2d')
  if (!context) throw unreadable
  context.fillStyle = '#fff' // 透過 PNG が黒くならないように
  context.fillRect(0, 0, canvas.width, canvas.height)
  context.drawImage(bitmap, 0, 0, canvas.width, canvas.height)
  bitmap.close()

  const blob = await new Promise<Blob | null>((resolve) =>
    canvas.toBlob(resolve, 'image/jpeg', 0.82)
  )
  if (!blob) throw unreadable
  return blob
}

/** 画像を1枚アップロードして、保存先のパスを返す */
export async function uploadExperimentImage(
  userId: string,
  file: File,
  { maxEdge = MAX_EDGE, prefix = '' }: { maxEdge?: number; prefix?: string } = {}
): Promise<string> {
  const blob = await toJpeg(file, maxEdge)
  // crypto.randomUUID は http の LAN アドレスでは使えないので使わない
  const path = `${userId}/${prefix}${Date.now()}-${Math.random().toString(36).slice(2, 10)}.jpg`
  const { error } = await supabase.storage
    .from(BUCKET)
    .upload(path, blob, { contentType: 'image/jpeg', cacheControl: '3600' })
  if (error) {
    console.warn('Image upload failed:', error)
    throw new Error('画像をアップロードできませんでした。通信環境を確認してください。')
  }
  return path
}

/**
 * 渡したパスのうち、自分のどの募集にも使われていないファイルを削除する。
 * 使用状況を確認できないときは、消さずに残す。
 */
export async function removeUnusedImages(userId: string, paths: string[]): Promise<void> {
  const own = paths.filter((p) => p.startsWith(`${userId}/`))
  if (own.length === 0) return
  try {
    const { data, error } = await supabase
      .from('experiments')
      .select('image_paths')
      .eq('created_by', userId)
    if (error) throw error
    const used = new Set((data || []).flatMap((row: any) => resolveImagePaths(row.image_paths)))
    const unused = own.filter((p) => !used.has(p))
    if (unused.length === 0) return
    const { error: removeError } = await supabase.storage.from(BUCKET).remove(unused)
    if (removeError) throw removeError
  } catch (e) {
    console.warn('Image cleanup failed:', e)
  }
}
