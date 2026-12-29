'use client'

import { useEffect, useRef, useState, type ReactNode } from 'react'

export interface Remaining {
  text: string
  isUrgent: boolean
  isExpired: boolean
}

function formatRemainingTime(appliedAt: string, expiryHours: number, nowMs: number): Remaining {
  if (expiryHours <= 0) {
    return { text: '無制限', isUrgent: false, isExpired: false }
  }
  const deadlineMs = new Date(appliedAt).getTime() + expiryHours * 60 * 60 * 1000
  const diffMs = deadlineMs - nowMs
  if (diffMs <= 0) {
    return { text: '期限切れ', isUrgent: true, isExpired: true }
  }
  const totalSec = Math.floor(diffMs / 1000)
  const days = Math.floor(totalSec / 86400)
  const hours = Math.floor((totalSec % 86400) / 3600)
  const mins = Math.floor((totalSec % 3600) / 60)
  const secs = totalSec % 60

  const pad = (n: number) => String(n).padStart(2, '0')
  const text =
    days > 0
      ? `${days}日 ${hours}時間${pad(mins)}分${pad(secs)}秒`
      : hours > 0
      ? `${hours}時間${pad(mins)}分${pad(secs)}秒`
      : `${mins}分${pad(secs)}秒`

  return { text, isUrgent: diffMs < 60 * 60 * 1000, isExpired: false }
}

interface RemainingTimeProps {
  appliedAt: string
  /** 0以下は期限なし */
  expiryHours: number
  /** 表示中に期限が切れたときに1回だけ呼ぶ */
  onExpire: () => void
  children: (remaining: Remaining) => ReactNode
}

/** 回答の残り時間。毎秒の描き直しをこの中だけにする */
export function RemainingTime({ appliedAt, expiryHours, onExpire, children }: RemainingTimeProps) {
  const [nowMs, setNowMs] = useState(() => Date.now())
  const onExpireRef = useRef(onExpire)
  onExpireRef.current = onExpire

  useEffect(() => {
    const deadlineMs = new Date(appliedAt).getTime() + expiryHours * 60 * 60 * 1000
    setNowMs(Date.now())
    if (expiryHours <= 0 || Date.now() >= deadlineMs) return
    const timer = setInterval(() => {
      const now = Date.now()
      setNowMs(now)
      if (now >= deadlineMs) {
        clearInterval(timer)
        onExpireRef.current()
      }
    }, 1000)
    return () => clearInterval(timer)
  }, [appliedAt, expiryHours])

  return <>{children(formatRemainingTime(appliedAt, expiryHours, nowMs))}</>
}
