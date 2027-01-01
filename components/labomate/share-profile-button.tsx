'use client'

import { useState } from 'react'
import { Check, Share2 } from 'lucide-react'
import { Button } from '@/components/ui/button'

/** プロフィールのリンクを共有する。スマホは共有メニュー、PC はリンクのコピー */
export function ShareProfileButton({ userId }: { userId: string }) {
  const [copied, setCopied] = useState(false)

  const share = async () => {
    const url = `${window.location.origin}/u/${userId}`
    if (navigator.share && window.matchMedia('(pointer: coarse)').matches) {
      try {
        await navigator.share({ title: 'CoLabo のプロフィール', url })
        return
      } catch (e: any) {
        // 共有メニューを閉じただけなら何もしない
        if (e?.name === 'AbortError') return
      }
    }
    try {
      await navigator.clipboard.writeText(url)
      setCopied(true)
      setTimeout(() => setCopied(false), 2500)
    } catch {
      window.prompt('このリンクをコピーしてください', url)
    }
  }

  return (
    <Button type="button" size="sm" variant="outline" onClick={share} className="gap-1.5">
      {copied ? <Check className="size-3.5" /> : <Share2 className="size-3.5" />}
      <span aria-live="polite">{copied ? 'コピーしました' : '共有'}</span>
    </Button>
  )
}
