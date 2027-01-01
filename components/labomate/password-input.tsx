'use client'

import { useState, type ComponentProps } from 'react'
import { Eye, EyeOff } from 'lucide-react'
import { Input } from '@/components/ui/input'
import { useLanguage } from '@/lib/language-context'

/** 右のボタンで、入力中のパスワードを表示・非表示できる入力欄 */
export function PasswordInput({ className = '', ...props }: Omit<ComponentProps<typeof Input>, 'type'>) {
  const { language } = useLanguage()
  const [visible, setVisible] = useState(false)
  const label =
    language === 'ja'
      ? visible ? 'パスワードを隠す' : 'パスワードを表示'
      : visible ? 'Hide password' : 'Show password'

  return (
    <div className="relative">
      <Input {...props} type={visible ? 'text' : 'password'} className={`${className} pr-10`} />
      <button
        type="button"
        onClick={() => setVisible((prev) => !prev)}
        aria-label={label}
        aria-pressed={visible}
        title={label}
        className="absolute right-1 top-1/2 -translate-y-1/2 rounded-md p-1.5 text-muted-foreground hover:text-foreground"
      >
        {visible ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
      </button>
    </div>
  )
}
