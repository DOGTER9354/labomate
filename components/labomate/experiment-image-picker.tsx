'use client'

import { useState } from 'react'
import { ImagePlus, Loader2, X } from 'lucide-react'
import { Label } from '@/components/ui/label'
import { MAX_IMAGES } from '@/lib/experiments'
import { experimentImageUrl, uploadExperimentImage } from '@/lib/experiment-images'

interface ExperimentImagePickerProps {
  userId?: string
  paths: string[]
  onChange: (update: (prev: string[]) => string[]) => void
  onUploaded: (path: string) => void
  uploading: boolean
  onUploadingChange: (uploading: boolean) => void
}

export function ExperimentImagePicker({
  userId,
  paths,
  onChange,
  onUploaded,
  uploading,
  onUploadingChange,
}: ExperimentImagePickerProps) {
  const [error, setError] = useState<string | null>(null)

  const handleSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || [])
    e.target.value = '' // 同じファイルを選び直せるように
    if (!userId || files.length === 0) return

    const room = MAX_IMAGES - paths.length
    setError(files.length > room ? `画像は${MAX_IMAGES}枚までです。超えた分は追加していません。` : null)
    onUploadingChange(true)
    for (const file of files.slice(0, room)) {
      try {
        const path = await uploadExperimentImage(userId, file)
        onUploaded(path)
        onChange((prev) => [...prev, path].slice(0, MAX_IMAGES))
      } catch (err: any) {
        setError(err.message || '画像をアップロードできませんでした。')
      }
    }
    onUploadingChange(false)
  }

  return (
    <div className="space-y-1.5 text-xs">
      <Label className="block font-bold leading-relaxed text-foreground">
        画像
        <span className="font-normal text-muted-foreground">
          （任意・{MAX_IMAGES}枚まで。1枚目が表紙になります）
        </span>
      </Label>

      <div className="grid grid-cols-3 gap-2 sm:grid-cols-5">
        {paths.map((path, index) => (
          <div key={path} className="relative aspect-square overflow-hidden rounded-lg border bg-muted">
            <img
              src={experimentImageUrl(path)}
              alt={`募集画像 ${index + 1}`}
              className="size-full object-cover"
            />
            <button
              type="button"
              aria-label={`画像 ${index + 1} を外す`}
              onClick={() => onChange((prev) => prev.filter((p) => p !== path))}
              className="absolute right-1 top-1 rounded-full bg-black/65 p-1 text-white hover:bg-black/85"
            >
              <X className="size-3.5" />
            </button>
            {index === 0 ? (
              <span className="absolute bottom-1 left-1 rounded-full bg-primary px-2 py-0.5 text-[10px] font-bold text-primary-foreground">
                表紙
              </span>
            ) : (
              <button
                type="button"
                onClick={() => onChange((prev) => [path, ...prev.filter((p) => p !== path)])}
                className="absolute bottom-1 left-1 rounded-full bg-black/65 px-2 py-0.5 text-[10px] text-white hover:bg-black/85"
              >
                表紙にする
              </button>
            )}
          </div>
        ))}

        {paths.length < MAX_IMAGES && (
          <label className="flex aspect-square cursor-pointer flex-col items-center justify-center gap-1 rounded-lg border border-dashed text-muted-foreground hover:border-primary/50 hover:text-foreground focus-within:ring-2 focus-within:ring-ring">
            {uploading ? <Loader2 className="size-5 animate-spin" /> : <ImagePlus className="size-5" />}
            <span className="text-[11px]">{uploading ? '追加中…' : '画像を追加'}</span>
            <input
              type="file"
              accept="image/*"
              multiple
              disabled={uploading || !userId}
              onChange={handleSelect}
              className="sr-only"
            />
          </label>
        )}
      </div>

      {error && <p className="text-destructive">{error}</p>}
      <p className="text-[11px] leading-relaxed text-muted-foreground">
        不適切な画像や、他人の顔・個人情報が写った画像は載せないでください（運営が削除する場合があります）。限定公開の募集でも、画像は URL を知っていれば誰でも見られます。
      </p>
    </div>
  )
}
