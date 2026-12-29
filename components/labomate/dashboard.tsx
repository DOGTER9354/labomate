'use client'

import { MyBookingsDialog, type BookingModalType } from '@/components/labomate/my-bookings-dialog'
import { useLanguage } from '@/lib/language-context'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  CalendarCheck,
  SearchX,
  Building2,
  Globe2,
  CheckCircle2,
  Clock,
  Timer,
  CalendarRange,
  MapPin,
  ArrowRight,
  Gift,
  Calendar,
  RefreshCw,
  ShieldCheck,
  FileText,
  HeartHandshake,
  Smartphone,
  Download,
  Share,
  PlusSquare,
  X,
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import Link from 'next/link'
import { TopNav } from '@/components/labomate/top-nav'
import { ExperimentCard, type ParticipationStatus } from '@/components/labomate/experiment-card'
import { ExperimentDialog } from '@/components/labomate/experiment-dialog'
import { CreateExperimentDialog } from '@/components/labomate/create-experiment-dialog'
import { WelcomeDialog, WELCOME_SEEN_KEY } from '@/components/labomate/welcome-dialog'
import { OnboardingTour, tourDoneKey } from '@/components/labomate/onboarding-tour'
import { ParticipantCalendar, buildCalendarEvents } from '@/components/labomate/participant-calendar'
import { SearchFilterPanel } from '@/components/labomate/search-filter-panel'
import {
  DEFAULT_FILTERS,
  SORT_OPTIONS,
  countActiveFilters,
  matchesFilters,
  matchesQuery,
  sortExperiments,
  type ExperimentFilters,
  type FilterProfile,
  type SortId,
} from '@/lib/experiment-filters'
import { fetchFollowing } from '@/lib/follows'
import {
  formatYen,
  resolveCategories,
  resolveImagePaths,
  type Experiment,
  type ExperimentCategory,
} from '@/lib/experiments'
import { supabase } from '@/lib/supabase'
import { isUpcomingBooking, parseSlotTime } from '@/lib/slot-time'
import { experimentHref, takeReturnExp } from '@/lib/login-return'
import { useAuth } from '@/lib/auth-context'

type StudyModeTab = 'all' | 'in-person' | 'online'

const PROFILE_STORAGE_KEY = 'colabo_user_profile'

interface UserApplicationRecord {
  id: string
  experiment_id: string
  experiment_title: string
  slot_id: string | null
  slot_time: string | null
  format: string
  status: string
  applied_at: string
}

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

type BookingCount = { experiment_id: string; slot_id: string | null; booked: number }

// DB の行と枠ごとの予約件数を、画面で使う形にする
function toExperiment(item: any, bookingCounts: BookingCount[]): Experiment {
  const isOnline =
    Boolean(item.survey_url) ||
    item.format?.includes('オンライン') ||
    item.format?.includes('online') ||
    item.location?.includes('オンライン')

  const isLongTerm = Boolean(item.is_long_term)

  // 募集者が選んだカテゴリ（experiments.categories / category）を優先。未設定・未知の値のときだけ field から推測する
  let categories = resolveCategories(item.categories, item.category)
  if (categories.length === 0) {
    let guessed: ExperimentCategory = 'Other'
    if (item.field?.includes('経済')) guessed = 'Behavioral Economics'
    else if (item.field?.includes('VR') || item.field?.includes('視線')) guessed = 'VR / Eye-Tracking'
    else if (isOnline) guessed = 'Online Survey'
    categories = [guessed]
  }

  let parsedSlots: any[] = []
  if (Array.isArray(item.slots)) {
    parsedSlots = item.slots
  } else if (typeof item.slots === 'string') {
    try {
      parsedSlots = JSON.parse(item.slots)
    } catch (e) {
      parsedSlots = []
    }
  }

  const expCounts = bookingCounts.filter(
    (c) => String(c.experiment_id) === String(item.id)
  )
  const totalBookedCount = expCounts.reduce((sum, c) => sum + Number(c.booked), 0)

  const updatedSlots = parsedSlots.map((slot: any) => {
    const slotAppsCount = expCounts
      .filter((c) => c.slot_id && String(c.slot_id) === String(slot.id))
      .reduce((sum, c) => sum + Number(c.booked), 0)

    return {
      ...slot,
      bookedCount: slotAppsCount,
    }
  })

  const rewardText =
    isOnline && !isLongTerm
      ? '学内協力（謝礼なし）'
      : item.reward ||
        (Number(item.reward_amount) > 0
          ? `${item.reward_type ? `${item.reward_type} ` : ''}${formatYen(Number(item.reward_amount))}`
          : item.reward_type || '謝礼なし')

  const slotsCapacitySum = updatedSlots.reduce(
    (acc, cur) => acc + (Number(cur.capacity) || 0),
    0
  )
  const spotsTotalVal =
    Number(item.spots_total) ||
    Number(item.max_participants) ||
    (slotsCapacitySum > 0 ? slotsCapacitySum : 10)

  const calculatedSpotsLeft = Math.max(0, spotsTotalVal - totalBookedCount)

  const resolvedExpiryHours = isLongTerm
    ? 0
    : item.expiry_hours !== null && item.expiry_hours !== undefined
    ? Number(item.expiry_hours)
    : 24

  return {
    id: item.id,
    createdBy: item.created_by || undefined,
    created_at: item.created_at || undefined,
    ownerUnverified: Boolean(item.created_by) && item.owner_verified === false,
    title: item.title || '無題の実験',
    category: categories[0],
    categories,
    imagePaths: resolveImagePaths(item.image_paths),
    image_paths: resolveImagePaths(item.image_paths),
    department: item.department || item.field || '分野未設定',
    labName: item.lab_name || item.lab || '研究室未設定',
    professor: item.professor || '指導教員',
    contact: item.contact || '',
    location:
      item.location ||
      (isOnline
        ? isLongTerm
          ? 'オンライン（継続実験・Discord等）'
          : 'オンライン（Webアンケート）'
        : ''),
    mode: isOnline ? 'online' : 'in-person',
    durationMins: Number(item.duration_mins) || parseInt(item.duration) || 30,
    duration_mins: Number(item.duration_mins) || parseInt(item.duration) || 30,
    rewardAmount: isOnline && !isLongTerm ? 0 : Number(item.reward_amount) || 0,
    rewardType: isOnline && !isLongTerm ? '謝礼なし' : item.reward_type || 'Amazonギフト券',
    reward: rewardText,
    spotsLeft: calculatedSpotsLeft,
    spotsTotal: Math.max(1, spotsTotalVal),
    spots_left: calculatedSpotsLeft,
    spots_total: Math.max(1, spotsTotalVal),
    allowMultipleSlots: Boolean(item.allow_multiple_slots),
    allow_multiple_slots: Boolean(item.allow_multiple_slots),
    requires_keio_badge: Boolean(item.requires_keio_badge),
    requiresKeioBadge: Boolean(item.requires_keio_badge),
    isPrivate: Boolean(item.is_private),
    is_private: Boolean(item.is_private),
    isLongTerm: isLongTerm,
    is_long_term: isLongTerm,
    durationSpan: item.duration_span || '',
    duration_span: item.duration_span || '',
    participationFrequency: item.participation_frequency || '',
    participation_frequency: item.participation_frequency || '',
    requirements: Array.isArray(item.requirements)
      ? item.requirements
      : item.requirements
      ? [item.requirements]
      : ['慶應義塾大学の学生・院生'],
    description: item.description || '',
    ethicsId: item.ethics_id || 'ETH-2026-PENDING',
    surveyUrl: item.survey_url || undefined,
    expiryHours: resolvedExpiryHours,
    expiry_hours: resolvedExpiryHours,
    slots: updatedSlots,
  } as any
}

