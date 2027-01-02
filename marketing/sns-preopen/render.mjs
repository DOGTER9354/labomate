// cards.html の各カードを images/ に PNG で書き出し、画像と sns_copy_ready.md を検査する。
// 使い方: node render.mjs（Playwright と Chromium が必要。フォントは Google Fonts から読む）
import { createRequire } from 'node:module'
import { readFileSync, existsSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import path from 'node:path'

const { chromium } = createRequire(import.meta.url)('playwright')
const dir = path.dirname(fileURLToPath(import.meta.url))
const BANNED = /labo\s*coin|コイン|ポイント|equen|eqn|\bLC\b|稼げ|稼ぐ|バイト|高単価|謝礼|報酬|本番稼働|大学公式|大学の公式(?!サービスではありません)|公認|\bcoins?\b|\bpoints?\b|reward|\bpaid\b|\bearn|\bjobs?\b|(?<!not an )official/i
const errors = []

const browser = await chromium.launch(
  process.env.HTTPS_PROXY ? { proxy: { server: process.env.HTTPS_PROXY } } : {}
)
const page = await browser.newPage({ viewport: { width: 3400, height: 1500 } })
await page.goto('file://' + path.join(dir, 'cards.html'), { waitUntil: 'networkidle' })
await page.evaluate(() => document.fonts.ready)

// 読み込めないまま書き出すと別の字体になるので止める
const fonts = await page.evaluate(() => {
  const loaded = new Set([...document.fonts].filter((f) => f.status === 'loaded').map((f) => f.family.replace(/"/g, '') + f.weight))
  return ['500', '700', '900'].filter((w) => !loaded.has('Noto Sans JP' + w))
})
if (fonts.length) throw new Error('Noto Sans JP を読み込めません: ' + fonts)

for (const card of await page.locator('.card').all()) {
  const id = await card.getAttribute('id')
  const found = await card.evaluate((el) => {
    const out = []
    const c = el.getBoundingClientRect()
    const boxes = []
    const walk = document.createTreeWalker(el, NodeFilter.SHOW_TEXT)
    for (let n; (n = walk.nextNode()); ) {
      if (!n.textContent.trim()) continue
      const r = document.createRange()
      r.selectNodeContents(n)
      // 行間ぶんの重なりを誤検知しないよう、上下を少し詰める
      for (const b of r.getClientRects()) {
        const s = b.height * 0.18
        boxes.push({ t: n.textContent, l: b.left, r: b.right, top: b.top + s, b: b.bottom - s })
      }
      const box = n.parentElement.closest('.top, .body').getBoundingClientRect()
      const b = r.getBoundingClientRect()
      if (b.left < box.left + 40 || b.right > box.right - 40 || b.top < c.top + 30 || b.bottom > c.bottom - 30) out.push('はみ出し: ' + n.textContent)
      if (r.getClientRects().length > 1) out.push('意図しない改行: ' + n.textContent)
    }
    boxes.forEach((a, i) => boxes.slice(i + 1).forEach((d) => {
      if (a.l < d.r && d.l < a.r && a.top < d.b && d.top < a.b) out.push(`重なり: ${a.t} / ${d.t}`)
    }))
    const body = el.querySelector('.body')
    for (const img of el.querySelectorAll('img')) {
      if (!img.naturalWidth) out.push('画像を読み込めない: ' + img.src)
      if (img.getBoundingClientRect().bottom < c.bottom) out.push('実機画面の高さが足りない: ' + img.src)
    }
    if (body && body.scrollHeight > body.clientHeight) out.push('本文の高さが超過')
    return out
  })
  const text = await card.innerText()
  if (BANNED.test(text)) found.push('禁止表現: ' + text.match(BANNED)[0])
  found.forEach((f) => errors.push(`${id}: ${f}`))
  await card.screenshot({ path: path.join(dir, 'images', id + '.png') })
  const { width, height } = await card.boundingBox()
  console.log(`${id}.png ${width}x${height}`)
}
await browser.close()

// コピー文: ```<id> min-max のブロックだけが投稿される文章
const md = path.join(dir, 'sns_copy_ready.md')
if (existsSync(md)) {
  for (const [, id, min, max, body] of readFileSync(md, 'utf8').matchAll(/```(\S+) (\d+)-(\d+)\n([\s\S]*?)\n```/g)) {
    const chars = (s) => [...s].length
    // 文字数は URL と改行を除いて数える。X の上限（全角2・半角1・URL 23で280）は別に見る
    const n = id.startsWith('x_post') ? chars(body.replace(/https?:\S+/g, '').replace(/\s/g, '')) : chars(body)
    const weight = [...body.replace(/https?:\S+/g, 'u'.repeat(23))].reduce((s, ch) => s + (ch.codePointAt(0) < 0x1100 ? 1 : 2), 0)
    console.log(`${id}: ${n}字${/^x_(post|reply)/.test(id) ? ` / X換算 ${weight}/280` : ''}`)
    if (n < +min || n > +max) errors.push(`${id}: ${n}字（${min}〜${max}字）`)
    if (/^x_(post|reply)/.test(id) && weight > 280) errors.push(`${id}: X の上限超過 ${weight}`)
    if (BANNED.test(body)) errors.push(`${id}: 禁止表現 ${body.match(BANNED)[0]}`)
  }
}

console.log(errors.length ? 'NG\n' + errors.join('\n') : 'OK: はみ出し・重なり・禁止表現・字数の問題なし')
process.exit(errors.length ? 1 : 0)
