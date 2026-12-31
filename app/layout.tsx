import { ProfileSetup } from '@/components/labomate/profile-setup'
import { BackTracker } from '@/components/labomate/back-link'
import type { Metadata, Viewport } from 'next'
import { Inter } from 'next/font/google'
import './globals.css'
import { LanguageProvider } from '@/lib/language-context'
import { ThemeProvider } from '@/lib/theme-context'
import { AuthProvider } from '@/lib/auth-context'
import { FontSizeProvider } from '@/lib/font-size-context'
import { BottomNav } from '@/components/labomate/bottom-nav'
import { PwaInstallBanner } from '@/components/labomate/pwa-install-banner'
import { SITE_URL } from '@/lib/site'
import { UsageAnalytics } from '@/components/labomate/usage-analytics'

const inter = Inter({ subsets: ['latin'] })

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: 'CoLabo (コラボ) | 大学の研究・プロジェクト共創プラットフォーム',
  description: 'SFC発の被験者募集＆プロジェクトメンバーマッチングプラットフォーム',
  manifest: '/manifest.json',
  appleWebApp: {
    capable: true,
    statusBarStyle: 'black-translucent',
    title: 'CoLabo',
  },
  icons: {
    icon: '/colabo-icon-192.png',
    shortcut: '/colabo-icon-192.png',
    apple: '/colabo-icon-180.png',
  },
  openGraph: {
    title: 'CoLabo (コラボ) | 大学の研究・プロジェクト共創プラットフォーム',
    description: 'SFC発の被験者募集＆プロジェクトマッチングプラットフォーム',
    url: SITE_URL,
    siteName: 'CoLabo',
    images: [
      {
        url: '/colabo-icon-512.png',
        width: 512,
        height: 512,
        alt: 'CoLabo Logo',
      },
    ],
    locale: 'ja_JP',
    type: 'website',
  },
  twitter: {
    card: 'summary',
    title: 'CoLabo (コラボ)',
    description: '大学の研究・プロジェクト共創プラットフォーム',
    images: ['/colabo-icon-512.png'],
  },
}

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  themeColor: '#09090b',
}

export default function RootLayout({
  children,
}: {
  children: React.ReactNode
}) {
  return (
    <html lang="ja" suppressHydrationWarning className="overflow-x-hidden">
      <head>
        {/* 描画前に保存済みテーマを適用し、ダーク/ライトのちらつきを防ぐ（lib/theme-context.tsx と同じ判定） */}
        <script
          dangerouslySetInnerHTML={{
            __html: `(function(){try{var m=localStorage.getItem('labomate_theme_mode');var d=m==='dark'||((m!=='light')&&window.matchMedia('(prefers-color-scheme: dark)').matches);var r=document.documentElement;r.classList.toggle('dark',d);r.classList.toggle('light',!d);}catch(e){}})();`,
          }}
        />
      </head>
      <body className={`${inter.className} min-h-dvh w-full overflow-x-hidden bg-background text-foreground antialiased selection:bg-primary/20`}>
        <ThemeProvider>
          <FontSizeProvider>
            <AuthProvider>
              <LanguageProvider>
                {children}
                <PwaInstallBanner />
                <BottomNav />
                <BackTracker />
                <ProfileSetup />
              </LanguageProvider>
            </AuthProvider>
          </FontSizeProvider>
        </ThemeProvider>
        <UsageAnalytics />
      </body>
    </html>
  )
}