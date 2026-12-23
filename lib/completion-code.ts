// オンライン回答の「完了コード」（合言葉）。募集者がフォーム送信後の画面に表示し、参加者が入力する。
export const COMPLETION_CODE_MIN = 4
export const COMPLETION_CODE_MAX = 32
export const COMPLETION_CODE_MAX_ATTEMPTS = 10

// 見間違えやすい 0/O・1/I/L は使わない
const CODE_ALPHABET = '23456789ABCDEFGHJKMNPQRSTUVWXYZ'
const CODE_LENGTH = 6

export function generateCompletionCode(): string {
  const values = crypto.getRandomValues(new Uint32Array(CODE_LENGTH))
  return Array.from(values, (v) => CODE_ALPHABET[v % CODE_ALPHABET.length]).join('')
}

/** 全角英数字・大文字小文字・前後や途中の空白の違いは同じコードとして扱う */
export function normalizeCompletionCode(value: unknown): string {
  return String(value ?? '').normalize('NFKC').replace(/\s+/g, '').toUpperCase()
}
