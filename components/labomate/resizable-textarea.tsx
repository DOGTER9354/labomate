'use client'

import { useRef, type ComponentProps } from 'react'
import { useLanguage } from '@/lib/language-context'

const MIN_HEIGHT = 80
const MAX_HEIGHT = 600
const KEY_STEP = 40

/**
 * 下のつまみを引っ張って高さを変えられる入力欄。
 * ブラウザ標準のリサイズはスマホ（iPhone の Safari など）で使えないため、自前で用意している。
 */
export function ResizableTextarea({ className = '', ...props }: ComponentProps<'textarea'>) {
  const { language } = useLanguage()
  const ref = useRef<HTMLTextAreaElement>(null)
  const drag = useRef<{ y: number; height: number } | null>(null)

  const setHeight = (height: number) => {
    if (ref.current) ref.current.style.height = `${Math.min(MAX_HEIGHT, Math.max(MIN_HEIGHT, height))}px`
  }

  return (
    <div>
      <textarea ref={ref} {...props} className={`block resize-none ${className}`} />
      <button
        type="button"
        aria-label={language === 'ja' ? '入力欄の高さを変える（上下の矢印キーでも変えられます）' : 'Resize the text box (arrow keys also work)'}
        className="flex h-6 w-full cursor-ns-resize touch-none items-center justify-center rounded-md hover:bg-muted/60"
        onPointerDown={(e) => {
          if (!ref.current) return
          e.preventDefault()
          e.currentTarget.setPointerCapture(e.pointerId)
          drag.current = { y: e.clientY, height: ref.current.offsetHeight }
        }}
        onPointerMove={(e) => {
          if (drag.current) setHeight(drag.current.height + e.clientY - drag.current.y)
        }}
        onPointerUp={() => (drag.current = null)}
        onPointerCancel={() => (drag.current = null)}
        onKeyDown={(e) => {
          if (e.key !== 'ArrowUp' && e.key !== 'ArrowDown') return
          e.preventDefault()
          if (ref.current) setHeight(ref.current.offsetHeight + (e.key === 'ArrowDown' ? KEY_STEP : -KEY_STEP))
        }}
      >
        <span className="h-1 w-10 rounded-full bg-muted-foreground/40" />
      </button>
    </div>
  )
}
