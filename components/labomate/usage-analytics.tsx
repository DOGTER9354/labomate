'use client'

import { Analytics } from '@vercel/analytics/next'

/** 利用状況の計測（Vercel Analytics） */
export function UsageAnalytics() {
  return (
    <Analytics
      // ?exp=（限定公開の共有リンク）やログイン時の値は送らない
      beforeSend={(event) => ({ ...event, url: event.url.split(/[?#]/)[0] })}
    />
  )
}
