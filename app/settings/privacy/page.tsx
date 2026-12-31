'use client'

import Link from 'next/link'
import { BackLink } from '@/components/labomate/back-link'
import { PrivacySettingsCard } from '@/components/labomate/privacy-settings'
import { useAuth } from '@/lib/auth-context'

export default function PrivacySettingsPage() {
  const { user, loading } = useAuth()

  return (
    <div className="min-h-dvh bg-background text-foreground pb-24">
      <div className="border-b bg-card/40 backdrop-blur px-4 py-3 sm:px-8 sticky top-0 z-30">
        <div className="mx-auto max-w-3xl">
          <BackLink className="flex w-fit items-center gap-1.5 text-xs text-muted-foreground hover:text-foreground font-medium" />
        </div>
      </div>

      <main className="mx-auto max-w-3xl px-4 py-6 sm:px-8">
        {loading ? (
          <p className="text-xs text-muted-foreground">読み込み中...</p>
        ) : user ? (
          <PrivacySettingsCard key={user.id} userId={user.id} />
        ) : (
          <p className="text-xs text-muted-foreground">
            プライバシー設定を変えるには
            <Link href="/login" className="mx-1 font-bold text-primary underline">
              ログイン
            </Link>
            してください。
          </p>
        )}
      </main>
    </div>
  )
}
