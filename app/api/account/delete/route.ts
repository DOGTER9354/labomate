import { NextResponse } from 'next/server'
import type { SupabaseClient } from '@supabase/supabase-js'
import { getAdminClient, AdminConfigError } from '@/lib/supabase-admin'
import { getAuthenticatedUser } from '@/lib/academic-server'
import { DELETE_ACCOUNT_CONFIRM, DELETED_USER_EMAIL, DELETED_USER_NAME } from '@/lib/account'
import { isUpcomingBooking } from '@/lib/slot-time'

const fail = (error: string, status: number) => NextResponse.json({ error }, { status })
const BUCKET = 'experiment-images'

/** 失敗したら中断する。もう一度実行すれば続きから消せる */
function check<T>(result: { data: T; error: any }): T {
  if (result.error) throw result.error
  return result.data
}

async function removeImages(admin: SupabaseClient, userId: string) {
  for (;;) {
    const files = check(await admin.storage.from(BUCKET).list(userId, { limit: 100 }))
    if (!files?.length) return
    const removed = check(
      await admin.storage.from(BUCKET).remove(files.map((f) => `${userId}/${f.name}`))
    )
    if (!removed?.length) throw new Error('画像を削除できませんでした')
  }
}

/** 退会。過去の参加記録と募集は名前を消して残し、それ以外は削除する */
export async function POST(request: Request) {
  try {
    const user = await getAuthenticatedUser(request)
    if (!user) return fail('ログインが必要です。ログインし直してください。', 401)

    const body = await request.json()
    if (body.confirm !== DELETE_ACCOUNT_CONFIRM) {
      return fail(`「${DELETE_ACCOUNT_CONFIRM}」と入力してください。`, 400)
    }

    const admin = getAdminClient()
    const columns = 'id, experiment_id, status, slot_id, slot_time, format, applied_at'

    // 古い予約はメールアドレスだけで紐づいていることがある。アカウント ID がある予約は、
    // メールが同じでも別の人のもの（メールを変えた人の予約）なので含めない
    const byId = check(await admin.from('applications').select(columns).eq('applicant_id', user.id))
    const byEmail = user.email
      ? check(await admin.from('applications').select(columns).is('applicant_id', null).eq('applicant_email', user.email))
      : []
    const myApps = [...new Map([...(byId || []), ...(byEmail || [])].map((a) => [a.id, a])).values()]
    const myAppIds = new Set(myApps.map((a) => a.id))

    const myPostings =
      check(
        await admin
          .from('experiments')
          .select('id, title, is_long_term, expiry_hours, withdrawn_at')
          .eq('created_by', user.id)
      ) || []

    // 参加予定の人がいる募集があれば退会できない（自動で知らせる手段がないため）
    const activePostings = myPostings.filter((e) => !e.withdrawn_at)
    if (activePostings.length > 0) {
      const others =
        check(
          await admin
            .from('applications')
            .select(columns)
            .in('experiment_id', activePostings.map((e) => e.id))
        ) || []
      const blocking = activePostings.filter((exp) =>
        others.some(
          (a) => a.experiment_id === exp.id && !myAppIds.has(a.id) && isUpcomingBooking(a, exp)
        )
      )
      if (blocking.length > 0) {
        const titles = blocking.map((e) => `「${e.title}」`).join('、')
        return fail(
          `参加予定の人がいる募集があるため、退会できません：${titles}。参加者に連絡したうえで、募集を取り下げてください。`,
          409
        )
      }
    }

    // 自分の募集は非表示にして、連絡先と参加者限定の情報を消す
    if (myPostings.length > 0) {
      const ids = myPostings.map((e) => e.id)
      check(
        await admin
          .from('experiments')
          .update({ withdrawn_at: new Date().toISOString() })
          .eq('created_by', user.id)
          .is('withdrawn_at', null)
      )
      check(
        await admin
          .from('experiments')
          .update({ contact: '', professor: '', participant_guide: '', image_paths: [] })
          .eq('created_by', user.id)
      )
      check(await admin.from('experiment_guides').delete().in('experiment_id', ids))
      check(await admin.from('experiment_completion_codes').delete().in('experiment_id', ids.map(String)))
    }

    // 自分の予約：これから参加する分はキャンセルし、記録は名前を消して残す
    if (myApps.length > 0) {
      const expIds = [...new Set(myApps.map((a) => a.experiment_id).filter(Boolean))]
      const exps =
        check(
          await admin.from('experiments').select('id, is_long_term, expiry_hours').in('id', expIds)
        ) || []
      const upcoming = myApps.filter((a) =>
        isUpcomingBooking(a, exps.find((e) => e.id === a.experiment_id))
      )
      if (upcoming.length > 0) {
        check(
          await admin
            .from('applications')
            .update({ status: 'キャンセル済み' })
            .in('id', upcoming.map((a) => a.id))
        )
      }
      check(await admin.from('application_memos').delete().in('application_id', [...myAppIds]))
      check(
        await admin
          .from('applications')
          .update({
            applicant_id: null,
            applicant_email: DELETED_USER_EMAIL,
            applicant_name: DELETED_USER_NAME,
            applicant_name_native: DELETED_USER_NAME,
            applicant_name_english: '',
            faculty: null,
            admin_memo: '',
          })
          .in('id', [...myAppIds])
      )
    }

    check(await admin.from('inquiries').delete().eq('user_id', user.id))
    check(await admin.from('academic_verification_codes').delete().eq('user_id', user.id))
    check(await admin.from('experiment_drafts').delete().eq('user_id', user.id))
    check(await admin.from('follows').delete().or(`follower_id.eq.${user.id},followee_id.eq.${user.id}`))
    check(await admin.from('public_profiles').delete().eq('id', user.id))
    await removeImages(admin, user.id)

    // ログイン情報は最後に消す（途中で失敗しても、もう一度実行できるように）
    const { error: deleteError } = await admin.auth.admin.deleteUser(user.id)
    if (deleteError) throw deleteError

    return NextResponse.json({ success: true })
  } catch (error: any) {
    if (error instanceof AdminConfigError) {
      console.error('account delete config error:', error.message)
      return fail('現在この機能をご利用いただけません。', 503)
    }
    console.error('account delete error:', error)
    return fail('退会の処理に失敗しました。時間をおいてもう一度お試しください。', 500)
  }
}
