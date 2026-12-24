'use client'

import { useState, useEffect } from 'react'
import Link from 'next/link'
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from '@/components/ui/dialog'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Badge } from '@/components/ui/badge'
import {
  MapPin,
  Clock,
  Timer,
  CalendarRange,
  CalendarPlus,
  KeyRound,
  ShieldCheck,
  CheckCircle2,
  AlertCircle,
  Loader2,
  Calendar,
  Building2,
  Globe2,
  UserCheck,
  Lock,
  Unlock,
  Gift,
  CircleDollarSign,
  AlertTriangle,
  ExternalLink,
  HeartHandshake,
  BookmarkCheck,
  CheckSquare,
  ChevronDown,
  ChevronUp,
  Eye,
  Hand,
  ArrowRight,
  Scale,
  Share2,
  Check,
  Copy,
} from 'lucide-react'
import { Experiment } from '@/lib/experiments'
import { experimentImageUrl } from '@/lib/experiment-images'
import { fetchPublicProfile, type PublicProfile } from '@/lib/public-profile'
import { ProfileAvatar } from '@/components/labomate/public-profile-view'
import { supabase } from '@/lib/supabase'
import { normalizeCompletionCode } from '@/lib/completion-code'
import { googleCalendarUrl } from '@/lib/calendar-export'
import { buildCalendarEvents } from '@/components/labomate/participant-calendar'
import { useAuth } from '@/lib/auth-context'
import { verifyAcademicEmail } from '@/lib/academic-auth'

interface ExperimentDialogProps {
  experiment: Experiment | null
  open: boolean
  onOpenChange: (open: boolean) => void
  bookedSlotId?: string
  onConfirm?: (experimentId: string, slotId: string) => void
}

const PROFILE_STORAGE_KEY = 'labomate_user_profile'

