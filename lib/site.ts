// 本番の URL（OGP・カレンダーなど、ブラウザの location が使えない場所で使う）
export const SITE_URL = (process.env.NEXT_PUBLIC_SITE_URL || 'https://app.colabohub.com').replace(/\/+$/, '')
