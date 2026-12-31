'use client'

// ログインした人の公開プロフィールがなければ作る（画面には何も出さない）
import { useEffect } from 'react'
import { useAuth } from '@/lib/auth-context'
import { ensurePublicProfile } from '@/lib/public-profile'

export function ProfileSetup() {
  const { user } = useAuth()

  useEffect(() => {
    if (!user) return
    ensurePublicProfile(user.id).catch((e) => console.warn('Failed to set up public profile:', e))
  }, [user?.id])

  return null
}
