'use client'

import { useEffect, useRef, type MouseEvent } from 'react'
import { usePathname, useRouter } from 'next/navigation'
import { ArrowLeft } from 'lucide-react'
import { useLanguage } from '@/lib/language-context'

// このページを読み込んでから、アプリ内で何画面進んだか。0 なら戻り先がない
let depth = 0

/** 画面の移動を数える（layout に1つだけ置く） */
export function BackTracker() {
  const pathname = usePathname()
  const previous = useRef(pathname)
  const popped = useRef(false)

  useEffect(() => {
    const onPopState = () => {
      // ?exp= だけの変化は、画面の移動に数えない
      if (window.location.pathname !== previous.current) popped.current = true
    }
    window.addEventListener('popstate', onPopState)
    return () => window.removeEventListener('popstate', onPopState)
  }, [])

  useEffect(() => {
    if (previous.current === pathname) return
    previous.current = pathname
    depth = popped.current ? Math.max(0, depth - 1) : depth + 1
    popped.current = false
  }, [pathname])

  return null
}

/** 直前の画面に戻る。共有リンクなどで直接開いたときは fallback（ふだんは「探す」）に移動する */
export function BackLink({ className, fallback = '/' }: { className?: string; fallback?: string }) {
  const router = useRouter()
  const { language } = useLanguage()

  const handleClick = (e: MouseEvent<HTMLAnchorElement>) => {
    if (e.metaKey || e.ctrlKey || e.shiftKey) return
    e.preventDefault()
    if (depth > 0) router.back()
    else router.push(fallback)
  }

  return (
    <a href={fallback} onClick={handleClick} className={className}>
      <ArrowLeft className="size-4" />
      <span>{language === 'ja' ? '戻る' : 'Back'}</span>
    </a>
  )
}