export function Dashboard() {
  const { user, loading: authLoading } = useAuth()
  const { t, language } = useLanguage()
  const isJa = language === 'ja'

  const [query, setQuery] = useState('')
  const [filters, setFilters] = useState<ExperimentFilters>(DEFAULT_FILTERS)
  const [sort, setSort] = useState<SortId>('newest')
  // 「自分に合うもの」絞り込み用。プロフィール（labomate_user_profile）の適性項目だけ読む
  const [filterProfile, setFilterProfile] = useState<FilterProfile>({
    dominantHand: '設定なし',
    vision: '設定なし',
    gender: '設定なし',
  })
  const [following, setFollowing] = useState<{ userId: string; ids: Set<string> } | null>(null)
  const followingIds = user && following?.userId === user.id ? following.ids : null
  const [modeTab, setModeTab] = useState<StudyModeTab>('all')
  const [selected, setSelected] = useState<Experiment | null>(null)
  const [dialogOpen, setDialogOpen] = useState(false)
  const [createDialogOpen, setCreateDialogOpen] = useState(false)

  const [myBookingsOpen, setMyBookingsOpen] = useState(false)
  const [bookingsModalType, setBookingsModalType] = useState<BookingModalType>('in-person')

  const [isRefreshing, setIsRefreshing] = useState(false)
  const [userStatusMap, setUserStatusMap] = useState<Record<string, ParticipationStatus>>({})
  const [bookings, setBookings] = useState<Record<string, string>>({})
  const [userApplications, setUserApplications] = useState<UserApplicationRecord[]>([])

  const [experiments, setExperiments] = useState<Experiment[]>([])
  const [hasLoaded, setHasLoaded] = useState(false)
  const [loadError, setLoadError] = useState(false)
  const [userName, setUserName] = useState('周誠')
  const [toastMessage, setToastMessage] = useState<string | null>(null)
  const [nowMs, setNowMs] = useState(() => Date.now())
  const initialDeepLinkHandled = useRef(false)
  const sharedLoadFailed = useRef(false)
  const [linkError, setLinkError] = useState<'missing' | 'failed' | null>(null)

  // 初回案内：未ログイン→ウェルカムダイアログ、ログイン済み→操作ツアー（どちらも一度きり）
  const [welcomeOpen, setWelcomeOpen] = useState(false)
  const [tourOpen, setTourOpen] = useState(false)
  const onboardingChecked = useRef(false)

  const [isStandaloneApp, setIsStandaloneApp] = useState(true)
  const [isIosDevice, setIsIosDevice] = useState(false)
  const [deferredPrompt, setDeferredPrompt] = useState<any>(null)
  const [showIosInstallGuide, setShowIosInstallGuide] = useState(false)

  useEffect(() => {
    const standalone =
      window.matchMedia('(display-mode: standalone)').matches ||
      (window.navigator as any).standalone === true
    setIsStandaloneApp(standalone)

    const ua = window.navigator.userAgent.toLowerCase()
    setIsIosDevice(/iphone|ipad|ipod/.test(ua))

    const handleBeforeInstallPrompt = (e: Event) => {
      e.preventDefault()
      setDeferredPrompt(e)
    }

    window.addEventListener('beforeinstallprompt', handleBeforeInstallPrompt)
    return () => window.removeEventListener('beforeinstallprompt', handleBeforeInstallPrompt)
  }, [])

  const handleDownloadAppClick = async () => {
    if (deferredPrompt) {
      deferredPrompt.prompt()
      const { outcome } = await deferredPrompt.userChoice
      if (outcome === 'accepted') {
        setIsStandaloneApp(true)
      }
      setDeferredPrompt(null)
    } else {
      setShowIosInstallGuide((prev) => !prev)
    }
  }

  useEffect(() => {
    const cached = localStorage.getItem(PROFILE_STORAGE_KEY)
    if (cached) {
      try {
        const parsed = JSON.parse(cached)
        if (parsed.name) setUserName(parsed.name)
      } catch (e) {
        console.error(e)
      }
    }
  }, [])

  const fetchUserBookings = useCallback(async () => {
    if (!user) {
      setUserApplications([])
      setBookings({})
      setUserStatusMap({})
      return
    }

    try {
      const { data, error } = await supabase
        .from('applications')
        .select('*')
        .or(`applicant_id.eq.${user.id},applicant_email.eq.${user.email}`)
        .neq('status', 'キャンセル済み')
        .neq('status', '中止・募集終了')
        .order('applied_at', { ascending: false })

      if (!error && data) {
        const now = new Date().getTime()
        const statusMap: Record<string, ParticipationStatus> = {}
        const bookingMap: Record<string, string> = {}
        const activeApps: UserApplicationRecord[] = []

        for (const app of data) {
          const expId = String(app.experiment_id)
          const isDone =
            app.status?.includes('回答完了') ||
            app.status === '完了' ||
            app.status?.includes('無効')
          const isOnline =
            app.format === 'オンライン' ||
            app.slot_id === 'online_survey' ||
            app.slot_time?.includes('オンライン')

          const matchedExp = experiments.find((e) => String(e.id) === expId) as any
          const isExpLongTerm = Boolean(matchedExp?.is_long_term || matchedExp?.isLongTerm)

          // ★ 単発オンライン調査のみ有効期限チェック（継続実験は自動失効させない）
          // 募集が読めないときは期限が分からないので、失効させない
          if (matchedExp && isOnline && !isExpLongTerm && !isDone && app.status === '確定') {
            const rawExpiry = matchedExp?.expiry_hours ?? matchedExp?.expiryHours
            const expiryHours =
              rawExpiry !== null && rawExpiry !== undefined ? Number(rawExpiry) : 24
            const appliedTime = new Date(app.applied_at).getTime()
            const elapsedHours = (now - appliedTime) / (1000 * 60 * 60)

            if (expiryHours > 0 && elapsedHours >= expiryHours) {
              await supabase
                .from('applications')
                .update({ status: '期限切れ（未回答）' })
                .eq('id', app.id)

              continue
            }
          }

          if (isDone) {
            statusMap[expId] = 'completed'
          } else if (app.status !== '期限切れ（未回答）') {
            activeApps.push(app)
            statusMap[expId] = 'applied'
            bookingMap[expId] = app.slot_id ? String(app.slot_id) : 'booked'
          }
        }

        setUserApplications(activeApps)
        setBookings(bookingMap)
        setUserStatusMap(statusMap)
      } else {
        setUserApplications([])
        setBookings({})
        setUserStatusMap({})
      }
    } catch (err) {
      console.error('Failed to sync user bookings:', err)
      setUserApplications([])
      setBookings({})
      setUserStatusMap({})
    }
  }, [user, experiments])

  const fetchExperiments = useCallback(async () => {
    try {
      // 応募の中身は本人と募集者しか読めないので、枠ごとの件数だけを DB の関数から受け取る
      const [{ data: expData, error: expError }, { data: countData, error: countError }] =
        await Promise.all([
          supabase.from('experiments').select('*').order('created_at', { ascending: false }),
          supabase.rpc('get_booking_counts'),
        ])

      if (expError) {
        console.error('Supabase fetch error:', expError)
        setLoadError(true)
        return
      }

      // 件数が分からないまま表示すると全枠が空きに見えるので、一覧を更新しない
      if (countError) {
        console.error('Fetch booking counts error:', countError)
        setLoadError(true)
        return
      }

      const rows: any[] = [...(expData || [])]
      let bookingCounts: BookingCount[] = countData || []

      // 限定公開の募集は一覧に含まれないので、共有リンクで開いた1件だけ ID を指定して取得する
      const sharedId = new URLSearchParams(window.location.search).get('exp')
      sharedLoadFailed.current = false
      if (sharedId && !rows.some((r) => String(r.id) === sharedId)) {
        const [{ data: shared, error: sharedError }, { data: sharedCounts, error: sharedCountError }] = await Promise.all([
          supabase.rpc('get_shared_experiment', { p_id: sharedId }),
          supabase.rpc('get_experiment_booking_counts', { p_id: sharedId }),
        ])
        // 22P02 は ID の形式の誤りなので、通信の失敗ではなく「リンクが違う」扱いにする
        sharedLoadFailed.current = [sharedError, sharedCountError].some((e) => e && e.code !== '22P02')
        if (shared?.length && sharedCounts) {
          rows.push(...shared)
          bookingCounts = [
            ...bookingCounts.filter((c) => String(c.experiment_id) !== sharedId),
            ...sharedCounts,
          ]
        }
      }

      // 取り下げた募集は、本人や参加者には DB から読めるので、一覧からはここで外す
      const next: Experiment[] = rows.filter((item: any) => !item.withdrawn_at).map((item: any) => toExperiment(item, bookingCounts))
      setExperiments(next)
      setLoadError(false)
      return next
    } catch (err) {
      console.error('Error fetching experiments:', err)
      setLoadError(true)
    } finally {
      setHasLoaded(true)
    }
    // ログイン状態で読める募集が変わるので、切り替わったら取り直す
  }, [user?.id])

  useEffect(() => {
    if (!authLoading) {
      fetchExperiments()
    }
  }, [authLoading, fetchExperiments])

  useEffect(() => {
    if (!authLoading && experiments.length > 0) {
      fetchUserBookings()
    }
  }, [authLoading, experiments, fetchUserBookings])

  useEffect(() => {
    // 一覧の読み込み失敗は一覧側で案内するので、ここでは読み込めた後だけ判定する
    if (initialDeepLinkHandled.current || authLoading || !hasLoaded || loadError) return

    const expParam = new URLSearchParams(window.location.search).get('exp')
    if (!expParam) {
      initialDeepLinkHandled.current = true
      return
    }
    const target = experiments.find((e) => String(e.id) === String(expParam))
    if (target) {
      initialDeepLinkHandled.current = true
      setLinkError(null)
      setSelected(target)
      setDialogOpen(true)
    } else {
      setLinkError(sharedLoadFailed.current ? 'failed' : 'missing')
    }
  }, [experiments, authLoading, hasLoaded, loadError])

  // ログインする前に見ていた募集へ戻る
  useEffect(() => {
    if (!user) return
    const returnExp = takeReturnExp()
    if (returnExp && new URLSearchParams(window.location.search).get('exp') !== returnExp) {
      window.location.replace(experimentHref(returnExp))
    }
  }, [user])

  const removeExpParam = () => {
    const url = new URL(window.location.href)
    if (url.searchParams.has('exp')) {
      url.searchParams.delete('exp')
      window.history.replaceState({}, '', url.pathname + url.search)
    }
  }

  const dismissLinkError = () => {
    initialDeepLinkHandled.current = true
    setLinkError(null)
    removeExpParam()
  }

  useEffect(() => {
    if (authLoading || onboardingChecked.current) return
    if (typeof window === 'undefined') return

    const params = new URLSearchParams(window.location.search)

    // プロフィールの「ツアーをもう一度見る」から（?tour=1）。完了フラグに関係なく開く
    if (params.get('tour') === '1') {
      if (experiments.length === 0) return // 一覧の描画を待つ
      onboardingChecked.current = true
      params.delete('tour')
      const qs = params.toString()
      window.history.replaceState(null, '', window.location.pathname + (qs ? `?${qs}` : ''))
      setTourOpen(true)
      return
    }

    // 共有リンク（?exp=）で来た人には案内を被せない
    if (params.get('exp')) {
      onboardingChecked.current = true
      return
    }

    try {
      if (!user) {
        onboardingChecked.current = true
        if (localStorage.getItem(WELCOME_SEEN_KEY) !== 'true') setWelcomeOpen(true)
        return
      }
      if (experiments.length === 0) return // カードが出てからツアーを始める
      onboardingChecked.current = true
      if (localStorage.getItem(tourDoneKey(user.id)) !== 'true') {
        setTimeout(() => setTourOpen(true), 600)
      }
    } catch {
      // localStorage が使えない環境では案内を出さない
      onboardingChecked.current = true
    }
  }, [authLoading, user, experiments])

  const handleWelcomeDismiss = () => {
    setWelcomeOpen(false)
    try {
      localStorage.setItem(WELCOME_SEEN_KEY, 'true')
    } catch {}
  }

  const handleTourClose = () => {
    setTourOpen(false)
    if (!user) return
    try {
      localStorage.setItem(tourDoneKey(user.id), 'true')
    } catch {}
  }

  const handleRefresh = async () => {
    setIsRefreshing(true)
    try {
      await Promise.all([fetchExperiments(), fetchUserBookings()])
    } catch (e) {
      console.error('Refresh error:', e)
    } finally {
      setTimeout(() => setIsRefreshing(false), 500)
    }
  }

  const publicExperiments = useMemo(() => {
    return experiments.filter((exp) => !(exp as any).isPrivate && !(exp as any).is_private)
  }, [experiments])

  const counts = useMemo(() => {
    let inPersonCount = 0
    let onlineCount = 0
    publicExperiments.forEach((exp) => {
      if (exp.mode === 'online') onlineCount++
      else inPersonCount++
    })
    return {
      all: publicExperiments.length,
      inPerson: inPersonCount,
      online: onlineCount,
    }
  }, [publicExperiments])

  const visible = useMemo(() => {
    const filtered = publicExperiments.filter((exp) => {
      if (modeTab === 'in-person' && exp.mode === 'online') return false
      if (modeTab === 'online' && exp.mode !== 'online') return false
      if (!matchesFilters(exp, filters, filterProfile, followingIds)) return false
      return matchesQuery(exp, query)
    })
    return sortExperiments(filtered, sort)
  }, [query, filters, filterProfile, followingIds, sort, modeTab, publicExperiments])

  const activeFilterCount = countActiveFilters(filters)

  useEffect(() => {
    // ログアウトや切り替えのあとに「フォロー中」の条件が見えないまま残らないようにする
    setFilters((prev) => (prev.followingOnly ? { ...prev, followingOnly: false } : prev))
    if (!user) return
    let cancelled = false
    fetchFollowing(user.id)
      .then((list) => {
        if (!cancelled) setFollowing({ userId: user.id, ids: new Set(list.map((u) => u.id)) })
      })
      .catch((e) => console.warn('Failed to load following:', e))
    return () => {
      cancelled = true
    }
  }, [user?.id])

  // プロフィール（ローカル保存）を読み込む。ログイン状態が変わったら読み直す
  useEffect(() => {
    try {
      const cached = localStorage.getItem('labomate_user_profile')
      if (!cached) {
        setFilterProfile({ dominantHand: '設定なし', vision: '設定なし', gender: '設定なし' })
        return
      }
      const parsed = JSON.parse(cached)
      setFilterProfile({
        dominantHand: parsed.dominantHand || '設定なし',
        vision: parsed.vision || '設定なし',
        gender: parsed.gender || '設定なし',
      })
    } catch (e) {
      console.error(e)
    }
  }, [user])

  const openExperiment = (exp: Experiment) => {
    initialDeepLinkHandled.current = true
    setLinkError(null)
    setSelected(exp)
    setDialogOpen(true)
    // 詳細を開いている間は URL を ?exp=<id> にして、そのまま共有・再読込できるようにする
    if (typeof window !== 'undefined') {
      const url = new URL(window.location.href)
      url.searchParams.set('exp', String(exp.id))
      window.history.replaceState({}, '', url.pathname + url.search)
    }
  }

  const handleDialogOpenChange = (open: boolean) => {
    setDialogOpen(open)
    if (!open) removeExpParam()
  }

  const isApplicationOnline = useCallback(
    (app: UserApplicationRecord) => {
      const exp = experiments.find((e) => String(e.id) === String(app.experiment_id))
      return Boolean(
        app.format?.includes('オンライン') ||
        app.slot_id === 'online_survey' ||
        app.slot_time?.includes('オンライン') ||
        exp?.mode === 'online' ||
        Boolean(exp?.surveyUrl)
      )
    },
    [experiments]
  )

  const inPersonBookings = useMemo(() => {
    return userApplications.filter((a) => !isApplicationOnline(a))
  }, [userApplications, isApplicationOnline])

  const onlineReservedBookings = useMemo(() => {
    return userApplications.filter((a) => isApplicationOnline(a))
  }, [userApplications, isApplicationOnline])

  // 参加予定カレンダー用：対面スロットとオンライン回答締切
  const calendarEvents = useMemo(
    () =>
      buildCalendarEvents(
        userApplications,
        experiments,
        isApplicationOnline,
        isJa ? '締切' : 'deadline'
      ),
    [userApplications, experiments, isApplicationOnline, isJa]
  )

  const findExperiment = (id: unknown) => experiments.find((e) => String(e.id) === String(id))
  const isUpcoming = (a: UserApplicationRecord) =>
    isUpcomingBooking(a, findExperiment(a.experiment_id) as any)

  // 対面はこれからの予約を日時の早い順に。日時が読み取れないものは最後
  const slotStartMs = (a: UserApplicationRecord) =>
    parseSlotTime(a.slot_time, a.applied_at)?.start.getTime() ?? Number.MAX_SAFE_INTEGER
  const upcomingInPerson = inPersonBookings
    .filter(isUpcoming)
    .sort((a, b) => slotStartMs(a) - slotStartMs(b))

  // オンラインは回答締切の近い順に。期限なし・継続実験は後ろ
  const deadlineMs = (a: UserApplicationRecord) => {
    const exp = findExperiment(a.experiment_id) as any
    if (!exp || exp.is_long_term) return Number.MAX_SAFE_INTEGER
    const hours = Number(exp.expiry_hours ?? 24)
    return hours > 0 ? new Date(a.applied_at).getTime() + hours * 3600_000 : Number.MAX_SAFE_INTEGER
  }
  const upcomingOnline = onlineReservedBookings
    .filter(isUpcoming)
    .sort((a, b) => deadlineMs(a) - deadlineMs(b))

  const nextInPersonBooking = upcomingInPerson[0] ?? null
  const nextInPersonExperiment = nextInPersonBooking
    ? experiments.find((e) => String(e.id) === String(nextInPersonBooking.experiment_id))
    : null

  const nextOnlineBooking = upcomingOnline[0] ?? null
  const nextOnlineExperiment = nextOnlineBooking
    ? experiments.find((e) => String(e.id) === String(nextOnlineBooking.experiment_id))
    : null

  const nextOnlineIsLongTerm = Boolean(
    (nextOnlineExperiment as any)?.is_long_term || (nextOnlineExperiment as any)?.isLongTerm
  )
  const nextOnlineDurationSpan =
    (nextOnlineExperiment as any)?.duration_span || (nextOnlineExperiment as any)?.durationSpan || ''
  const nextOnlineFrequency =
    (nextOnlineExperiment as any)?.participation_frequency ||
    (nextOnlineExperiment as any)?.participationFrequency ||
    ''

  const nextOnlineExpiryHours = useMemo(() => {
    if (nextOnlineIsLongTerm) return 0
    const expAny = nextOnlineExperiment as any
    const raw = expAny?.expiry_hours ?? expAny?.expiryHours
    return raw !== null && raw !== undefined ? Number(raw) : 24
  }, [nextOnlineExperiment, nextOnlineIsLongTerm])

  useEffect(() => {
    if (!nextOnlineBooking || nextOnlineIsLongTerm) return
    setNowMs(Date.now())
    const timer = setInterval(() => {
      setNowMs(Date.now())
    }, 1000)
    return () => clearInterval(timer)
  }, [nextOnlineBooking, nextOnlineIsLongTerm])

  const nextOnlineRemaining =
    nextOnlineBooking && !nextOnlineIsLongTerm
      ? formatRemainingTime(nextOnlineBooking.applied_at, nextOnlineExpiryHours, nowMs)
      : null

  // 定員で予約できなかったら、開いている詳細の残り枠も最新にする
  const handleCapacityError = async (experimentId: string) => {
    const latest = (await fetchExperiments())?.find((e) => String(e.id) === experimentId)
    if (latest) setSelected((prev) => (prev && String(prev.id) === experimentId ? latest : prev))
  }

  const handleConfirmBooking = (experimentId: string, slotId: string) => {
    setBookings((prev) => ({ ...prev, [experimentId]: slotId }))

    setExperiments((prev) =>
      prev.map((exp) => {
        if (String(exp.id) === String(experimentId)) {
          const expAny = exp as any
          const total = Number(expAny.spotsTotal ?? expAny.spots_total ?? 10)
          const currentLeft = Number(expAny.spotsLeft ?? expAny.spots_left ?? total)
          const newLeft = Math.max(0, currentLeft - 1)

          let rawSlots = expAny.slots
          if (typeof rawSlots === 'string') {
            try { rawSlots = JSON.parse(rawSlots) } catch (e) { rawSlots = [] }
          }
          let newSlots = Array.isArray(rawSlots) ? [...rawSlots] : []
          if (newSlots.length > 0) {
            newSlots = newSlots.map((s: any) => {
              if (String(s.id) === String(slotId)) {
                const booked = Number(s.bookedCount ?? 0)
                return { ...s, bookedCount: booked + 1 }
              }
              return s
            })
          }

          return {
            ...exp,
            spotsLeft: newLeft,
            spots_left: newLeft,
            slots: newSlots,
          } as any
        }
        return exp
      })
    )

    const message = isJa ? '参加登録が完了しました！' : 'Participation confirmed!'
    setToastMessage(message)
    setTimeout(() => {
      setToastMessage(null)
    }, 4000)

    setTimeout(() => {
      fetchUserBookings()
      fetchExperiments()
    }, 500)
  }

  const openBookingsModal = (type: BookingModalType) => {
    setBookingsModalType(type)
    setMyBookingsOpen(true)
  }

  return (
    <div className="min-h-dvh w-full overflow-x-hidden bg-background text-foreground relative flex flex-col">
      <TopNav
        onOpenCreateModal={() => setCreateDialogOpen(true)}
        userName={userName}
      />

      <main className="mx-auto max-w-7xl px-3.5 py-5 sm:px-6 lg:px-8 lg:py-8 space-y-5 sm:space-y-6 flex-1 w-full">
        {linkError && (
          <div role="alert" className="flex items-center justify-between gap-3 rounded-xl border border-amber-500/40 bg-amber-500/10 p-3 text-xs">
            <p className="font-semibold text-foreground">
              {linkError === 'missing'
                ? isJa ? 'この募集は開けません。募集が終了したか、リンクが正しくありません。' : 'This study is unavailable. It may have ended, or the link is wrong.'
                : isJa ? '募集を読み込めませんでした。' : 'Could not load this study.'}
            </p>
            <div className="flex shrink-0 gap-2">
              {linkError === 'failed' && (
                <Button size="sm" onClick={() => window.location.reload()} className="h-7 text-xs">
                  {isJa ? '再読み込み' : 'Reload'}
                </Button>
              )}
              <Button size="sm" variant="outline" onClick={dismissLinkError} className="h-7 text-xs">
                {isJa ? '閉じる' : 'Close'}
              </Button>
            </div>
          </div>
        )}

        {/* 最上部：セッション別ダッシュボード */}
        <div className="space-y-4">
          {/* ① 学内対面実験セッション */}
          {nextInPersonBooking ? (
            <section
              aria-label="Your Next In-Person Session"
              className="rounded-2xl border border-primary/25 bg-gradient-to-br from-primary/10 via-card to-card p-4 sm:p-5 shadow-xs transition-all"
            >
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b pb-3">
                <div className="flex items-center gap-2">
                  <span className="flex size-7 items-center justify-center rounded-lg bg-primary text-primary-foreground">
                    <CalendarCheck className="size-4" />
                  </span>
                  <span className="text-xs font-bold text-foreground">
                    {isJa ? '次の対面参加セッション' : 'Next In-Person Session'}
                  </span>
                  <Badge
                    variant="outline"
                    className="text-[10px] px-1.5 py-0 bg-background/80 text-emerald-600 border-emerald-500/30 font-semibold"
                  >
                    {nextInPersonBooking.status || '確定'}
                  </Badge>
                </div>

                <button
                  type="button"
                  onClick={() => openBookingsModal('in-person')}
                  className="text-xs font-bold text-primary hover:underline flex items-center gap-1 self-start sm:self-auto"
                >
                  <span>{isJa ? `対面の予約一覧（今後${upcomingInPerson.length}件）` : `View all (${upcomingInPerson.length})`}</span>
                  <ArrowRight className="size-3.5" />
                </button>
              </div>

              <div className="pt-3 flex flex-col md:flex-row md:items-center justify-between gap-4">
                <div className="space-y-1.5 min-w-0">
                  <h2 className="text-sm sm:text-base font-bold text-foreground leading-snug truncate">
                    {nextInPersonBooking.experiment_title || nextInPersonExperiment?.title || '実験セッション'}
                  </h2>

                  <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted-foreground">
                    {nextInPersonBooking.slot_time && (
                      <span className="flex items-center gap-1 text-foreground font-semibold">
                        <Clock className="size-3.5 text-primary" />
                        <span>{nextInPersonBooking.slot_time}</span>
                      </span>
                    )}
                    {nextInPersonExperiment?.location && (
                      <span className="flex items-center gap-1">
                        <MapPin className="size-3.5" />
                        <span>{nextInPersonExperiment.location}</span>
                      </span>
                    )}
                    {(nextInPersonExperiment as any)?.reward && (
                      <span className="flex items-center gap-1 text-foreground/80 font-medium">
                        <Gift className="size-3.5 text-amber-500" />
                        <span>謝礼: {(nextInPersonExperiment as any).reward}</span>
                      </span>
                    )}
                  </div>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  {nextInPersonExperiment && (
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => openExperiment(nextInPersonExperiment)}
                      className="h-8 text-xs font-bold gap-1 bg-background"
                    >
                      <span>{isJa ? '詳細・教室を確認' : 'View Details'}</span>
                    </Button>
                  )}
                  <Button
                    size="sm"
                    variant="secondary"
                    onClick={() => openBookingsModal('in-person')}
                    className="h-8 text-xs font-semibold text-muted-foreground hover:text-foreground"
                  >
                    <span>{isJa ? '変更・キャンセル' : 'Manage'}</span>
                  </Button>
                </div>
              </div>
            </section>
          ) : null}

          {/* ② オンライン調査・継続実験セッション */}
          {nextOnlineBooking ? (
            <section
              aria-label="Online Study Session"
              className={`rounded-2xl border p-4 sm:p-5 shadow-xs transition-all ${
                nextOnlineIsLongTerm
                  ? 'border-indigo-500/30 bg-gradient-to-br from-indigo-500/10 via-card to-card'
                  : 'border-blue-500/30 bg-gradient-to-br from-blue-500/10 via-card to-card'
              }`}
            >
              <div
                className={`flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b pb-3 ${
                  nextOnlineIsLongTerm ? 'border-indigo-500/20' : 'border-blue-500/20'
                }`}
              >
                <div className="flex items-center gap-2">
                  <span
                    className={`flex size-7 items-center justify-center rounded-lg text-white ${
                      nextOnlineIsLongTerm ? 'bg-indigo-600' : 'bg-blue-600'
                    }`}
                  >
                    {nextOnlineIsLongTerm ? (
                      <CalendarRange className="size-4" />
                    ) : (
                      <FileText className="size-4" />
                    )}
                  </span>
                  <span className="text-xs font-bold text-foreground">
                    {nextOnlineIsLongTerm
                      ? isJa
                        ? '参加中のオンライン継続実験'
                        : 'Ongoing Online Study'
                      : isJa
                      ? '回答待ちのオンライン調査（枠確保済み）'
                      : 'Online Survey Awaiting Your Response'}
                  </span>
                  <Badge
                    variant="outline"
                    className={`text-[10px] px-1.5 py-0 bg-background/80 font-semibold ${
                      nextOnlineIsLongTerm
                        ? 'text-indigo-600 dark:text-indigo-400 border-indigo-500/30'
                        : 'text-blue-600 dark:text-blue-400 border-blue-500/30'
                    }`}
                  >
                    {nextOnlineIsLongTerm ? '参加中' : '回答待ち'}
                  </Badge>
                </div>

                <div className="flex items-center gap-2">
                  {upcomingOnline.length > 1 && (
                    <span className="text-[11px] text-muted-foreground">
                      他 {upcomingOnline.length - 1}件あり
                    </span>
                  )}
                  <button
                    type="button"
                    onClick={() => openBookingsModal('online')}
                    className={`text-xs font-bold hover:underline flex items-center gap-1 ${
                      nextOnlineIsLongTerm
                        ? 'text-indigo-600 dark:text-indigo-400'
                        : 'text-blue-600 dark:text-blue-400'
                    }`}
                  >
                    <span>{isJa ? `オンライン一覧（今後${upcomingOnline.length}件）` : `View all (${upcomingOnline.length})`}</span>
                    <ArrowRight className="size-3.5" />
                  </button>
                </div>
              </div>

              <div className="pt-3 flex flex-col md:flex-row md:items-center justify-between gap-4">
                <div className="space-y-1.5 min-w-0">
                  <h2 className="text-sm sm:text-base font-bold text-foreground leading-snug truncate">
                    {nextOnlineBooking.experiment_title || nextOnlineExperiment?.title || 'オンライン調査'}
                  </h2>

                  {nextOnlineIsLongTerm ? (
                    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted-foreground">
                      {nextOnlineDurationSpan && (
                        <span className="flex items-center gap-1 text-indigo-600 dark:text-indigo-400 font-semibold">
                          <CalendarRange className="size-3.5" />
                          <span>期間: {nextOnlineDurationSpan}</span>
                        </span>
                      )}
                      {nextOnlineFrequency && (
                        <span className="text-foreground/80 font-medium">
                          頻度目安: {nextOnlineFrequency}
                        </span>
                      )}
                      <span className="text-[11px] text-muted-foreground font-mono">
                        参加登録: {formatAppliedDateTime(nextOnlineBooking.applied_at)}
                      </span>
                    </div>
                  ) : (
                    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted-foreground">
                      <span className="flex items-center gap-1 text-blue-600 dark:text-blue-400 font-semibold">
                        <Clock className="size-3.5" />
                        <span>所要時間: 約{nextOnlineExperiment?.durationMins || 10}分</span>
                      </span>
                      <span className="flex items-center gap-1">
                        <HeartHandshake className="size-3.5 text-muted-foreground" />
                        <span>学内協力（謝礼なし）</span>
                      </span>
                      <span className="text-[11px] text-muted-foreground font-mono">
                        エントリー: {formatAppliedDateTime(nextOnlineBooking.applied_at)}
                      </span>
                      <span className="text-[11px] text-foreground/80 font-medium">
                        回答有効時間: {nextOnlineExpiryHours > 0 ? `${nextOnlineExpiryHours}時間以内` : '無制限'}
                      </span>
                      {nextOnlineRemaining && (
                        <span
                          className={`flex items-center gap-1 text-[11px] font-mono font-bold ${
                            nextOnlineRemaining.isExpired || nextOnlineRemaining.isUrgent
                              ? 'text-rose-500'
                              : nextOnlineExpiryHours > 0
                              ? 'text-amber-500'
                              : 'text-emerald-500'
                          }`}
                        >
                          <Timer className="size-3.5" />
                          <span>回答残り時間: {nextOnlineRemaining.text}</span>
                        </span>
                      )}
                    </div>
                  )}
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  {nextOnlineExperiment && (
                    <Button
                      size="sm"
                      onClick={() => openExperiment(nextOnlineExperiment)}
                      className={`h-8 text-xs font-bold gap-1 text-white ${
                        nextOnlineIsLongTerm
                          ? 'bg-indigo-600 hover:bg-indigo-700'
                          : 'bg-blue-600 hover:bg-blue-700'
                      }`}
                    >
                      <span>
                        {nextOnlineIsLongTerm
                          ? isJa
                            ? '参加者案内・詳細を確認'
                            : 'View Guide'
                          : isJa
                          ? '今すぐ回答する'
                          : 'Start Survey'}
                      </span>
                      <ArrowRight className="size-3.5" />
                    </Button>
                  )}
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => openBookingsModal('online')}
                    className="h-8 text-xs font-semibold"
                  >
                    <span>辞退</span>
                  </Button>
                </div>
              </div>
            </section>
          ) : null}

          {/* 終わった予約しかない種類も、一覧は開けるようにする */}
          {((!nextInPersonBooking && inPersonBookings.length > 0) ||
            (!nextOnlineBooking && onlineReservedBookings.length > 0)) && (
            <div className="flex flex-wrap justify-end gap-x-4 gap-y-1">
              {!nextInPersonBooking && inPersonBookings.length > 0 && (
                <button type="button" onClick={() => openBookingsModal('in-person')} className="text-xs font-bold text-primary hover:underline">
                  {isJa ? '対面の予約一覧' : 'In-person bookings'}
                </button>
              )}
              {!nextOnlineBooking && onlineReservedBookings.length > 0 && (
                <button type="button" onClick={() => openBookingsModal('online')} className="text-xs font-bold text-primary hover:underline">
                  {isJa ? 'オンラインの予約一覧' : 'Online bookings'}
                </button>
              )}
            </div>
          )}

          {/* どちらも予約がない場合 */}
          {!nextInPersonBooking && !nextOnlineBooking && (
            <div className="rounded-xl border border-dashed bg-card/60 p-3 sm:p-4 flex items-center justify-between gap-3 text-xs">
              <div className="flex items-center gap-2.5 min-w-0">
                <span className="flex size-7 shrink-0 items-center justify-center rounded-lg bg-muted text-muted-foreground">
                  <Calendar className="size-4" />
                </span>
                <div className="min-w-0">
                  <p className="font-semibold text-foreground">
                    {isJa ? '現在、参加予定・回答待ちの実験はありません' : 'No upcoming sessions'}
                  </p>
                  <p className="text-[11px] text-muted-foreground">
                    {isJa ? '一覧から関心のある実験やアンケートに参加してみましょう！' : 'Find and join studies from the list below!'}
                  </p>
                </div>
              </div>
            </div>
          )}
        </div>

        {/* 参加予定カレンダー（ログイン中のみ・初期は折りたたみ） */}
        {user && (
          <ParticipantCalendar
            events={calendarEvents}
            onOpenExperiment={(expId) => {
              const targetExp = experiments.find((e) => String(e.id) === String(expId))
              if (targetExp) openExperiment(targetExp)
            }}
          />
        )}

        {/* 2大カテゴリ切り替えタブ ＋ アプリダウンロードバナー */}
        <div data-tour="mode-tabs" className="rounded-2xl border bg-card/60 p-2 sm:p-2.5 shadow-sm backdrop-blur">
          <div className="grid grid-cols-3 gap-1 sm:gap-2">
            <button
              type="button"
              onClick={() => setModeTab('all')}
              className={`flex items-center justify-center gap-1 sm:gap-2 py-2 sm:py-2.5 px-1.5 sm:px-3 rounded-xl text-[11px] sm:text-sm font-bold transition-all ${
                modeTab === 'all'
                  ? 'bg-primary text-primary-foreground shadow-sm'
                  : 'text-muted-foreground hover:bg-muted/70 hover:text-foreground'
              }`}
            >
              <span className="truncate">{isJa ? 'すべて' : 'All'}</span>
              <Badge
                variant="secondary"
                className={`text-[10px] px-1.5 py-0 shrink-0 ${
                  modeTab === 'all'
                    ? 'bg-primary-foreground/20 text-primary-foreground'
                    : 'bg-muted text-muted-foreground'
                }`}
              >
                {counts.all}
              </Badge>
            </button>

            <button
              type="button"
              onClick={() => setModeTab('in-person')}
              className={`flex items-center justify-center gap-1 sm:gap-2 py-2 sm:py-2.5 px-1.5 sm:px-3 rounded-xl text-[11px] sm:text-sm font-bold transition-all ${
                modeTab === 'in-person'
                  ? 'bg-primary text-primary-foreground shadow-sm'
                  : 'text-muted-foreground hover:bg-muted/70 hover:text-foreground'
              }`}
            >
              <Building2 className="size-3.5 sm:size-4 shrink-0" />
              <span className="truncate">{isJa ? '学内対面' : 'In-Person'}</span>
              <Badge
                variant="secondary"
                className={`text-[10px] px-1.5 py-0 shrink-0 ${
                  modeTab === 'in-person'
                    ? 'bg-primary-foreground/20 text-primary-foreground'
                    : 'bg-muted text-muted-foreground'
                }`}
              >
                {counts.inPerson}
              </Badge>
            </button>

            <button
              type="button"
              onClick={() => setModeTab('online')}
              className={`flex items-center justify-center gap-1 sm:gap-2 py-2 sm:py-2.5 px-1.5 sm:px-3 rounded-xl text-[11px] sm:text-sm font-bold transition-all ${
                modeTab === 'online'
                  ? 'bg-primary text-primary-foreground shadow-sm'
                  : 'text-muted-foreground hover:bg-muted/70 hover:text-foreground'
              }`}
            >
              <Globe2 className="size-3.5 sm:size-4 shrink-0" />
              <span className="truncate">{isJa ? 'オンライン' : 'Online'}</span>
              <Badge
                variant="secondary"
                className={`text-[10px] px-1.5 py-0 shrink-0 ${
                  modeTab === 'online'
                    ? 'bg-primary-foreground/20 text-primary-foreground'
                    : 'bg-muted text-muted-foreground'
                }`}
              >
                {counts.online}
              </Badge>
            </button>
          </div>

          <div className="mt-2 pt-2 border-t flex flex-col sm:flex-row sm:items-center justify-between px-1.5 sm:px-2 text-[11px] text-muted-foreground gap-2">
            <div className="space-y-0.5">
              <div className="flex items-center gap-1.5 text-foreground/80 font-medium">
                <ShieldCheck className="size-3.5 text-primary shrink-0" />
                <span>
                  {isJa
                    ? 'SFC発の被験者募集プラットフォーム（大学の公式サービスではありません）'
                    : 'A study recruitment platform from SFC (not an official university service)'}
                </span>
              </div>
              <p className="text-[10px] pl-5">
                {isJa ? '各実験の参加条件・倫理配慮事項をご確認の上ご参加ください' : 'Please check study requirements and guidelines before joining'}
              </p>
            </div>

            {!isStandaloneApp && (
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={handleDownloadAppClick}
                className="h-8 px-3 text-xs font-bold gap-1.5 border-primary/40 bg-primary/10 text-primary hover:bg-primary/20 shrink-0 self-start sm:self-auto"
              >
                <Smartphone className="size-3.5" />
                <span>{isJa ? 'アプリをダウンロード' : 'Download App'}</span>
                <Download className="size-3" />
              </Button>
            )}
          </div>

          {!isStandaloneApp && showIosInstallGuide && (
            <div className="mt-2.5 p-3 rounded-xl bg-primary/5 border border-primary/25 text-xs space-y-2 animate-in fade-in">
              <div className="flex items-center justify-between">
                <p className="font-bold text-primary flex items-center gap-1.5">
                  <Smartphone className="size-4" />
                  <span>スマホのホーム画面にアプリとして追加（無料・10秒）</span>
                </p>
                <button
                  type="button"
                  onClick={() => setShowIosInstallGuide(false)}
                  className="text-muted-foreground hover:text-foreground p-0.5"
                >
                  <X className="size-4" />
                </button>
              </div>

              {isIosDevice ? (
                <div className="space-y-1.5 text-[11px] text-foreground">
                  <p className="flex items-center gap-1.5">
                    <span className="flex size-4 items-center justify-center rounded-full bg-primary text-[10px] text-primary-foreground font-bold shrink-0">1</span>
                    <span>
                      Safariの画面下部にある共有ボタン <Share className="size-3.5 text-blue-500 inline mx-0.5" /> をタップ
                    </span>
                  </p>
                  <p className="flex items-center gap-1.5">
                    <span className="flex size-4 items-center justify-center rounded-full bg-primary text-[10px] text-primary-foreground font-bold shrink-0">2</span>
                    <span>
                      メニュー内の「<PlusSquare className="size-3.5 inline mx-0.5" /> <strong>ホーム画面に追加</strong>」をタップして完了！
                    </span>
                  </p>
                </div>
              ) : (
                <p className="text-[11px] text-foreground">
                  ブラウザの右上メニュー（⋮）から<strong>「アプリをインストール」</strong>または<strong>「ホーム画面に追加」</strong>を選択すると、アプリとして起動できます。
                </p>
              )}
            </div>
          )}
        </div>

        {/* 検索バー ＆ 絞り込み（モバイルでも表示） */}
        <SearchFilterPanel
          query={query}
          onQueryChange={setQuery}
          filters={filters}
          onFiltersChange={setFilters}
          profile={filterProfile}
          followingCount={followingIds ? followingIds.size : null}
        />

        {/* リストヘッダー & 並び替え & 🔃 リロードボタン */}
        <div className="flex items-center justify-between gap-2 pt-1">
          <div>
            <h1 className="text-lg sm:text-2xl font-semibold tracking-tight text-balance text-foreground">
              {modeTab === 'in-person'
                ? isJa ? '学内対面実験一覧' : 'In-Person Lab Studies'
                : modeTab === 'online'
                ? isJa ? 'オンライン実験・調査一覧' : 'Online Surveys & Studies'
                : isJa ? '現在募集中の実験・調査' : 'Active Studies'}
            </h1>
            <p className="mt-0.5 text-xs sm:text-sm text-muted-foreground">
              {visible.length} {t('studiesCount')}
              {activeFilterCount > 0 && ` · ${isJa ? `絞り込み${activeFilterCount}件` : `${activeFilterCount} filter${activeFilterCount > 1 ? 's' : ''}`}`}
              {query.trim() && ` · matching "${query.trim()}"`}
            </p>
          </div>

          <div className="flex shrink-0 items-center gap-1.5">
          <select
            value={sort}
            onChange={(e) => setSort(e.target.value as SortId)}
            aria-label={isJa ? '並び替え' : 'Sort'}
            className="h-8 rounded-lg border bg-background px-2 text-xs font-semibold text-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring/50"
          >
            {SORT_OPTIONS.map((o) => (
              <option key={o.id} value={o.id}>
                {isJa ? o.ja : o.en}
              </option>
            ))}
          </select>

          <Button
            variant="outline"
            size="sm"
            onClick={handleRefresh}
            disabled={isRefreshing}
            className="h-8 px-2.5 text-xs font-semibold gap-1.5 hover:bg-muted shrink-0"
            title={isJa ? '最新情報に更新' : 'Refresh'}
          >
            <RefreshCw
              className={`size-3.5 text-muted-foreground ${
                isRefreshing ? 'animate-spin text-primary' : ''
              }`}
            />
            <span className="hidden sm:inline">{isJa ? '更新' : 'Refresh'}</span>
          </Button>
          </div>
        </div>

        {/* 実験カードグリッド */}
        {visible.length > 0 ? (
          <div data-tour="experiment-list" className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
            {visible.map((exp) => {
              const expId = String(exp.id)
              const allowMultiple = Boolean((exp as any).allowMultipleSlots || (exp as any).allow_multiple_slots)
              const currentStatus: ParticipationStatus = allowMultiple
                ? (bookings[expId] ? 'applied' : 'none')
                : (userStatusMap[expId] || 'none')

              return (
                <ExperimentCard
                  key={exp.id}
                  experiment={exp}
                  status={currentStatus}
                  onOpen={openExperiment}
                />
              )
            })}
          </div>
        ) : !hasLoaded || publicExperiments.length === 0 ? (
          // 一覧がまだ無い理由（読み込み中・失敗・0件）を分けて伝える
          <div className="flex flex-col items-center rounded-xl border border-dashed bg-card px-6 py-16 text-center">
            <p className="font-medium text-foreground" role="status">
              {t(!hasLoaded ? 'listLoading' : loadError ? 'listLoadFailed' : 'listEmpty')}
            </p>
            {hasLoaded && loadError && (
              <Button variant="outline" className="mt-4 rounded-lg" onClick={() => fetchExperiments()}>
                {t('listReload')}
              </Button>
            )}
          </div>
        ) : (
          <div className="flex flex-col items-center rounded-xl border border-dashed bg-card px-6 py-16 text-center">
            <SearchX className="size-8 text-muted-foreground" aria-hidden="true" />
            <p className="mt-3 font-medium text-foreground">{t('noResultsTitle')}</p>
            <p className="mt-1 text-sm text-muted-foreground">{t('noResultsSubtitle')}</p>
            <Button
              variant="outline"
              className="mt-4 rounded-lg"
              onClick={() => {
                setQuery('')
                setFilters(DEFAULT_FILTERS)
                setModeTab('all')
              }}
            >
              {t('clearFilters')}
            </Button>
          </div>
        )}

        {/* Google のブランド確認は、ホームからポリシーへのリンクが必要 */}
        <footer className="flex justify-center gap-4 border-t pt-4 text-xs text-muted-foreground">
          <Link href="/terms" className="underline hover:text-foreground">
            {language === 'ja' ? '利用規約' : 'Terms'}
          </Link>
          <Link href="/privacy" className="underline hover:text-foreground">
            {language === 'ja' ? 'プライバシーポリシー' : 'Privacy Policy'}
          </Link>
        </footer>

        <div className="h-44 w-full shrink-0" aria-hidden="true" />
      </main>

      {/* 参加応募モーダル */}
      <ExperimentDialog
        experiment={selected}
        open={dialogOpen}
        onOpenChange={handleDialogOpenChange}
        bookedSlotId={selected ? bookings[selected.id] : undefined}
        onConfirm={handleConfirmBooking}
        onCapacityError={handleCapacityError}
      />

      {/* 新規募集作成モーダル */}
      <CreateExperimentDialog
        open={createDialogOpen}
        onOpenChange={setCreateDialogOpen}
        onSuccess={() => {
          fetchExperiments()
        }}
      />

      {/* 参加予定・予約一覧モーダル */}
      <MyBookingsDialog
        key={bookingsModalType}
        open={myBookingsOpen}
        onOpenChange={setMyBookingsOpen}
        initialType={bookingsModalType}
        onOpenExperimentDetails={(expId) => {
          const targetExp = experiments.find((e) => String(e.id) === String(expId))
          if (targetExp) {
            openExperiment(targetExp)
          }
        }}
        onBookingCanceled={(_canceledExpId, _canceledSlotTime) => {
          fetchUserBookings()
          fetchExperiments()
        }}
      />

      {/* 初回案内（未ログイン：ウェルカム／ログイン後：操作ツアー） */}
      <WelcomeDialog open={welcomeOpen} onDismiss={handleWelcomeDismiss} />
      <OnboardingTour open={tourOpen} onClose={handleTourClose} />

      {/* 応募確定トースト通知 */}
      {toastMessage && (
        <aside
          aria-live="polite"
          className="fixed bottom-6 right-6 z-50 flex items-center gap-3 rounded-xl border bg-card p-4 shadow-xl text-foreground animate-in fade-in slide-in-from-bottom-4 duration-300"
        >
          <div className="p-2 rounded-lg bg-emerald-500/10 text-emerald-500">
            <CheckCircle2 className="size-5" />
          </div>
          <div className="text-sm font-semibold pr-2">
            <p>{toastMessage}</p>
          </div>
        </aside>
      )}
    </div>
  )
}