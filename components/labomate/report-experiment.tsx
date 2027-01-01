'use client'

import { useState } from 'react'
import Link from 'next/link'
import { Flag, Loader2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { useAuth } from '@/lib/auth-context'
import { supabase } from '@/lib/supabase'
import { loginHref } from '@/lib/login-return'
import { REPORT_DETAIL_MAX, REPORT_REASONS } from '@/lib/report'

/** 募集の詳細の下に置く通報フォーム。募集を切り替えたら key で作り直す */
export function ReportExperiment({ experimentId }: { experimentId: string }) {
  const { user } = useAuth()
  const [open, setOpen] = useState(false)
  const [reason, setReason] = useState('')
  const [detail, setDetail] = useState('')
  const [sending, setSending] = useState(false)
  const [sent, setSent] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const handleSend = async () => {
    setSending(true)
    setError(null)
    try {
      const { data } = await supabase.auth.getSession()
      const res = await fetch('/api/report', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${data.session?.access_token ?? ''}`,
        },
        body: JSON.stringify({ experimentId, reason, detail }),
      })
      const result = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(result.error || '通報の送信に失敗しました。')
      setSent(true)
    } catch (err: any) {
      setError(err.message || '通報の送信に失敗しました。')
    } finally {
      setSending(false)
    }
  }

  if (sent) {
    return (
      <p className="text-[11px] text-muted-foreground text-center">
        通報を受け付けました。運営が内容を確認します。
      </p>
    )
  }

  return (
    <div className="space-y-2">
      <div className="flex justify-center">
        <button
          type="button"
          onClick={() => setOpen((v) => !v)}
          aria-expanded={open}
          className="flex items-center gap-1 text-[11px] text-muted-foreground hover:text-destructive"
        >
          <Flag className="size-3" />
          <span>この募集を通報する</span>
        </button>
      </div>

      {open &&
        (!user ? (
          <p className="text-[11px] text-muted-foreground text-center">
            通報するには<Link href={loginHref({ kind: 'exp', id: experimentId })} className="text-primary underline">ログイン</Link>
            が必要です。
          </p>
        ) : (
          <div className="p-3 rounded-xl border bg-muted/20 space-y-2 text-xs">
            <select
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              aria-label="通報の理由"
              className="w-full h-9 rounded-md border border-input bg-background px-3 text-xs"
            >
              <option value="">理由を選んでください</option>
              {REPORT_REASONS.map((r) => (
                <option key={r} value={r}>
                  {r}
                </option>
              ))}
            </select>
            <textarea
              value={detail}
              onChange={(e) => setDetail(e.target.value)}
              maxLength={REPORT_DETAIL_MAX}
              rows={3}
              placeholder="詳しい状況（任意）"
              aria-label="通報の詳細"
              className="w-full rounded-md border border-input bg-background px-3 py-2 text-xs"
            />
            {error && <p className="text-destructive">{error}</p>}
            <div className="flex items-center justify-between gap-2">
              <p className="text-[10px] text-muted-foreground">募集者には、通報者は伝わりません。</p>
              <Button
                size="sm"
                type="button"
                variant="destructive"
                disabled={!reason || sending}
                onClick={handleSend}
                className="text-xs font-bold gap-1"
              >
                {sending && <Loader2 className="size-3.5 animate-spin" />}
                通報する
              </Button>
            </div>
          </div>
        ))}
    </div>
  )
}