function formatRemainingTime(
  appliedAt: string,
  expiryHours: number,
  nowMs: number
): { text: string; isUrgent: boolean; isExpired: boolean } {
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

function formatAppliedDateTime(dateStr: string): string {
  try {
    return new Date(dateStr).toLocaleString('ja-JP', {
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
    })
  } catch {
    return dateStr
  }
}

function isSlotExpired(timeStr: string): boolean {
  if (!timeStr) return false
  try {
    const now = new Date()
    const currentYear = now.getFullYear()

    const matchSlash = timeStr.match(/(\d{1,2})\/(\d{1,2}).*?(\d{1,2}):(\d{2})/)
    if (matchSlash) {
      const month = parseInt(matchSlash[1], 10) - 1
      const day = parseInt(matchSlash[2], 10)
      const hours = parseInt(matchSlash[3], 10)
      const minutes = parseInt(matchSlash[4], 10)

      let slotDate = new Date(currentYear, month, day, hours, minutes)
      if (now.getMonth() === 11 && month === 0) {
        slotDate.setFullYear(currentYear + 1)
      } else if (now.getMonth() === 0 && month === 11) {
        slotDate.setFullYear(currentYear - 1)
      }
      return now.getTime() > slotDate.getTime()
    }

    const matchIso = timeStr.match(/(\d{4})-(\d{1,2})-(\d{1,2}).*?(\d{1,2}):(\d{2})/)
    if (matchIso) {
      const year = parseInt(matchIso[1], 10)
      const month = parseInt(matchIso[2], 10) - 1
      const day = parseInt(matchIso[3], 10)
      const hours = parseInt(matchIso[4], 10)
      const minutes = parseInt(matchIso[5], 10)
      const slotDate = new Date(year, month, day, hours, minutes)
      return now.getTime() > slotDate.getTime()
    }
  } catch (e) {
    console.error('Error parsing slot date:', e)
  }
  return false
}

// テキスト内のURLを自動リンク化して表示するヘルパー
function renderTextWithLinks(text: string) {
  const urlRegex = /(https?:\/\/[^\s]+)/g
  const parts = text.split(urlRegex)
  return parts.map((part, i) => {
    if (part.match(urlRegex)) {
      return (
        <a
          key={i}
          href={part}
          target="_blank"
          rel="noopener noreferrer"
          className="text-primary underline font-semibold break-all hover:opacity-80 inline-flex items-center gap-0.5"
        >
          <span>{part}</span>
          <ExternalLink className="size-3 inline shrink-0" />
        </a>
      )
    }
    return <span key={i}>{part}</span>
  })
}

export function ExperimentDialog({
  experiment,
  open,
  onOpenChange,
  bookedSlotId,
  onConfirm,
}: ExperimentDialogProps) {
  const { user } = useAuth()

  const [selectedSlotId, setSelectedSlotId] = useState<string | null>(null)
  const [loading, setLoading] = useState(false)
  const [appliedSuccess, setAppliedSuccess] = useState(false)
  const [successMessage, setSuccessMessage] = useState('応募が完了しました！')
  // 予約完了画面に出す「Googleカレンダーに追加」のURL（日時がない予約は null）
  const [calendarUrl, setCalendarUrl] = useState<string | null>(null)
  const [errorMessage, setErrorMessage] = useState<string | null>(null)
  const [copiedShareUrl, setCopiedShareUrl] = useState(false)
  const [copiedGuide, setCopiedGuide] = useState(false)
  const [participantGuide, setParticipantGuide] = useState('')
  const [nowMs, setNowMs] = useState(() => Date.now())

  const [userBookedSlots, setUserBookedSlots] = useState<{ id?: string; time?: string; status?: string }[]>([])
  const [existingOnlineApp, setExistingOnlineApp] = useState<any | null>(null)
  const [allUserAppsForThisExp, setAllUserAppsForThisExp] = useState<any[]>([])

  const [hasOpenedForm, setHasOpenedForm] = useState(false)
  const [hasSubmittedSurvey, setHasSubmittedSurvey] = useState(false)
  const [completionCode, setCompletionCode] = useState('')
  // null は確認中（確認できないうちは完了を記録させない）
  const [requiresCode, setRequiresCode] = useState<boolean | null>(null)
  const [codeCheckFailed, setCodeCheckFailed] = useState(false)

  const [realNameNative, setRealNameNative] = useState('')
  const [realNameEnglish, setRealNameEnglish] = useState('')
  const [userDominantHand, setUserDominantHand] = useState('設定なし')
  const [userVision, setUserVision] = useState('設定なし')
  const [userGender, setUserGender] = useState('設定なし')
  const [hasExistingRealName, setHasExistingRealName] = useState(false)
  const [loadingProfile, setLoadingProfile] = useState(false)
  const [isKeioVerified, setIsKeioVerified] = useState(false)

  const [checkedAgreements, setCheckedAgreements] = useState<Record<string, boolean>>({})
  const [isConditionsExpanded, setIsConditionsExpanded] = useState(true)

  useEffect(() => {
    if (!open || !existingOnlineApp) return
    setNowMs(Date.now())
    const timer = setInterval(() => {
      setNowMs(Date.now())
    }, 1000)
    return () => clearInterval(timer)
  }, [open, existingOnlineApp])

  // 一覧の読み込み後にコードが設定されることがあるので、開くたびに確認する
  useEffect(() => {
    if (!open || !experiment) return
    let cancelled = false
    setRequiresCode(null)
    setCodeCheckFailed(false)
    supabase
      .rpc('get_shared_experiment', { p_id: experiment.id })
      .maybeSingle<{ has_completion_code: boolean }>()
      .then(({ data, error }) => {
        if (cancelled) return
        if (error) {
          console.error('Failed to check completion code setting:', error)
          setCodeCheckFailed(true)
          return
        }
        setRequiresCode(Boolean(data?.has_completion_code))
      })
    return () => {
      cancelled = true
    }
  }, [open, experiment])

  useEffect(() => {
    if (!open || !user || !experiment) return

    const fetchCurrentBookings = async () => {
      try {
        const { data, error } = await supabase
          .from('applications')
          .select('id, slot_id, slot_time, status, applied_at')
          .eq('experiment_id', experiment.id)
          .or(`applicant_id.eq.${user.id},applicant_email.eq.${user.email}`)
          .neq('status', 'キャンセル済み')
          .neq('status', '中止・募集終了')
          .neq('status', '期限切れ（未回答）')

        if (!error && data) {
          setAllUserAppsForThisExp(data)
          setUserBookedSlots(
            data.map((d) => ({
              id: d.slot_id ? String(d.slot_id) : undefined,
              time: d.slot_time || undefined,
              status: d.status,
            }))
          )
          const onlineApp = data.find((d) => d.slot_id === 'online_survey' || d.slot_time === 'オンライン回答')
          setExistingOnlineApp(onlineApp || null)
        }
      } catch (e) {
        console.error('Failed to fetch existing bookings for experiment:', e)
      }
    }

    fetchCurrentBookings()
  }, [open, user, experiment])

  useEffect(() => {
    if (!open || !user) return

    const fetchUserProfile = async () => {
      setLoadingProfile(true)
      try {
        let nativeName = ''
        let englishName = ''
        let dominantHand = '設定なし'
        let vision = '設定なし'
        let gender = '設定なし'
        let verified = false

        const emailCheck = verifyAcademicEmail(user.email)
        if (emailCheck?.isVerified) {
          verified = true
        }

        try {
          const cachedProfile = localStorage.getItem(PROFILE_STORAGE_KEY)
          if (cachedProfile) {
            const parsed = JSON.parse(cachedProfile)
            if (parsed.realNameNative) nativeName = parsed.realNameNative
            if (parsed.realNameEnglish) englishName = parsed.realNameEnglish
            if (parsed.dominantHand) dominantHand = parsed.dominantHand
            if (parsed.vision) vision = parsed.vision
            if (parsed.gender) gender = parsed.gender
          }
        } catch (e) {}

        try {
          const { data, error } = await supabase
            .from('user_profiles')
            .select('*')
            .eq('id', user.id)
            .single()

          if (!error && data) {
            if (data.real_name_native) nativeName = data.real_name_native
            if (data.real_name_english) englishName = data.real_name_english
            if (data.dominant_hand) dominantHand = data.dominant_hand
            if (data.vision) vision = data.vision
            if (data.gender) gender = data.gender

            if (data.is_academic_verified) {
              verified = true
            } else if (data.is_academic_verified === false && !emailCheck?.isVerified) {
              verified = false
            }
          }
        } catch (dbErr) {
          console.error('Failed to load user_profiles:', dbErr)
        }

        setRealNameNative(nativeName)
        setRealNameEnglish(englishName)
        setUserDominantHand(dominantHand || '設定なし')
        setUserVision(vision || '設定なし')
        setUserGender(gender || '設定なし')
        setHasExistingRealName(Boolean(nativeName.trim() && englishName.trim()))
        setIsKeioVerified(verified)
      } catch (err) {
        console.error('Failed to load profile details in dialog:', err)
      } finally {
        setLoadingProfile(false)
      }
    }

    fetchUserProfile()
  }, [open, user])

  useEffect(() => {
    if (open) {
      setSelectedSlotId(null)
      setErrorMessage(null)
      setAppliedSuccess(false)
      setCalendarUrl(null)
      setHasOpenedForm(false)
      setHasSubmittedSurvey(false)
      setCompletionCode('')
      setCheckedAgreements({})
      setIsConditionsExpanded(true)
      setCopiedShareUrl(false)
      setCopiedGuide(false)
    }
  }, [open])

  // 募集者が公開プロフィールを公開していれば、募集者の行を出す
  const organizerId = experiment?.createdBy
  const [organizer, setOrganizer] = useState<{ id: string; profile: PublicProfile } | null>(null)
  useEffect(() => {
    if (!open || !organizerId) return
    let cancelled = false
    fetchPublicProfile(organizerId)
      .then((profile) => {
        if (cancelled) return
        setOrganizer(profile?.isPublic ? { id: organizerId, profile } : null)
      })
      .catch(() => {
        if (!cancelled) setOrganizer(null)
      })
    return () => {
      cancelled = true
    }
  }, [open, organizerId])

  // 参加者限定案内は別の表にあり、募集者と予約が有効な人だけが読める（予約直後にも取り直す）
  useEffect(() => {
    setParticipantGuide('')
    if (!open || !user || !experiment) return
    let cancelled = false
    supabase
      .from('experiment_guides')
      .select('guide')
      .eq('experiment_id', experiment.id)
      .maybeSingle()
      .then(({ data, error }) => {
        if (cancelled) return
        if (error) console.error('Failed to load participant guide:', error)
        setParticipantGuide(data?.guide || '')
      })
    return () => {
      cancelled = true
    }
  }, [open, user?.id, experiment?.id, appliedSuccess])

  if (!experiment) return null

  const expAny = experiment as any
  const isPrivate = Boolean(expAny.isPrivate || expAny.is_private)
  const isLongTerm = Boolean(expAny.isLongTerm || expAny.is_long_term)
  const durationSpan = expAny.durationSpan || expAny.duration_span || ''
  const participationFrequency =
    expAny.participationFrequency || expAny.participation_frequency || ''

  const isOnline = Boolean(
    expAny.survey_url ||
    expAny.surveyUrl ||
    expAny.mode === 'online' ||
    expAny.location?.includes('オンライン') ||
    expAny.format?.includes('オンライン')
  )

  const handleCopyShareLink = async () => {
    if (typeof window === 'undefined') return
    const shareUrl = `${window.location.origin}/?exp=${experiment.id}`
    try {
      await navigator.clipboard.writeText(shareUrl)
      setCopiedShareUrl(true)
      setTimeout(() => setCopiedShareUrl(false), 2500)
    } catch (e) {
      console.error('Copy failed:', e)
    }
  }

  const handleCopyGuide = async () => {
    if (!participantGuide) return
    try {
      await navigator.clipboard.writeText(participantGuide)
      setCopiedGuide(true)
      setTimeout(() => setCopiedGuide(false), 2500)
    } catch (e) {
      console.error('Copy guide failed:', e)
    }
  }

  const handleNativeShare = async () => {
    if (typeof window === 'undefined') return
    const shareUrl = `${window.location.origin}/?exp=${experiment.id}`
    const shareText = `【CoLabo 募集】${experiment.title}`

    if (navigator.share) {
      try {
        await navigator.share({
          title: shareText,
          text: shareText,
          url: shareUrl,
        })
        return
      } catch (e) {}
    } else {
      handleCopyShareLink()
    }
  }

  const surveyUrl = expAny.survey_url || expAny.surveyUrl
  const rawExpiry = expAny.expiry_hours ?? expAny.expiryHours
  const expiryHours = isLongTerm
    ? 0
    : rawExpiry !== null && rawExpiry !== undefined
    ? Number(rawExpiry)
    : 24
  const allowMultipleSlots = Boolean(expAny.allow_multiple_slots || expAny.allowMultipleSlots)

  const ethicsConditions: { id: string; label: string }[] = []
  if (expAny.filter_prior_knowledge ?? expAny.requirements?.some((r: string) => r.includes('事前知識なし'))) {
    ethicsConditions.push({
      id: 'prior_knowledge',
      label: '私はこの研究内容や仮説について、事前にゼミ等で説明を聞いたことはありません',
    })
  }
  if (expAny.filter_same_lab ?? expAny.requirements?.some((r: string) => r.includes('同研究室'))) {
    ethicsConditions.push({
      id: 'same_lab',
      label: '私は募集元の研究室・研究会に所属していません',
    })
  }

  const reqHand = expAny.required_dominant_hand || (expAny.requirements?.some((r: string) => r.includes('右利き')) ? 'right' : expAny.requirements?.some((r: string) => r.includes('左利き')) ? 'left' : 'any')
  const reqVision = expAny.required_vision || (expAny.requirements?.some((r: string) => r.includes('裸眼')) ? 'naked' : expAny.requirements?.some((r: string) => r.includes('矯正視力')) ? 'corrected' : 'any')
  const reqGender = expAny.required_gender || (expAny.requirements?.some((r: string) => r.includes('男性限定')) ? 'male' : expAny.requirements?.some((r: string) => r.includes('女性限定')) ? 'female' : 'any')

  const hasRegisteredHand = userDominantHand && userDominantHand !== '設定なし'
  const hasRegisteredVision = userVision && userVision !== '設定なし'
  const hasRegisteredGender = userGender && userGender !== '設定なし'

  const handMatched =
    reqHand === 'any' ||
    (hasRegisteredHand && ((reqHand === 'right' && userDominantHand.includes('右')) || (reqHand === 'left' && userDominantHand.includes('左'))))

  const visionMatched =
    reqVision === 'any' ||
    (hasRegisteredVision && ((reqVision === 'naked' && userVision.includes('裸眼')) || (reqVision === 'corrected' && (userVision.includes('コンタクト') || userVision.includes('メガネ')))))

  const genderMatched =
    reqGender === 'any' ||
    (hasRegisteredGender && ((reqGender === 'male' && userGender === '男性') || (reqGender === 'female' && userGender === '女性')))

  const mismatchReasons: string[] = []
  if (reqHand !== 'any' && hasRegisteredHand && !handMatched) {
    mismatchReasons.push(`利き手条件: ${reqHand === 'right' ? '右利き限定' : '左利き限定'}（あなたの登録: ${userDominantHand}）`)
  }
  if (reqVision !== 'any' && hasRegisteredVision && !visionMatched) {
    mismatchReasons.push(`視力条件: ${reqVision === 'naked' ? '裸眼限定' : '矯正視力限定（メガネ・コンタクト着用）'}（あなたの登録: ${userVision}）`)
  }
  if (reqGender !== 'any' && hasRegisteredGender && !genderMatched) {
    mismatchReasons.push(`性別条件: ${reqGender === 'male' ? '男性限定' : '女性限定'}（あなたの登録: ${userGender}）`)
  }

  const isProfileMismatched = mismatchReasons.length > 0

  const unconfiguredAgreements: { id: string; label: string; icon: any }[] = []
  if (reqHand !== 'any' && !hasRegisteredHand) {
    unconfiguredAgreements.push({
      id: 'unconf_hand',
      label: `私は【${reqHand === 'right' ? '右利き' : '左利き'}】です（プロフィール未設定のため自己申告）`,
      icon: Hand,
    })
  }
  if (reqVision !== 'any' && !hasRegisteredVision) {
    unconfiguredAgreements.push({
      id: 'unconf_vision',
      label: `私は【${reqVision === 'naked' ? '裸眼' : '矯正視力（メガネ・コンタクト着用）'}】の条件を満たしています（プロフィール未設定のため自己申告）`,
      icon: Eye,
    })
  }
  if (reqGender !== 'any' && !hasRegisteredGender) {
    unconfiguredAgreements.push({
      id: 'unconf_gender',
      label: `私は【${reqGender === 'male' ? '男性' : '女性'}】です（プロフィール未設定のため自己申告）`,
      icon: Scale,
    })
  }

  const customList: string[] = Array.isArray(expAny.custom_qualifications)
    ? expAny.custom_qualifications
    : []

  const allManualAgreements = [
    ...ethicsConditions,
    ...unconfiguredAgreements.map((u) => ({ id: u.id, label: u.label })),
    ...customList.map((q, idx) => ({ id: `custom_${idx}`, label: q })),
  ]

  const totalConditionsCount =
    ethicsConditions.length +
    (reqHand !== 'any' ? 1 : 0) +
    (reqVision !== 'any' ? 1 : 0) +
    (reqGender !== 'any' ? 1 : 0) +
    customList.length

  const isAllManualAgreed = allManualAgreements.every((req) => Boolean(checkedAgreements[req.id]))
  const isAllConditionsSatisfied = isAllManualAgreed && !isProfileMismatched

  const isOnlineReserved = Boolean(
    existingOnlineApp && (existingOnlineApp.status === '確定' || existingOnlineApp.status?.includes('回答中'))
  )
  const isOnlineCompleted = Boolean(
    existingOnlineApp && (
      existingOnlineApp.status?.includes('回答完了') ||
      existingOnlineApp.status?.includes('完了') ||
      existingOnlineApp.status?.includes('無効')
    )
  )

  const hasInPersonBooking = userBookedSlots.length > 0 && !isOnline

  const isConfirmedParticipant =
    allUserAppsForThisExp.length > 0 ||
    Boolean(bookedSlotId)

  const remainingInfo =
    isOnline && !isLongTerm && isOnlineReserved && existingOnlineApp?.applied_at
      ? formatRemainingTime(existingOnlineApp.applied_at, expiryHours, nowMs)
      : null

  const isBlockedBySingleSlotRule = !allowMultipleSlots && hasInPersonBooking
  const isBlockedOnlineNewEntry = !allowMultipleSlots && isOnline && allUserAppsForThisExp.length > 0 && !isOnlineReserved
  const isBlockedLongTermOnline = isOnline && isLongTerm && isOnlineReserved

  const requiresKeioBadge = Boolean(expAny.requires_keio_badge || expAny.requiresKeioBadge)
  const isBlockedByKeioRule = !loadingProfile && requiresKeioBadge && !isKeioVerified

  const handleOpenExternalForm = () => {
    if (surveyUrl) {
      setHasOpenedForm(true)
      window.open(surveyUrl, '_blank', 'noopener,noreferrer')
    }
  }

  const handleApply = async () => {
    setErrorMessage(null)

    if (!user) {
      setErrorMessage('参加するにはログインが必要です。')
      return
    }

    if (isBlockedByKeioRule) {
      setErrorMessage('この実験は慶應認証バッジ保有者限定です。マイページで大学メール認証を完了してください。')
      return
    }

    if (isProfileMismatched) {
      setErrorMessage(`参加条件に一致していないため応募できません: ${mismatchReasons.join(' / ')}`)
      return
    }

    if (!isAllManualAgreed) {
      setErrorMessage('参加条件・誓約事項のすべてのチェックボックスをご確認の上、同意してください。')
      return
    }

    if (
      isBlockedBySingleSlotRule ||
      isBlockedOnlineNewEntry ||
      isBlockedLongTermOnline ||
      (isOnline && isOnlineCompleted)
    ) {
      setErrorMessage(
        isLongTerm
          ? 'この継続実験にはすでに参加登録済みです。'
          : isOnline
          ? 'このアンケートは1人1回限定です。すでに回答を完了または枠を確保しています。'
          : 'この実験は1人1枠限定のため、追加応募はできません。'
      )
      return
    }

    const cleanNative = realNameNative.trim()
    const cleanEnglish = realNameEnglish.trim()
    if (!cleanNative || !cleanEnglish) {
      setErrorMessage('研究倫理および名簿確認のため、本名（母国語・英語）の入力が必須です。')
      return
    }

    if (!isOnline && experiment.slots && experiment.slots.length > 0 && !selectedSlotId) {
      setErrorMessage('参加希望の日時枠を選択してください。')
      return
    }

    if (!isOnline && selectedSlotId) {
      const selectedSlot = experiment.slots?.find((s) => String(s.id) === String(selectedSlotId))
      if (selectedSlot && isSlotExpired(selectedSlot.time)) {
        setErrorMessage('選択された時間枠は既に受付を終了しています。別の日時を選択してください。')
        return
      }
    }

    if (isOnline && !isLongTerm && isOnlineReserved && requiresCode) {
      if (!normalizeCompletionCode(completionCode)) {
        setErrorMessage('フォーム送信後に表示される完了コードを入力してください。')
        return
      }
    } else if (isOnline && !isLongTerm && isOnlineReserved) {
      if (!hasOpenedForm) {
        setErrorMessage('先に「回答フォームを開く」ボタンから外部フォームで回答を行ってください。')
        return
      }
      if (!hasSubmittedSurvey) {
        setErrorMessage('フォーム送信完了の確認チェックボックスにチェックを入れてください。')
        return
      }
      if (!window.confirm('アンケートへの回答送信は完了しましたか？\n（研究倫理とデータ照合のため、送信後の記録をお願いしています）')) {
        return
      }
    }

    setLoading(true)
    setCalendarUrl(null)
    let nextCalendarUrl: string | null = null

    try {
      if (!hasExistingRealName) {
        try {
          await supabase
            .from('user_profiles')
            .update({
              real_name_native: cleanNative,
              real_name_english: cleanEnglish,
              updated_at: new Date().toISOString(),
            })
            .eq('id', user.id)
        } catch (e) {}
      }

      const selectedSlot = experiment.slots?.find((s) => String(s.id) === String(selectedSlotId))
      const slotTimeText = isOnline ? 'オンライン回答' : (selectedSlot?.time || '日時指定なし')

      if (isOnline && !isLongTerm && isOnlineReserved && existingOnlineApp && requiresCode) {
        const { data: sessionData } = await supabase.auth.getSession()
        const res = await fetch('/api/experiments/complete', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${sessionData.session?.access_token ?? ''}`,
          },
          body: JSON.stringify({
            applicationId: existingOnlineApp.id,
            code: completionCode,
            nameNative: cleanNative,
            nameEnglish: cleanEnglish,
          }),
        })
        const result = await res.json().catch(() => ({}))
        if (!res.ok) throw new Error(result.error || '回答完了の記録に失敗しました。')

        setSuccessMessage('アンケート回答の提出を記録しました！マイページの履歴に保存されました。')
      } else if (isOnline && !isLongTerm && isOnlineReserved && existingOnlineApp) {
        const { error: updateErr } = await supabase
          .from('applications')
          .update({
            status: '回答完了',
            applicant_name: cleanNative,
            applicant_name_native: cleanNative,
            applicant_name_english: cleanEnglish,
          })
          .eq('id', existingOnlineApp.id)

        if (updateErr) throw updateErr

        setSuccessMessage('アンケート回答の提出を記録しました！マイページの履歴に保存されました。')
      } else {
        const nextStatus = '確定'
        const applyPayload: any = {
          experiment_id: experiment.id,
          experiment_title: experiment.title,
          applicant_email: user.email,
          applicant_name: cleanNative,
          applicant_name_native: cleanNative,
          applicant_name_english: cleanEnglish,
          slot_id: isOnline ? 'online_survey' : selectedSlotId,
          slot_time: slotTimeText,
          format: isOnline ? 'オンライン' : '対面',
          status: nextStatus,
          applied_at: new Date().toISOString(),
        }

        if (user.id) {
          applyPayload.applicant_id = user.id
        }

        const { error: applyError } = await supabase.from('applications').insert(applyPayload)

        if (applyError) {
          // 23505 = 一意制約違反（同じ枠をすでに予約している）
          if (applyError.code === '23505') {
            throw new Error('この枠はすでに予約されています。')
          }
          throw applyError
        }

        try {
          const { data: currentDbExp, error: fetchErr } = await supabase
            .from('experiments')
            .select('spots_left, spots_total, slots')
            .eq('id', experiment.id)
            .single()

          if (!fetchErr && currentDbExp) {
            const totalVal = Number(currentDbExp.spots_total ?? 10)
            const leftVal = Number(currentDbExp.spots_left ?? totalVal)
            const nextSpotsLeft = Math.max(0, leftVal - 1)

            let dbSlots = currentDbExp.slots
            if (typeof dbSlots === 'string') {
              try { dbSlots = JSON.parse(dbSlots) } catch (e) { dbSlots = [] }
            }
            let updatedSlots = Array.isArray(dbSlots) ? [...dbSlots] : []

            if (!isOnline && updatedSlots.length > 0 && selectedSlotId) {
              updatedSlots = updatedSlots.map((slot: any) => {
                if (String(slot.id) === String(selectedSlotId)) {
                  const currentBooked = Number(slot.bookedCount ?? slot.currentParticipants ?? 0)
                  return { ...slot, bookedCount: currentBooked + 1 }
                }
                return slot
              })
            }

            await supabase
              .from('experiments')
              .update({
                spots_left: nextSpotsLeft,
                slots: updatedSlots,
              })
              .eq('id', experiment.id)
          }
        } catch (slotUpdateErr) {
          console.warn('DB update catch:', slotUpdateErr)
        }

        // 対面は予約した日時、オンラインは回答締切を予定にする（継続実験・期限なしは対象外）
        if (!isLongTerm) {
          const [event] = buildCalendarEvents(
            [
              {
                id: 'new',
                experiment_id: String(experiment.id),
                experiment_title: experiment.title,
                slot_time: slotTimeText,
                status: nextStatus,
                applied_at: applyPayload.applied_at,
              },
            ],
            [experiment],
            () => isOnline,
            '締切'
          )
          if (event) nextCalendarUrl = googleCalendarUrl(event)
        }

        if (isLongTerm) {
          setSuccessMessage('継続実験への参加登録が完了しました！参加者限定案内が開示されました。')
        } else if (isOnline) {
          setSuccessMessage('回答枠を確保しました！ダッシュボードから落ち着いて回答を進めてください。')
        } else {
          setSuccessMessage('応募が完了しました！')
        }
      }

      if (onConfirm) {
        onConfirm(experiment.id, isOnline ? 'online_survey' : (selectedSlotId || ''))
      }

      setCalendarUrl(nextCalendarUrl)
      setAppliedSuccess(true)
      // 追加ボタンを出すときは、押せるように自動では閉じない
      if (!nextCalendarUrl) {
        setTimeout(() => {
          setAppliedSuccess(false)
          onOpenChange(false)
        }, 1600)
      }
    } catch (err: any) {
      console.error('Apply error:', err)
      setErrorMessage(err.message || '処理に失敗しました。')
    } finally {
      setLoading(false)
    }
  }

  const handleClose = () => {
    onOpenChange(false)
    setErrorMessage(null)
    setAppliedSuccess(false)
    setHasOpenedForm(false)
    setHasSubmittedSurvey(false)
    setCompletionCode('')
  }

  const rewardType = expAny.rewardType || expAny.reward_type || (expAny.reward?.includes('¥') ? '現金' : '謝礼あり')
  const rawAmount = typeof expAny.rewardAmount === 'number' ? expAny.rewardAmount : (Number(expAny.reward_amount) || 0)

  const isNoReward =
    (isOnline && !isLongTerm) ||
    rewardType === '謝礼なし' ||
    rewardType.includes('謝礼なし')

  const isStandardReward =
    isNoReward ||
    rewardType.includes('Amazon') ||
    rewardType.includes('現金')

  const isCustomOnlyReward = !isStandardReward && rawAmount === 0

  const typeDisplay =
    isOnline && !isLongTerm
      ? '学内協力（謝礼なし）'
      : rewardType === '謝礼なし' || rewardType.includes('謝礼なし')
      ? '謝礼なし'
      : rewardType.includes('Amazon')
      ? 'Amazonギフト券'
      : rewardType.includes('現金')
      ? '現金（手渡し）'
      : rewardType || 'その他'

  let valueDisplay = ''
  if (isNoReward) {
    valueDisplay = 'なし (0円)'
  } else if (rawAmount > 0) {
    valueDisplay = `¥${rawAmount.toLocaleString()}`
  } else if (expAny.reward && expAny.reward !== rewardType && !expAny.reward.includes('謝礼なし')) {
    valueDisplay = expAny.reward
  } else {
    valueDisplay = '支給あり'
  }

  const durationText =
    typeof expAny.durationMins === 'number'
      ? `${isLongTerm ? '1回 ' : ''}${expAny.durationMins}分`
      : typeof expAny.durationMinutes === 'number'
      ? `${isLongTerm ? '1回 ' : ''}${expAny.durationMinutes}分`
      : typeof expAny.duration_mins === 'number'
      ? `${isLongTerm ? '1回 ' : ''}${expAny.duration_mins}分`
      : expAny.duration || '約30分'

  const isOnlineSubmitDisabled =
    isOnline &&
    !isLongTerm &&
    isOnlineReserved &&
    (requiresCode === null ||
      (requiresCode
        ? !normalizeCompletionCode(completionCode)
        : !hasOpenedForm || !hasSubmittedSurvey))

  const isBlockedGeneral =
    isBlockedBySingleSlotRule ||
    isBlockedLongTermOnline ||
    (isOnline && !isLongTerm && !allowMultipleSlots && isOnlineCompleted) ||
    (isOnline && !isLongTerm && isBlockedOnlineNewEntry)

  return (
    <Dialog open={open} onOpenChange={handleClose}>
      <DialogContent className="max-w-lg max-h-[90dvh] overflow-y-auto">
        <DialogHeader className="space-y-2">
          <div className="flex items-center justify-between gap-2 pr-6">
            <div className="flex items-center gap-1.5 flex-wrap">
              <Badge variant="outline" className="text-[10px]">
                {isOnline ? (
                  <span className="flex items-center gap-1">
                    <Globe2 className="size-3" /> オンライン・{isLongTerm ? '継続' : '単発'}
                  </span>
                ) : (
                  <span className="flex items-center gap-1">
                    <Building2 className="size-3" /> 対面・{isLongTerm ? '継続' : '単発'}
                  </span>
                )}
              </Badge>
              {isLongTerm && (
                <Badge variant="secondary" className="text-[10px] px-1.5 py-0 bg-indigo-500/15 text-indigo-600 dark:text-indigo-400 border-indigo-500/30 flex items-center gap-1">
                  <CalendarRange className="size-2.5" /> 継続実験{durationSpan ? `（${durationSpan}）` : ''}
                </Badge>
              )}
              {isPrivate && (
                <Badge variant="secondary" className="text-[10px] px-1.5 py-0 bg-amber-500/15 text-amber-600 dark:text-amber-400 border-amber-500/30 flex items-center gap-1">
                  <Lock className="size-2.5" /> 限定公開
                </Badge>
              )}
              {requiresKeioBadge && (
                <Badge variant="secondary" className="text-[10px] px-1.5 py-0 bg-primary/10 text-primary border-primary/20 flex items-center gap-1">
                  <ShieldCheck className="size-3" /> 慶應生限定
                </Badge>
              )}
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={handleCopyShareLink}
                className="h-7 px-2 text-[11px] font-bold gap-1"
                title="募集ページのURLをコピー"
              >
                {copiedShareUrl ? (
                  <>
                    <Check className="size-3 text-emerald-500" />
                    <span className="text-emerald-600 dark:text-emerald-400">コピー完了</span>
                  </>
                ) : (
                  <>
                    <Copy className="size-3" />
                    <span>リンクコピー</span>
                  </>
                )}
              </Button>

              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={handleNativeShare}
                className="h-7 px-2 text-[11px] font-bold gap-1"
                title="アプリで共有"
              >
                <Share2 className="size-3" />
                <span className="hidden sm:inline">共有</span>
              </Button>
            </div>
          </div>

          <p className="text-xs text-muted-foreground font-medium">
            {expAny.labName || expAny.lab_name || expAny.organizer || '研究室'}
          </p>

          {organizer && organizer.id === organizerId && (
            <Link
              href={`/u/${organizer.id}`}
              className="flex w-fit items-center gap-1.5 text-xs text-muted-foreground hover:text-foreground"
            >
              <ProfileAvatar path={organizer.profile.avatarPath} className="size-6" />
              <span>募集者:</span>
              <span className="font-bold text-primary">{organizer.profile.displayName}</span>
            </Link>
          )}

          <DialogTitle className="text-base sm:text-lg font-bold text-foreground leading-snug">
            {experiment.title}
          </DialogTitle>
          <DialogDescription className="text-xs text-muted-foreground whitespace-pre-wrap">
            {experiment.description || '参加条件・注意事項を確認の上、手順に沿って応募・参加してください。'}
          </DialogDescription>

          {experiment.imagePaths && experiment.imagePaths.length > 0 && (
            <div className="flex snap-x snap-mandatory gap-2 overflow-x-auto pt-1">
              {experiment.imagePaths.map((path, index) => (
                <a
                  key={path}
                  href={experimentImageUrl(path)}
                  target="_blank"
                  rel="noopener noreferrer"
                  className={`relative aspect-4/3 shrink-0 snap-start overflow-hidden rounded-xl border bg-muted ${
                    experiment.imagePaths!.length > 1 ? 'w-[85%]' : 'w-full'
                  }`}
                >
                  <img
                    src={experimentImageUrl(path)}
                    alt={`募集画像 ${index + 1}`}
                    loading="lazy"
                    className="size-full object-contain"
                  />
                  {experiment.imagePaths!.length > 1 && (
                    <span className="absolute bottom-1.5 right-1.5 rounded-full bg-black/65 px-2 py-0.5 text-[10px] text-white">
                      {index + 1} / {experiment.imagePaths!.length}
                    </span>
                  )}
                </a>
              ))}
            </div>
          )}
        </DialogHeader>

        {appliedSuccess ? (
          <div className="py-10 text-center space-y-3">
            <div className="mx-auto flex size-14 items-center justify-center rounded-full bg-emerald-500/10 text-emerald-500">
              <CheckCircle2 className="size-8" />
            </div>
            <p className="text-base font-bold text-foreground">{successMessage}</p>
            {calendarUrl && (
              <div className="flex flex-col items-center gap-2 pt-3">
                <a
                  href={calendarUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex h-10 items-center gap-1.5 rounded-lg bg-primary px-4 text-xs font-bold text-primary-foreground transition-opacity hover:opacity-90"
                >
                  <CalendarPlus className="size-4" />
                  <span>{isOnline ? '回答締切をGoogleカレンダーに追加' : 'Googleカレンダーに追加'}</span>
                </a>
                <Button variant="ghost" size="sm" onClick={handleClose} className="text-xs">
                  閉じる
                </Button>
              </div>
            )}
          </div>
        ) : (
          <div className="space-y-4 pt-2">
            {isProfileMismatched && (
              <div className="p-3.5 rounded-xl border border-rose-500/40 bg-rose-500/10 text-rose-600 dark:text-rose-400 space-y-2 animate-in fade-in">
                <div className="flex items-start gap-2">
                  <AlertCircle className="size-4 shrink-0 mt-0.5 text-rose-500" />
                  <div className="space-y-1">
                    <p className="font-bold text-xs">
                      参加資格の属性条件に一致しないため、この実験には応募できません
                    </p>
                    <ul className="text-[11px] list-disc list-inside space-y-0.5 text-rose-700 dark:text-rose-300 font-medium">
                      {mismatchReasons.map((reason, i) => (
                        <li key={i}>{reason}</li>
                      ))}
                    </ul>
                  </div>
                </div>

                <div className="flex items-center justify-between pt-1 border-t border-rose-500/20 text-[11px]">
                  <span className="text-muted-foreground text-[10px]">
                    ※ 属性情報が最新でない場合はマイページで変更できます
                  </span>
                  <Link
                    href="/profile"
                    onClick={() => onOpenChange(false)}
                    className="font-bold text-rose-600 dark:text-rose-400 hover:underline flex items-center gap-1"
                  >
                    <span>マイページで変更</span>
                    <ArrowRight className="size-3" />
                  </Link>
                </div>
              </div>
            )}

            {/* 謝礼・所要時間・期間頻度インフォ */}
            <div className="grid grid-cols-2 gap-2.5 p-3.5 rounded-xl bg-muted/30 border text-xs">
              {isCustomOnlyReward ? (
                <div className="col-span-2 p-2.5 rounded-lg bg-card/70 border border-border/50 space-y-1">
                  <span className="text-[11px] text-muted-foreground flex items-center gap-1 font-medium">
                    <Gift className="size-3.5 text-rose-500 shrink-0" />
                    <span>謝礼内容・条件</span>
                  </span>
                  <p className="font-bold text-foreground text-xs sm:text-sm break-words whitespace-pre-wrap leading-relaxed">
                    {typeDisplay}
                  </p>
                </div>
              ) : (
                <>
                  <div className="p-2.5 rounded-lg bg-card/70 border border-border/50 space-y-1">
                    <span className="text-[11px] text-muted-foreground flex items-center gap-1 font-medium">
                      {isOnline && !isLongTerm ? (
                        <HeartHandshake className="size-3.5 text-primary shrink-0" />
                      ) : (
                        <Gift className="size-3.5 text-rose-500 shrink-0" />
                      )}
                      <span>謝礼内容（種別）</span>
                    </span>
                    <p className="font-bold text-foreground text-xs sm:text-sm break-words whitespace-pre-wrap leading-snug">
                      {typeDisplay}
                    </p>
                  </div>

                  <div className="p-2.5 rounded-lg bg-card/70 border border-border/50 space-y-1">
                    <span className="text-[11px] text-muted-foreground flex items-center gap-1 font-medium">
                      <CircleDollarSign className="size-3.5 text-emerald-500 shrink-0" />
                      <span>謝礼金額 / 条件</span>
                    </span>
                    <p className="font-bold text-emerald-600 dark:text-emerald-400 text-xs sm:text-sm break-words whitespace-pre-wrap leading-snug">
                      {valueDisplay}
                    </p>
                  </div>
                </>
              )}

              <div className="p-2.5 rounded-lg bg-card/70 border border-border/50 space-y-1">
                <span className="text-[11px] text-muted-foreground flex items-center gap-1 font-medium">
                  <Clock className="size-3.5 text-primary" />
                  <span>目安所要時間</span>
                </span>
                <p className="font-bold text-foreground text-xs">{durationText}</p>
              </div>

              <div className="p-2.5 rounded-lg bg-card/70 border border-border/50 space-y-1">
                <span className="text-[11px] text-muted-foreground flex items-center gap-1 font-medium">
                  <MapPin className="size-3.5 text-muted-foreground" />
                  <span>実施形式 / 場所</span>
                </span>
                <p className="font-bold text-foreground text-xs break-words whitespace-pre-wrap leading-snug">
                  {isOnline
                    ? isLongTerm
                      ? 'オンライン（継続実験）'
                      : 'オンライン（Webアンケート）'
                    : experiment.location || '詳細は応募後に案内'}
                </p>
              </div>

              {/* 継続実験の場合：実験期間と参加頻度を表示 */}
              {isLongTerm && (
                <div className="col-span-2 p-2.5 rounded-lg bg-indigo-500/10 border border-indigo-500/25 space-y-1">
                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <span className="text-[11px] text-indigo-600 dark:text-indigo-400 flex items-center gap-1.5 font-bold">
                      <CalendarRange className="size-3.5 shrink-0" />
                      <span>実験期間: {durationSpan || '継続実施'}</span>
                    </span>
                    {participationFrequency && (
                      <span className="text-[11px] text-foreground font-semibold">
                        頻度目安: {participationFrequency}
                      </span>
                    )}
                  </div>
                </div>
              )}

              {/* 単発オンライン調査の場合：応募後の回答有効時間を明確に表示 */}
              {isOnline && !isLongTerm && (
                <div className="col-span-2 p-2.5 rounded-lg bg-card/70 border border-border/50 flex items-center justify-between gap-2">
                  <span className="text-[11px] text-muted-foreground flex items-center gap-1.5 font-medium">
                    <Timer className="size-3.5 text-amber-500 shrink-0" />
                    <span>回答有効時間（枠確保後の回答期限）</span>
                  </span>
                  <span
                    className={`font-bold text-xs shrink-0 ${
                      expiryHours > 0
                        ? 'text-amber-600 dark:text-amber-400'
                        : 'text-emerald-600 dark:text-emerald-400'
                    }`}
                  >
                    {expiryHours > 0 ? `${expiryHours}時間以内` : '無制限（期限なし）'}
                  </span>
                </div>
              )}
            </div>

            {/* 継続実験の参加者限定アクセス案内（DiscordサーバーURL等） */}
            {isLongTerm && participantGuide && (
              isConfirmedParticipant ? (
                <div className="p-4 rounded-xl border border-emerald-500/40 bg-emerald-500/10 space-y-2 text-xs animate-in fade-in">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-bold text-emerald-600 dark:text-emerald-400 flex items-center gap-1.5">
                      <Unlock className="size-4 shrink-0" />
                      <span>参加者限定アクセス案内（開示済み）</span>
                    </span>
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={handleCopyGuide}
                      className="h-7 px-2 text-[11px] font-bold gap-1 bg-background shrink-0"
                    >
                      {copiedGuide ? (
                        <>
                          <Check className="size-3 text-emerald-500" />
                          <span>コピー完了</span>
                        </>
                      ) : (
                        <>
                          <Copy className="size-3" />
                          <span>案内をコピー</span>
                        </>
                      )}
                    </Button>
                  </div>
                  <div className="p-3 rounded-lg bg-background/90 border text-xs text-foreground whitespace-pre-wrap leading-relaxed">
                    {renderTextWithLinks(participantGuide)}
                  </div>
                </div>
              ) : (
                <div className="p-3.5 rounded-xl border border-indigo-500/30 bg-indigo-500/5 flex items-start gap-2.5 text-xs">
                  <KeyRound className="size-4 text-indigo-500 shrink-0 mt-0.5" />
                  <div className="space-y-0.5">
                    <p className="font-bold text-foreground">
                      参加者限定アクセス案内（Discord招待URL・サーバー情報など）
                    </p>
                    <p className="text-[11px] text-muted-foreground leading-relaxed">
                      下のフォームから参加登録を確定すると、この欄にDiscordサーバー招待リンクや参加手順が自動で開示されます。
                    </p>
                  </div>
                </div>
              )
            )}

            {requiresKeioBadge && (
              <div
                className={`p-3 rounded-xl border text-xs flex items-center gap-2.5 ${
                  isBlockedByKeioRule
                    ? 'bg-destructive/10 border-destructive/30 text-destructive'
                    : 'bg-primary/10 border-primary/25 text-primary'
                }`}
              >
                <ShieldCheck className="size-4 shrink-0" />
                <span className="leading-relaxed">
                  {isBlockedByKeioRule
                    ? 'この実験は「慶應認証バッジ保有者限定」です。マイページで @keio.jp メールを認証すると参加できるようになります。'
                    : '慶應義塾大学 認証バッジが適用されています（参加資格確認済み）。'}
                </span>
              </div>
            )}

            {isBlockedGeneral && (
              <div className="p-3 rounded-xl bg-amber-500/10 border border-amber-500/25 text-amber-600 dark:text-amber-400 text-xs flex items-center gap-2">
                <AlertTriangle className="size-4 shrink-0" />
                <span>
                  {isLongTerm
                    ? 'この継続実験にはすでに参加登録済みです。上の参加者限定案内から実験を進めてください。'
                    : isOnline
                    ? 'このアンケートは「1人1回限定」です。すでに回答を完了または枠を確保しているため、再エントリーはできません。'
                    : 'この実験は「1人1枠限定」です。既に予約済みのスロットがあるため、追加応募はできません。'}
                </span>
              </div>
            )}

            {/* 参加資格・倫理確認事項 */}
            {totalConditionsCount > 0 && (
              <div className="rounded-xl border bg-card overflow-hidden text-xs">
                <button
                  type="button"
                  onClick={() => setIsConditionsExpanded(!isConditionsExpanded)}
                  className="w-full p-3.5 flex items-center justify-between hover:bg-muted/30 transition-colors text-left"
                >
                  <div className="space-y-0.5">
                    <p className="font-bold text-foreground flex items-center gap-2">
                      <CheckSquare className="size-4 text-primary" />
                      <span>参加条件・倫理確認事項</span>
                      <span className={`text-[10px] font-bold px-2 py-0.2 rounded-full border ${
                        isProfileMismatched
                          ? 'bg-rose-500/10 text-rose-500 border-rose-500/20'
                          : isAllConditionsSatisfied
                          ? 'bg-emerald-500/10 text-emerald-600 border-emerald-500/20'
                          : 'bg-primary/10 text-primary border-primary/20'
                      }`}>
                        {isProfileMismatched
                          ? '条件不一致'
                          : isAllConditionsSatisfied
                          ? 'すべて確認済み'
                          : `未同意: ${allManualAgreements.filter((a) => !checkedAgreements[a.id]).length}件`}
                      </span>
                    </p>
                    <p className="text-[11px] text-muted-foreground">
                      {isProfileMismatched
                        ? 'あなたの登録属性と条件が一致していません。'
                        : isAllConditionsSatisfied
                        ? '条件への同意とプロフィール照合が完了しています。'
                        : 'タップして詳細を確認し、同意チェックを入れてください。'}
                    </p>
                  </div>
                  <div className="flex items-center gap-1 text-primary font-bold text-xs shrink-0">
                    <span>{isConditionsExpanded ? '閉じる' : '確認する'}</span>
                    {isConditionsExpanded ? (
                      <ChevronUp className="size-4" />
                    ) : (
                      <ChevronDown className="size-4" />
                    )}
                  </div>
                </button>

                {isConditionsExpanded && (
                  <div className="p-4 pt-2 border-t bg-muted/10 space-y-3.5 animate-in fade-in duration-200">
                    {ethicsConditions.length > 0 && (
                      <div className="space-y-2">
                        <span className="text-[10px] font-bold text-muted-foreground uppercase tracking-wider block">
                          研究倫理・バイアス防止（同意必須）
                        </span>
                        {ethicsConditions.map((req) => (
                          <label
                            key={req.id}
                            className="flex items-start gap-2.5 cursor-pointer text-xs text-foreground p-2 rounded-lg bg-background border hover:border-foreground/40 transition-colors"
                          >
                            <input
                              type="checkbox"
                              checked={Boolean(checkedAgreements[req.id])}
                              onChange={(e) =>
                                setCheckedAgreements((prev) => ({
                                  ...prev,
                                  [req.id]: e.target.checked,
                                }))
                              }
                              className="mt-0.5 size-4 rounded border-input text-primary focus:ring-primary accent-primary"
                            />
                            <span className="leading-snug">{req.label}</span>
                          </label>
                        ))}
                      </div>
                    )}

                    {(reqHand !== 'any' || reqVision !== 'any' || reqGender !== 'any') && (
                      <div className="space-y-2">
                        <span className="text-[10px] font-bold text-muted-foreground uppercase tracking-wider block">
                          被験者属性の適合確認
                        </span>

                        {reqHand !== 'any' && (
                          hasRegisteredHand ? (
                            <div className={`p-2.5 rounded-lg border flex items-center justify-between text-xs ${
                              handMatched ? 'bg-emerald-500/10 border-emerald-500/20' : 'bg-destructive/10 border-destructive/20 text-destructive'
                            }`}>
                              <div className="flex items-center gap-2">
                                <Hand className="size-3.5 text-muted-foreground" />
                                <span>
                                  条件: {reqHand === 'right' ? '右利き限定' : '左利き限定'}（登録: {userDominantHand}）
                                </span>
                              </div>
                              <Badge variant="outline" className={`text-[10px] ${handMatched ? 'text-emerald-600 dark:text-emerald-400 border-emerald-500/30' : 'text-destructive border-destructive/30'}`}>
                                {handMatched ? '照合一致' : '条件不一致'}
                              </Badge>
                            </div>
                          ) : (
                            <label className="flex items-start gap-2.5 cursor-pointer text-xs text-foreground p-2.5 rounded-lg bg-background border border-amber-500/30 hover:border-amber-500/60 transition-colors">
                              <input
                                type="checkbox"
                                checked={Boolean(checkedAgreements['unconf_hand'])}
                                onChange={(e) =>
                                  setCheckedAgreements((prev) => ({
                                    ...prev,
                                    unconf_hand: e.target.checked,
                                  }))
                                }
                                className="mt-0.5 size-4 rounded border-input text-primary focus:ring-primary accent-primary"
                              />
                              <div className="space-y-0.5">
                                <span className="font-bold flex items-center gap-1.5 text-foreground">
                                  <Hand className="size-3.5 text-primary" />
                                  <span>私は【{reqHand === 'right' ? '右利き' : '左利き'}】です</span>
                                </span>
                                <p className="text-[10px] text-muted-foreground">
                                  ※ マイページの利き手が未設定のため、自己申告で誓約・同意します
                                </p>
                              </div>
                            </label>
                          )
                        )}

                        {reqVision !== 'any' && (
                          hasRegisteredVision ? (
                            <div className={`p-2.5 rounded-lg border flex items-center justify-between text-xs ${
                              visionMatched ? 'bg-emerald-500/10 border-emerald-500/20' : 'bg-destructive/10 border-destructive/20 text-destructive'
                            }`}>
                              <div className="flex items-center gap-2">
                                <Eye className="size-3.5 text-muted-foreground" />
                                <span>
                                  条件: {reqVision === 'naked' ? '裸眼限定' : '矯正視力限定'}（登録: {userVision}）
                                </span>
                              </div>
                              <Badge variant="outline" className={`text-[10px] ${visionMatched ? 'text-emerald-600 dark:text-emerald-400 border-emerald-500/30' : 'text-destructive border-destructive/30'}`}>
                                {visionMatched ? '照合一致' : '条件不一致'}
                              </Badge>
                            </div>
                          ) : (
                            <label className="flex items-start gap-2.5 cursor-pointer text-xs text-foreground p-2.5 rounded-lg bg-background border border-amber-500/30 hover:border-amber-500/60 transition-colors">
                              <input
                                type="checkbox"
                                checked={Boolean(checkedAgreements['unconf_vision'])}
                                onChange={(e) =>
                                  setCheckedAgreements((prev) => ({
                                    ...prev,
                                    unconf_vision: e.target.checked,
                                  }))
                                }
                                className="mt-0.5 size-4 rounded border-input text-primary focus:ring-primary accent-primary"
                              />
                              <div className="space-y-0.5">
                                <span className="font-bold flex items-center gap-1.5 text-foreground">
                                  <Eye className="size-3.5 text-primary" />
                                  <span>
                                    私は【{reqVision === 'naked' ? '裸眼' : '矯正視力（メガネ・コンタクト着用）'}】の条件を満たしています
                                  </span>
                                </span>
                                <p className="text-[10px] text-muted-foreground">
                                  ※ マイページの視力が未設定のため、自己申告で誓約・同意します
                                </p>
                              </div>
                            </label>
                          )
                        )}

                        {reqGender !== 'any' && (
                          hasRegisteredGender ? (
                            <div className={`p-2.5 rounded-lg border flex items-center justify-between text-xs ${
                              genderMatched ? 'bg-emerald-500/10 border-emerald-500/20' : 'bg-destructive/10 border-destructive/20 text-destructive'
                            }`}>
                              <div className="flex items-center gap-2">
                                <Scale className="size-3.5 text-muted-foreground" />
                                <span>
                                  条件: {reqGender === 'male' ? '男性限定' : '女性限定'}（登録: {userGender}）
                                </span>
                              </div>
                              <Badge variant="outline" className={`text-[10px] ${genderMatched ? 'text-emerald-600 dark:text-emerald-400 border-emerald-500/30' : 'text-destructive border-destructive/30'}`}>
                                {genderMatched ? '照合一致' : '条件不一致'}
                              </Badge>
                            </div>
                          ) : (
                            <label className="flex items-start gap-2.5 cursor-pointer text-xs text-foreground p-2.5 rounded-lg bg-background border border-amber-500/30 hover:border-amber-500/60 transition-colors">
                              <input
                                type="checkbox"
                                checked={Boolean(checkedAgreements['unconf_gender'])}
                                onChange={(e) =>
                                  setCheckedAgreements((prev) => ({
                                    ...prev,
                                    unconf_gender: e.target.checked,
                                  }))
                                }
                                className="mt-0.5 size-4 rounded border-input text-primary focus:ring-primary accent-primary"
                              />
                              <div className="space-y-0.5">
                                <span className="font-bold flex items-center gap-1.5 text-foreground">
                                  <Scale className="size-3.5 text-primary" />
                                  <span>私は【{reqGender === 'male' ? '男性' : '女性'}】です</span>
                                </span>
                                <p className="text-[10px] text-muted-foreground">
                                  ※ マイページの性別が未設定のため、自己申告で誓約・同意します
                                </p>
                              </div>
                            </label>
                          )
                        )}
                      </div>
                    )}

                    {customList.length > 0 && (
                      <div className="space-y-2">
                        <span className="text-[10px] font-bold text-muted-foreground uppercase tracking-wider block">
                          研究室指定の参加条件（同意必須）
                        </span>
                        {customList.map((item, idx) => {
                          const cid = `custom_${idx}`
                          return (
                            <label
                              key={cid}
                              className="flex items-start gap-2.5 cursor-pointer text-xs text-foreground p-2 rounded-lg bg-background border hover:border-foreground/40 transition-colors"
                            >
                              <input
                                type="checkbox"
                                checked={Boolean(checkedAgreements[cid])}
                                onChange={(e) =>
                                  setCheckedAgreements((prev) => ({
                                    ...prev,
                                    [cid]: e.target.checked,
                                  }))
                                }
                                className="mt-0.5 size-4 rounded border-input text-primary focus:ring-primary accent-primary"
                              />
                              <span className="leading-snug">{item}</span>
                            </label>
                          )
                        })}
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}

            {isOnline ? (
              isLongTerm ? (
                <div className="space-y-3 p-4 rounded-xl border border-indigo-500/30 bg-indigo-500/5">
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="text-xs font-bold text-foreground flex items-center gap-1.5">
                      <CalendarRange className="size-4 text-indigo-500" />
                      <span>
                        {isOnlineReserved
                          ? '継続実験 参加中（進行中）'
                          : 'オンライン継続実験への参加エントリー'}
                      </span>
                    </h3>
                    <Badge
                      variant="outline"
                      className="text-[10px] text-indigo-600 dark:text-indigo-400 border-indigo-500/30 font-semibold shrink-0"
                    >
                      期間中ずっと有効
                    </Badge>
                  </div>

                  <p className="text-[11px] text-muted-foreground leading-relaxed">
                    {isOnlineReserved
                      ? '参加登録が完了しています。上の「参加者限定アクセス案内（DiscordサーバーURL等）」を確認して実験を進めてください。実験完了後は主催者側でステータスが更新されます。'
                      : '参加登録を確定すると、実験期間中の参加枠が確保され、Discordサーバー等の参加者限定案内がすぐに表示されます。'}
                  </p>

                  {isOnlineReserved && surveyUrl && (
                    <div className="pt-1">
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={handleOpenExternalForm}
                        className="h-8 text-xs font-bold gap-1.5 bg-background"
                      >
                        <ExternalLink className="size-3.5" />
                        <span>関連フォーム・アンケートを開く</span>
                      </Button>
                    </div>
                  )}
                </div>
              ) : (
                <div className="space-y-3.5 p-4 rounded-xl border bg-card/70">
                  <div className="flex items-center justify-between border-b pb-2.5 gap-2">
                    <div className="space-y-0.5">
                      <h3 className="text-xs font-bold text-foreground flex items-center gap-1.5">
                        <Globe2 className="size-4 text-primary" />
                        <span>{isOnlineReserved ? '回答を進める' : 'オンライン回答への参加エントリー'}</span>
                      </h3>
                      <p className="text-[11px] text-muted-foreground">
                        {isOnlineReserved
                          ? requiresCode
                            ? '枠を確保済みです。回答後に表示される完了コードを入力して記録してください。'
                            : '枠を確保済みです。回答完了後に送信確認をチェックして記録してください。'
                          : 'まず枠を確保（仮押さえ）します。回答中に他の人に枠を取られる心配はありません。'}
                      </p>
                    </div>
                    {expiryHours > 0 ? (
                      <Badge variant="outline" className="text-[10px] text-amber-500 border-amber-500/30 font-semibold shrink-0">
                        有効時間: {expiryHours}時間以内
                      </Badge>
                    ) : (
                      <Badge variant="outline" className="text-[10px] text-emerald-500 border-emerald-500/30 font-semibold shrink-0">
                        有効時間: 無制限
                      </Badge>
                    )}
                  </div>

                  {isOnlineReserved && existingOnlineApp && remainingInfo && (
                    <div className="p-3 rounded-xl bg-muted/30 border space-y-1.5 text-[11px]">
                      <div className="flex items-center justify-between">
                        <span className="text-muted-foreground">エントリー日時</span>
                        <span className="font-mono font-semibold text-foreground">
                          {formatAppliedDateTime(existingOnlineApp.applied_at)}
                        </span>
                      </div>
                      <div className="flex items-center justify-between">
                        <span className="text-muted-foreground">回答有効時間</span>
                        <span className="font-semibold text-foreground">
                          {expiryHours > 0 ? `${expiryHours}時間以内` : '無制限'}
                        </span>
                      </div>
                      <div className="flex items-center justify-between pt-1 border-t border-border/60">
                        <span className="text-muted-foreground flex items-center gap-1 font-medium">
                          <Timer className="size-3.5 text-primary" />
                          <span>回答残り時間</span>
                        </span>
                        <span
                          className={`font-mono font-bold ${
                            remainingInfo.isExpired || remainingInfo.isUrgent
                              ? 'text-rose-500'
                              : expiryHours > 0
                              ? 'text-amber-500'
                              : 'text-emerald-500'
                          }`}
                        >
                          {remainingInfo.text}
                        </span>
                      </div>
                    </div>
                  )}

                  {isOnlineReserved ? (
                    <div className="space-y-3">
                      <div className={`p-3.5 rounded-xl border transition-all flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
                        hasOpenedForm ? 'bg-emerald-500/5 border-emerald-500/30' : 'bg-primary/5 border-primary/20'
                      }`}>
                        <div className="space-y-0.5">
                          <p className="text-xs font-bold text-foreground flex items-center gap-1.5">
                            {hasOpenedForm ? (
                              <CheckCircle2 className="size-3.5 text-emerald-500" />
                            ) : (
                              <span className="flex size-4 items-center justify-center rounded-full bg-primary text-[10px] text-primary-foreground font-bold">1</span>
                            )}
                            <span>ステップ 1: 回答フォームを開く</span>
                          </p>
                          <p className="text-[11px] text-muted-foreground">
                            {hasOpenedForm
                              ? '別タブでフォームを開きました。最後の送信画面まで回答してください。'
                              : 'Google Forms等で回答を完了させてください（別タブで開きます）。'}
                          </p>
                        </div>
                        {surveyUrl && (
                          <Button
                            size="sm"
                            onClick={handleOpenExternalForm}
                            className={`h-8 text-xs font-bold gap-1.5 shrink-0 self-start sm:self-auto ${
                              hasOpenedForm
                                ? 'bg-muted text-foreground hover:bg-muted/80 border'
                                : 'bg-primary text-primary-foreground'
                            }`}
                          >
                            <ExternalLink className="size-3.5" />
                            <span>{hasOpenedForm ? 'フォームを再確認' : 'フォームを開く'}</span>
                          </Button>
                        )}
                      </div>

                      {requiresCode === null ? (
                      <div className="p-3.5 rounded-xl border bg-card text-[11px] text-muted-foreground flex items-center gap-1.5">
                        {codeCheckFailed ? (
                          <span className="text-destructive">回答の確認方法を読み込めませんでした。ページを再読み込みしてください。</span>
                        ) : (
                          <>
                            <Loader2 className="size-3.5 animate-spin" />
                            <span>確認中...</span>
                          </>
                        )}
                      </div>
                      ) : requiresCode ? (
                      <div className="p-3.5 rounded-xl border bg-card space-y-2">
                        <Label htmlFor="completion-code" className="text-xs font-bold text-foreground flex items-center gap-1.5">
                          <CheckSquare className="size-3.5 text-primary" />
                          <span>ステップ 2: 完了コードを入力</span>
                        </Label>
                        <p className="text-[11px] text-muted-foreground leading-relaxed">
                          フォームを送信すると表示される画面に、完了コードが書かれています。
                        </p>
                        <Input
                          id="completion-code"
                          value={completionCode}
                          onChange={(e) => setCompletionCode(e.target.value)}
                          autoComplete="off"
                          placeholder="完了コード"
                          className="text-xs font-mono"
                        />
                      </div>
                      ) : (
                      <div className={`p-3.5 rounded-xl border transition-all ${
                        !hasOpenedForm
                          ? 'opacity-50 bg-muted/20 border-border cursor-not-allowed'
                          : hasSubmittedSurvey
                          ? 'bg-emerald-500/5 border-emerald-500/30'
                          : 'bg-card border-border'
                      }`}>
                        <label className={`flex items-start gap-2.5 text-xs ${!hasOpenedForm ? 'pointer-events-none' : 'cursor-pointer'}`}>
                          <input
                            type="checkbox"
                            disabled={!hasOpenedForm}
                            checked={hasSubmittedSurvey}
                            onChange={(e) => setHasSubmittedSurvey(e.target.checked)}
                            className="mt-0.5 size-4 rounded-sm border-input text-primary focus:ring-primary accent-primary"
                          />
                          <div className="space-y-0.5">
                            <p className="font-bold text-foreground flex items-center gap-1.5">
                              <CheckSquare className="size-3.5 text-primary" />
                              <span>ステップ 2: 回答の送信完了を確認</span>
                            </p>
                            <p className="text-[11px] text-muted-foreground leading-relaxed">
                              Google Forms等の送信完了画面（「回答を記録しました」等）まで正しく回答を完了しました。
                            </p>
                          </div>
                        </label>
                      </div>
                      )}
                    </div>
                  ) : (
                    <div className="p-3.5 rounded-xl border border-primary/20 bg-primary/5 flex items-start gap-2.5 text-xs">
                      <BookmarkCheck className="size-4 text-primary shrink-0 mt-0.5" />
                      <p className="text-muted-foreground leading-relaxed text-[11px]">
                        「枠を確保して参加する」を押すと、あなたの回答枠が直ちに1枠キープされます。確保後は
                        {expiryHours > 0 ? `回答有効時間内（${expiryHours}時間以内）に` : ''}
                        ダッシュボードからいつでも落ち着いて回答できます。
                      </p>
                    </div>
                  )}
                </div>
              )
            ) : (
              experiment.slots && experiment.slots.length > 0 && (
                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <Label className="text-xs font-bold text-foreground flex items-center gap-1.5">
                      <Calendar className="size-3.5" />
                      <span>参加希望日時スロット *</span>
                    </Label>
                    {allowMultipleSlots && (
                      <Badge variant="secondary" className="text-[10px] text-primary">
                        複数枠への応募可能
                      </Badge>
                    )}
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
                    {experiment.slots.map((slot: any) => {
                      const booked = Number(slot.bookedCount ?? slot.currentParticipants ?? 0)
                      const capacity = Number(slot.capacity ?? slot.maxParticipants ?? 1)
                      const isFull = booked >= capacity
                      const remainingInSlot = Math.max(0, capacity - booked)
                      const isPast = isSlotExpired(slot.time)

                      const isAlreadyBookedByMe = userBookedSlots.some((b) => {
                        if (b.id && slot.id) {
                          return String(b.id) === String(slot.id)
                        }
                        return false
                      })

                      const isSelected = selectedSlotId === slot.id
                      const isDisabled =
                        isPast || isFull || isAlreadyBookedByMe || isBlockedBySingleSlotRule || isBlockedByKeioRule || isProfileMismatched

                      return (
                        <button
                          key={slot.id}
                          type="button"
                          disabled={isDisabled}
                          onClick={() => setSelectedSlotId(slot.id)}
                          className={`p-2.5 rounded-xl border text-left transition-all flex items-center justify-between ${
                            isAlreadyBookedByMe
                              ? 'opacity-85 border-emerald-500/40 bg-emerald-500/10 cursor-not-allowed'
                              : isPast
                              ? 'opacity-40 bg-muted/20 border-dashed border-border text-muted-foreground cursor-not-allowed'
                              : isFull
                              ? 'opacity-45 cursor-not-allowed bg-muted/10'
                              : isDisabled
                              ? 'opacity-40 cursor-not-allowed bg-muted/10'
                              : isSelected
                              ? 'border-primary bg-primary/10 text-primary font-bold shadow-xs'
                              : 'hover:border-foreground/40 bg-card'
                          }`}
                        >
                          <span className={`font-mono ${isPast ? 'line-through text-muted-foreground' : ''}`}>
                            {slot.time || '日時枠'}
                          </span>
                          <div className="flex items-center gap-1.5 text-[10px]">
                            {isAlreadyBookedByMe ? (
                              <span className="text-emerald-500 font-bold">
                                予約済み ({remainingInSlot > 0 ? `残り ${remainingInSlot}枠` : '満員'})
                              </span>
                            ) : isPast ? (
                              <span className="text-rose-500/80 font-semibold">受付終了 (過去枠)</span>
                            ) : isFull ? (
                              <span className="text-muted-foreground font-semibold">満員</span>
                            ) : (
                              <span className="text-muted-foreground">残り {remainingInSlot}枠</span>
                            )}
                          </div>
                        </button>
                      )
                    })}
                  </div>
                </div>
              )
            )}

            {/* 本名確認 */}
            <div className="space-y-3 p-4 rounded-xl border bg-card/60">
              <div className="flex items-center justify-between border-b pb-2">
                <span className="text-xs font-bold text-foreground flex items-center gap-1.5">
                  <UserCheck className="size-4 text-primary" />
                  <span>実験参加名義（本名）</span>
                </span>
                <Badge variant="outline" className="text-[9px] text-rose-500 border-rose-500/30">
                  必須
                </Badge>
              </div>

              <p className="text-[11px] text-muted-foreground leading-relaxed flex items-start gap-1.5">
                <Lock className="size-3.5 shrink-0 mt-0.5 text-muted-foreground" />
                <span>
                  本名は研究室・実験主催者の出席名簿確認にのみ使用され、一般に公開されることはありません。
                </span>
              </p>

              {loadingProfile ? (
                <div className="py-2 text-center text-xs text-muted-foreground flex items-center justify-center gap-1.5">
                  <Loader2 className="size-3.5 animate-spin" />
                  <span>名義情報を確認中...</span>
                </div>
              ) : hasExistingRealName ? (
                <div className="p-3 rounded-lg bg-emerald-500/10 border border-emerald-500/20 flex items-center justify-between text-xs">
                  <div>
                    <p className="font-bold text-foreground">{realNameNative}</p>
                    <p className="text-[11px] text-muted-foreground font-mono">{realNameEnglish}</p>
                  </div>
                  <Badge variant="secondary" className="text-[10px] text-emerald-600 dark:text-emerald-400">
                    プロフィール登録済み
                  </Badge>
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1 text-xs">
                  <div className="space-y-1">
                    <Label className="text-[11px] text-muted-foreground font-medium">
                      母国語表記（漢字・ひらがな等）*
                    </Label>
                    <Input
                      placeholder="例: 慶應 太郎 / 张伟"
                      value={realNameNative}
                      onChange={(e) => setRealNameNative(e.target.value)}
                      className="text-xs"
                    />
                  </div>

                  <div className="space-y-1">
                    <Label className="text-[11px] text-muted-foreground font-medium">
                      英語・ローマ字表記 *
                    </Label>
                    <Input
                      placeholder="例: Taro Keio / Wei Zhang"
                      value={realNameEnglish}
                      onChange={(e) => setRealNameEnglish(e.target.value)}
                      className="text-xs font-mono"
                    />
                  </div>
                </div>
              )}
            </div>

            {errorMessage && (
              <div className="p-3 rounded-lg bg-destructive/10 text-destructive text-xs flex items-center gap-2">
                <AlertCircle className="size-4 shrink-0" />
                <span>{errorMessage}</span>
              </div>
            )}

            <div className="flex items-center justify-end gap-2 pt-2 border-t">
              <Button variant="outline" size="sm" onClick={handleClose} className="text-xs">
                キャンセル
              </Button>
              <Button
                size="sm"
                disabled={
                  loading ||
                  loadingProfile ||
                  isBlockedByKeioRule ||
                  isBlockedGeneral ||
                  isOnlineSubmitDisabled ||
                  isProfileMismatched ||
                  !isAllConditionsSatisfied ||
                  !realNameNative.trim() ||
                  !realNameEnglish.trim() ||
                  (!isOnline && Boolean(experiment.slots?.length) && !selectedSlotId)
                }
                onClick={handleApply}
                className={`text-xs font-bold gap-1.5 min-w-32 ${
                  isProfileMismatched
                    ? 'bg-destructive/80 hover:bg-destructive text-destructive-foreground opacity-50 cursor-not-allowed'
                    : 'bg-primary text-primary-foreground'
                }`}
              >
                {loading ? (
                  <Loader2 className="size-3.5 animate-spin" />
                ) : (
                  <ShieldCheck className="size-3.5" />
                )}
                <span>
                  {isBlockedByKeioRule
                    ? '慶應認証バッジが必要です'
                    : isProfileMismatched
                    ? '条件不一致のため応募不可'
                    : isBlockedGeneral
                    ? isLongTerm
                      ? '参加登録済みです'
                      : '応募上限に達しています'
                    : !isAllConditionsSatisfied
                    ? '参加条件の同意が必要です'
                    : isLongTerm
                    ? '継続実験に参加登録する'
                    : isOnline
                    ? isOnlineReserved
                      ? '回答完了を記録する'
                      : '枠を確保して参加する'
                    : '応募を確定する'}
                </span>
              </Button>
            </div>
          </div>
        )}
      </DialogContent>
    </Dialog>
  )
}