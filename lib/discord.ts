/** 運営の Discord へ通知する（サーバー専用）。失敗しても呼び出し元は止めない */
export async function notifyDiscord(
  title: string,
  color: number,
  fields: { name: string; value: string; inline?: boolean }[]
): Promise<void> {
  const webhookUrl = process.env.DISCORD_INQUIRY_WEBHOOK_URL
  if (!webhookUrl) return

  const nowText = new Date().toLocaleString('ja-JP', { timeZone: 'Asia/Tokyo' })
  try {
    const res = await fetch(webhookUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        // 本文に @everyone などを書かれても通知されないようにする
        allowed_mentions: { parse: [] },
        embeds: [
          {
            title: title.slice(0, 256),
            color,
            // Discord の上限（1項目1024文字）を超えると通知全体が失敗する
            fields: fields.map((f) => ({ ...f, value: f.value.slice(0, 1024) || '（なし）' })),
            footer: { text: `CoLabo Support System · 送信日時: ${nowText}` },
          },
        ],
      }),
    })
    if (!res.ok) console.error('Discord webhook error:', res.status)
  } catch (err) {
    console.error('Discord webhook fetch error:', err)
  }
}

/** 長い本文は複数の項目に分ける */
export function longFields(name: string, text: string) {
  const parts = text.match(/[\s\S]{1,1024}/g) ?? ['']
  return parts.map((value, i) => ({ name: i === 0 ? name : `${name}（続き）`, value }))
}
