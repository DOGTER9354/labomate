// 募集ごとの「本名が必要か」の設定
export const DEFAULT_REAL_NAME_REASON = '研究倫理の手続きと名簿の確認のため'
export const MAX_REAL_NAME_REASON = 100

/** 列がない・読めない場合は、これまで通り本名を必要とする */
export const requiresRealName = (exp: any): boolean => exp?.requires_real_name !== false
