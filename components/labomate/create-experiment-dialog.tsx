'use client'

import Link from 'next/link'
import { useState, useEffect, useMemo, useRef, useCallback } from 'react'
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
import {
  Building2,
  Globe2,
  Calendar as CalendarIcon,
  CalendarRange,
  Plus,
  Trash2,
  AlertCircle,
  Loader2,
  Sparkles,
  Users,
  ShieldCheck,
  Edit3,
  Clock,
  HeartHandshake,
  AlertTriangle,
  ChevronDown,
  ChevronUp,
  Hand,
  Eye,
  Scale,
  CalendarDays,
  Link2,
  CheckCircle2,
  Copy,
  Check,
  KeyRound,
} from 'lucide-react'
import { supabase } from '@/lib/supabase'
import {
  CATEGORIES,
  MAX_CATEGORIES,
  resolveCategories,
  resolveImagePaths,
  type ExperimentCategory,
} from '@/lib/experiments'
import { removeUnusedImages } from '@/lib/experiment-images'
import {
  bookingsOfSlot,
  fetchSlotBookings,
  findTimeChanges,
  isLockedSlot,
  parseSlots,
  syncBookingTimes,
  validateSlotEdit,
  type SlotBooking,
  type TimeChange,
} from '@/lib/slot-booking-sync'
import { notifyParticipants } from '@/lib/notify-participants'
import { ExperimentImagePicker } from '@/components/labomate/experiment-image-picker'
import {
  BLANK_DRAFT,
  clearDraft,
  isBlankDraft,
  loadDraft,
  saveDraft,
  type ExperimentDraft,
} from '@/lib/experiment-draft'
import {
  COMPLETION_CODE_MAX,
  COMPLETION_CODE_MIN,
  generateCompletionCode,
  normalizeCompletionCode,
} from '@/lib/completion-code'
import { useAuth } from '@/lib/auth-context'
import { BADGES, type BadgeId } from '@/lib/badges'
import { ChoiceButtons, SectionHeading, SettingRow } from '@/components/labomate/form-controls'
import { DEFAULT_REAL_NAME_REASON, MAX_REAL_NAME_REASON, requiresRealName } from '@/lib/real-name'
import { buildSlotTime, isSlotStarted, splitSlotTime } from '@/lib/slot-time'
import { AnalogTimePicker } from '@/components/labomate/analog-time-picker'
import { SegmentedDatePicker } from '@/components/labomate/segmented-date-picker'
import { BulkSlotBuilder } from '@/components/labomate/bulk-slot-builder'
import { hasOverlappingSlots, newSlotIds, sortSlotsByTime } from '@/lib/slot-bulk'

interface CreateExperimentDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  onSuccess?: () => void
  initialData?: any | null
}

const REWARD_OPTIONS = [
  '謝礼なし',
  'Amazonギフト券',
  '現金（手渡し）',
  'その他',
]

const EXPIRY_OPTIONS = [
  { value: '1', label: '1時間以内（超急募・即回答）' },
  { value: '3', label: '3時間以内（即日急募）' },
  { value: '6', label: '6時間以内（当日中）' },
  { value: '12', label: '12時間以内（半日以内）' },
  { value: '24', label: '24時間（1日以内・標準）' },
  { value: '48', label: '48時間（2日以内）' },
  { value: '72', label: '72時間（3日以内）' },
  { value: '168', label: '1週間以内' },
  { value: '0', label: '期限なし（無制限）' },
]

const COMMON_DURATIONS = ['5', '10', '15', '20', '30', '45', '60', '90']

/** 枠と枠の間の休憩の初期値（分） */
const DEFAULT_BREAK_MINS = 10

const badgeChipClass = (active: boolean) =>
  `px-3 py-1.5 rounded-lg text-xs font-bold border transition-all ${
    active
      ? 'bg-primary text-primary-foreground border-primary shadow-xs'
      : 'bg-muted/60 text-muted-foreground border-border hover:bg-muted'
  }`

const toDateString = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`

export function CreateExperimentDialog({
  open,
  onOpenChange,
  onSuccess,
  initialData = null,
}: CreateExperimentDialogProps) {
  const { user } = useAuth()
  const isEditing = Boolean(initialData?.id)
  const userId = user?.id

  // 下書き（新規作成のみ）。draftReady はフォームの初期化・復元が済んだあとだけ true
  const [draftReady, setDraftReady] = useState(false)
  const [draftRestored, setDraftRestored] = useState(false)
  const [closeConfirmOpen, setCloseConfirmOpen] = useState(false)
  const [draftLoading, setDraftLoading] = useState(false)
  const [savingDraft, setSavingDraft] = useState(false)
  // 下書きを読み込んだ／保存したあとだけ削除する（読み込みに失敗した空フォームで消さないため）
  const hasStoredDraft = useRef(false)
  // DB に保存済みの内容。変化が無いのに書き直すと、別の端末で公開した下書きが復活しうる
  const syncedDraftJson = useRef<string | null>(null)
  const restoredSynced = useRef(false)

  const [loading, setLoading] = useState(false)
  // field があるエラーは、その欄の下に出して画面をそこまで動かす
  const [error, setError] = useState<{ msg: string; field?: string } | null>(null)
  const errorMsg = error?.msg ?? null
  const setErrorMsg = useCallback(
    (msg: string | null, field?: string) => setError(msg ? { msg, field } : null),
    []
  )

  const [createdShareUrl, setCreatedShareUrl] = useState<string | null>(null)
  const [createdIsPrivate, setCreatedIsPrivate] = useState<boolean>(false)
  const [copiedLink, setCopiedLink] = useState(false)

  const [mode, setMode] = useState<'in-person' | 'online'>('in-person')
  const [isLongTerm, setIsLongTerm] = useState<boolean>(false)
  const [durationSpan, setDurationSpan] = useState('')
  const [participationFrequency, setParticipationFrequency] = useState('')
  const [participantGuide, setParticipantGuide] = useState('')
  // 編集時は保存済みの案内を読み込むまで保存させない（空で上書きしないため）
  const [guideLoadedFor, setGuideLoadedFor] = useState<string | null>(null)

  const [isPrivate, setIsPrivate] = useState<boolean>(false)
  const [title, setTitle] = useState('')
  const [labName, setLabName] = useState('')
  const [categories, setCategories] = useState<ExperimentCategory[]>([])
  const [location, setLocation] = useState('')
  const [imagePaths, setImagePaths] = useState<string[]>([])
  const [uploadingImages, setUploadingImages] = useState(false)
  // このフォームで扱った画像（読み込んだ＋追加した）。使われなくなった分をあとで削除する
  const knownImagePaths = useRef(new Set<string>())
  const [durationMins, setDurationMins] = useState('')
  const [rewardType, setRewardType] = useState('')
  const [customRewardType, setCustomRewardType] = useState('')
  const [rewardAmount, setRewardAmount] = useState('0')
  const [description, setDescription] = useState('')
  const [surveyUrl, setSurveyUrl] = useState('')
  const [completionCode, setCompletionCode] = useState('')
  // 編集中の募集に、すでに完了コードがあるか（あれば空にできない）
  const [hasSavedCode, setHasSavedCode] = useState(false)
  const [copiedCode, setCopiedCode] = useState(false)
  const [expiryHours, setExpiryHours] = useState('24')

  const [onlineClosingDate, setOnlineClosingDate] = useState<string>('')
  const [hasClosingDate, setHasClosingDate] = useState<boolean>(false)

  const [allowMultipleSlots, setAllowMultipleSlots] = useState<boolean>(false)
  const [requiredBadges, setRequiredBadges] = useState<BadgeId[]>([])
  const [realNameChoice, setRealNameChoice] = useState('')
  const [realNameReason, setRealNameReason] = useState('')

  const [isConditionsOpen, setIsConditionsOpen] = useState(false)

  const [filterPriorKnowledge, setFilterPriorKnowledge] = useState<boolean>(false)
  const [filterSameLab, setFilterSameLab] = useState<boolean>(false)

  const [requiredDominantHand, setRequiredDominantHand] = useState<'any' | 'right' | 'left'>('any')
  const [requiredVision, setRequiredVision] = useState<'any' | 'naked' | 'corrected'>('any')
  const [requiredGender, setRequiredGender] = useState<'any' | 'male' | 'female'>('any')

  const [customQualifications, setCustomQualifications] = useState<string[]>([])
  const [newCustomQualText, setNewCustomQualText] = useState('')

  const [confirmWarningOpen, setConfirmWarningOpen] = useState(false)
  // 保存の前に確認する「削除される日時枠」
  const [removedSlots, setRemovedSlots] = useState<{ times: string[]; changes: TimeChange[] } | null>(null)
  // 編集中の未保存の変更を調べるための、開いた直後の内容
  const [loadKey, setLoadKey] = useState(0)
  const [resetKey, setResetKey] = useState(0)
  const [editBaseline, setEditBaseline] = useState<string | null>(null)
  const [savedGuide, setSavedGuide] = useState('')
  const [savedCode, setSavedCode] = useState('')

  const [slots, setSlots] = useState<{ id: string; time: string; capacity: number }[]>([])

  const [newSlotDate, setNewSlotDate] = useState<string>('')
  const [newSlotStartTime, setNewSlotStartTime] = useState<string>('13:00')
  const [newSlotCapacity, setNewSlotCapacity] = useState<number>(3)
  const [allowDuplicateSlot, setAllowDuplicateSlot] = useState<boolean>(false)
  const [isBulkAdd, setIsBulkAdd] = useState(false)
  // 「1枠ずつ」と「まとめて作る」で共通。下書きや募集には保存しない
  const [breakMins, setBreakMins] = useState(DEFAULT_BREAK_MINS)

  // 編集中の募集の予約（枠の削除や時刻の変更を制限するため）
  const [slotBookings, setSlotBookings] = useState<SlotBooking[]>([])
  const [bookingsLoaded, setBookingsLoaded] = useState(false)
  const [timeChanges, setTimeChanges] = useState<TimeChange[] | null>(null)
  const originalSlots = useMemo(() => parseSlots(initialData?.slots), [initialData])
  // 枠の文字列には年がないので、募集の作成日時（新規は今）から推定する
  const slotAnchor: string = initialData?.created_at || new Date().toISOString()
  const hasSlotBookings = originalSlots.some((s) => bookingsOfSlot(slotBookings, s.id).length > 0)

  useEffect(() => {
    setSlotBookings([])
    setBookingsLoaded(false)
    setTimeChanges(null)
    if (!open || !initialData?.id) return
    let cancelled = false
    fetchSlotBookings(String(initialData.id))
      .then((data) => {
        if (cancelled) return
        setSlotBookings(data)
        setBookingsLoaded(true)
      })
      // 保存の直前にも読み直すので、ここでは画面の制限がかからないだけ
      .catch((e) => console.error('Load slot bookings error:', e))
    return () => {
      cancelled = true
    }
  }, [open, initialData])

  const [totalSpots, setTotalSpots] = useState<number>(0)
  const [isTotalManuallyEdited, setIsTotalManuallyEdited] = useState(false)
  // 大学未認証の人だけ入る「今日あと何件投稿できるか」
  const [postQuota, setPostQuota] = useState<{ used: number; limit: number } | null>(null)

  const refreshPostQuota = useCallback(async () => {
    const { data } = await supabase.rpc('my_posting_status')
    setPostQuota(
      data && data.verified === false ? { used: Number(data.used), limit: Number(data.limit) } : null
    )
  }, [])

  // 開くたびに数え直す（別の端末で投稿した分も反映する）
  useEffect(() => {
    if (open && userId) void refreshPostQuota()
  }, [open, userId, refreshPostQuota])

  const postsLeft = postQuota ? Math.max(0, postQuota.limit - postQuota.used) : null
  const isPostLimitReached = !initialData && postsLeft === 0

  const calculatedEndTime = useMemo(() => {
    if (!newSlotStartTime) return ''
    const [hoursStr, minsStr] = newSlotStartTime.split(':')
    const startH = parseInt(hoursStr, 10)
    const startM = parseInt(minsStr, 10)
    if (isNaN(startH) || isNaN(startM)) return ''

    const dur = parseInt(durationMins, 10) || 30
    const totalMinutes = startH * 60 + startM + dur

    const endH = Math.floor(totalMinutes / 60) % 24
    const endM = totalMinutes % 60
    return `${String(endH).padStart(2, '0')}:${String(endM).padStart(2, '0')}`
  }, [newSlotStartTime, durationMins])

  const generatedSlotTimeString = useMemo(() => {
    if (!newSlotDate || !newSlotStartTime) return ''
    return buildSlotTime(newSlotDate, newSlotStartTime, parseInt(durationMins, 10) || 30)
  }, [newSlotDate, newSlotStartTime, durationMins])

  const isDuplicateDetected = useMemo(() => {
    if (!generatedSlotTimeString) return false
    return slots.some(
      (s) => s.time.trim().toLowerCase() === generatedSlotTimeString.trim().toLowerCase()
    )
  }, [slots, generatedSlotTimeString])

  const activeConditionCount = useMemo(() => {
    let count = 0
    if (filterPriorKnowledge) count++
    if (filterSameLab) count++
    if (requiredDominantHand !== 'any') count++
    if (requiredVision !== 'any') count++
    if (requiredGender !== 'any') count++
    count += customQualifications.length
    return count
  }, [filterPriorKnowledge, filterSameLab, requiredDominantHand, requiredVision, requiredGender, customQualifications])

  const applyDraft = (draft: ExperimentDraft) => {
    setMode(draft.mode)
    setIsLongTerm(draft.isLongTerm)
    setDurationSpan(draft.durationSpan)
    setParticipationFrequency(draft.participationFrequency)
    setParticipantGuide(draft.participantGuide)
    setIsPrivate(draft.isPrivate)
    setTitle(draft.title)
    setLabName(draft.labName)
    setCategories(draft.categories)
    setLocation(draft.location)
    setDurationMins(draft.durationMins)
    setRewardType(draft.rewardType)
    setCustomRewardType(draft.customRewardType)
    setImagePaths(draft.imagePaths)
    draft.imagePaths.forEach((p) => knownImagePaths.current.add(p))
    setRewardAmount(draft.rewardAmount)
    setDescription(draft.description)
    setSurveyUrl(draft.surveyUrl)
    setCompletionCode(draft.completionCode)
    setExpiryHours(draft.expiryHours)
    setHasClosingDate(draft.hasClosingDate)
    if (draft.hasClosingDate) setOnlineClosingDate(draft.onlineClosingDate)
    setAllowMultipleSlots(draft.allowMultipleSlots)
    setRequiredBadges(draft.requiredBadges)
    setRealNameChoice(draft.realNameChoice)
    setRealNameReason(draft.realNameReason)
    setFilterPriorKnowledge(draft.filterPriorKnowledge)
    setFilterSameLab(draft.filterSameLab)
    setRequiredDominantHand(draft.requiredDominantHand)
    setRequiredVision(draft.requiredVision)
    setRequiredGender(draft.requiredGender)
    setCustomQualifications(draft.customQualifications)
    setSlots(draft.slots)
    setTotalSpots(draft.totalSpots)
    setIsTotalManuallyEdited(draft.isTotalManuallyEdited)
    setIsConditionsOpen(false)
  }

  useEffect(() => {
    setCloseConfirmOpen(false)
    if (!open) {
      setDraftReady(false)
      return
    }

    let cancelled = false
    setDraftRestored(false)
    setDraftReady(false)
    setDraftLoading(false)
    setSavingDraft(false)
    hasStoredDraft.current = false
    syncedDraftJson.current = null
    restoredSynced.current = false
    knownImagePaths.current = new Set()
    setUploadingImages(false)
    setCreatedShareUrl(null)
    setCopiedLink(false)
    setErrorMsg(null)
    setIsConditionsOpen(false)
    setRemovedSlots(null)
    setEditBaseline(null)
    setSavedGuide('')
    setSavedCode('')
    setLoadKey((k) => k + 1)

    const today = new Date()
    const year = today.getFullYear()
    const month = String(today.getMonth() + 1).padStart(2, '0')
    const day = String(today.getDate()).padStart(2, '0')
    const todayStr = `${year}-${month}-${day}`
    setOnlineClosingDate(todayStr)

    // 今の時刻を候補にすると公開した直後に終了するので、枠の候補は翌日の13:00
    const tomorrow = new Date(today.getFullYear(), today.getMonth(), today.getDate() + 1)
    setNewSlotDate(toDateString(tomorrow))
    setNewSlotStartTime('13:00')

    setNewSlotCapacity(3)
    setAllowDuplicateSlot(false)
    setIsBulkAdd(false)
    setBreakMins(DEFAULT_BREAK_MINS)

    if (initialData) {
      const isOnline =
        initialData.format === 'オンライン' ||
        Boolean(initialData.survey_url) ||
        initialData.location?.includes('オンライン')
      setMode(isOnline ? 'online' : 'in-person')
      setIsLongTerm(Boolean(initialData.is_long_term || initialData.isLongTerm))
      setDurationSpan(initialData.duration_span || initialData.durationSpan || '')
      setParticipationFrequency(
        initialData.participation_frequency || initialData.participationFrequency || ''
      )
      setParticipantGuide('')
      setGuideLoadedFor(null)
      if (initialData.id) {
        supabase
          .from('experiment_guides')
          .select('guide')
          .eq('experiment_id', String(initialData.id))
          .maybeSingle()
          .then(({ data, error }) => {
            if (error) {
              console.error('Load participant guide error:', error)
              return
            }
            setParticipantGuide(data?.guide || '')
            setSavedGuide(data?.guide || '')
            setGuideLoadedFor(String(initialData.id))
          })
      }

      setIsPrivate(Boolean(initialData.is_private || initialData.isPrivate))
      setTitle(initialData.title || '')
      setLabName(initialData.lab_name || initialData.labName || '')
      setCategories(resolveCategories(initialData.categories, initialData.category))
      const initialImages = resolveImagePaths(initialData.image_paths)
      setImagePaths(initialImages)
      initialImages.forEach((p) => knownImagePaths.current.add(p))
      setLocation(initialData.location || '')
      setDurationMins(String(initialData.duration_mins || ''))

      // 「謝礼なし（ボランティア）」も「謝礼なし」として扱う
      const savedReward: string = initialData.reward_type || ''
      const rType = savedReward.startsWith('謝礼なし') ? '謝礼なし' : savedReward
      if (!rType || REWARD_OPTIONS.includes(rType)) {
        setRewardType(rType)
        setCustomRewardType('')
      } else {
        setRewardType('その他')
        setCustomRewardType(rType)
      }

      setRewardAmount(String(initialData.reward_amount ?? '0'))
      setDescription(initialData.description || '')
      setSurveyUrl(initialData.survey_url || '')
      setCompletionCode('')
      setHasSavedCode(Boolean(initialData.has_completion_code))
      if (initialData.id) {
        supabase
          .from('experiment_completion_codes')
          .select('code')
          .eq('experiment_id', String(initialData.id))
          .maybeSingle()
          .then(({ data }) => {
            if (cancelled || !data?.code) return
            setHasSavedCode(true)
            setCompletionCode((current) => current || data.code)
            setSavedCode(data.code)
          })
      }
      setExpiryHours(
        initialData.expiry_hours !== null && initialData.expiry_hours !== undefined
          ? String(initialData.expiry_hours)
          : '24'
      )

      const cDate = initialData.closing_date || initialData.deadline || ''
      setOnlineClosingDate(cDate)
      setHasClosingDate(Boolean(cDate))

      setAllowMultipleSlots(Boolean(initialData.allow_multiple_slots))
      setRequiredBadges(initialData.requires_keio_badge ? ['keio'] : [])

      setRealNameChoice(requiresRealName(initialData) ? 'yes' : 'no')
      setRealNameReason(initialData.real_name_reason || '')

      setFilterPriorKnowledge(Boolean(initialData.filter_prior_knowledge ?? false))
      setFilterSameLab(Boolean(initialData.filter_same_lab ?? false))
      setRequiredDominantHand(initialData.required_dominant_hand || 'any')
      setRequiredVision(initialData.required_vision || 'any')
      // 性別の条件は列がなく requirements の文字にだけ残るので、そこから戻す
      setRequiredGender(
        initialData.required_gender ||
          (initialData.requirements?.includes('男性限定')
            ? 'male'
            : initialData.requirements?.includes('女性限定')
              ? 'female'
              : 'any')
      )
      setCustomQualifications(
        Array.isArray(initialData.custom_qualifications)
          ? initialData.custom_qualifications
          : []
      )

      let parsedSlots: any[] = []
      if (Array.isArray(initialData.slots)) {
        parsedSlots = initialData.slots
      } else if (typeof initialData.slots === 'string') {
        try {
          parsedSlots = JSON.parse(initialData.slots)
        } catch (e) {
          parsedSlots = []
        }
      }

      setSlots(
        parsedSlots.map((s, idx) => ({
          id: String(s.id || idx + 1),
          time: s.time || '',
          capacity: Number(s.capacity || 1),
        }))
      )

      const savedTotal = Number(initialData.spots_total || initialData.spotsTotal || 0)
      setTotalSpots(savedTotal)
      // 合計がスロットの合計と同じなら、枠を増減したときに合計も追従させる
      const slotSum = parsedSlots.reduce((sum, s) => sum + Number(s.capacity || 1), 0)
      setIsTotalManuallyEdited(savedTotal !== slotSum)
    } else {
      applyDraft(BLANK_DRAFT)
      setHasSavedCode(false)
      if (userId) {
        // 読み込みが終わるまでフォームを出さない（入力中の内容が上書きされないように）
        setDraftLoading(true)
        loadDraft(userId).then((saved) => {
          if (cancelled) return
          if (saved) {
            applyDraft(saved.draft)
            restoredSynced.current = saved.synced
            hasStoredDraft.current = true
            setDraftRestored(true)
          }
          setDraftLoading(false)
          setDraftReady(true)
        })
      }
    }

    return () => {
      cancelled = true
    }
  }, [open, initialData, userId, resetKey])

  useEffect(() => {
    if (mode === 'in-person' && !isTotalManuallyEdited) {
      const calculated = slots.reduce((sum, s) => sum + (Number(s.capacity) || 0), 0)
      setTotalSpots(calculated)
    }
  }, [slots, mode, isTotalManuallyEdited])

  const currentDraft: ExperimentDraft = {
    mode,
    isLongTerm,
    durationSpan,
    participationFrequency,
    participantGuide,
    isPrivate,
    title,
    labName,
    categories,
    imagePaths,
    location,
    durationMins,
    rewardType,
    customRewardType,
    rewardAmount,
    description,
    surveyUrl,
    completionCode,
    expiryHours,
    hasClosingDate,
    onlineClosingDate,
    allowMultipleSlots,
    requiredBadges,
    realNameChoice,
    realNameReason,
    filterPriorKnowledge,
    filterSameLab,
    requiredDominantHand,
    requiredVision,
    requiredGender,
    customQualifications,
    slots,
    totalSpots,
    isTotalManuallyEdited,
  }
  const draftJson = JSON.stringify(currentDraft)

  // 案内と完了コードはあとから読み込むので、別に比べる
  const editJson = JSON.stringify({ ...currentDraft, participantGuide: '', completionCode: '' })
  // 募集人数の自動計算などが落ち着いた内容を、開いた直後の状態として控える
  useEffect(() => {
    if (!open || !isEditing || loadKey === 0 || editBaseline !== null) return
    const timer = window.setTimeout(() => setEditBaseline(editJson), 0)
    return () => window.clearTimeout(timer)
  }, [open, isEditing, loadKey, editBaseline, editJson])
  const isDirty =
    isEditing &&
    editBaseline !== null &&
    (editJson !== editBaseline ||
      (guideLoadedFor === String(initialData?.id) && participantGuide !== savedGuide) ||
      (completionCode !== '' && completionCode !== savedCode))
  const deletedSlotCount = originalSlots.filter(
    (o) => mode === 'online' || !slots.some((s) => s.id === o.id)
  ).length

  // '' は未選択（公開・保存の前に必ず選んでもらう）
  const needsRealName = realNameChoice === 'yes'

  // 単発のオンライン回答だけが対象。以前からあるコードなしの募集は、編集時は任意のまま
  const usesCompletionCode = mode === 'online' && !isLongTerm
  const isCodeRequired = usesCompletionCode && (!isEditing || hasSavedCode)

  // 新規募集には自動でコードを入れる（下書きの読み込みが終わってから）
  useEffect(() => {
    if (open && draftReady && !isEditing && usesCompletionCode && !completionCode) {
      setCompletionCode(generateCompletionCode())
    }
  }, [open, draftReady, isEditing, usesCompletionCode, completionCode])

  const handleIssueCode = () => {
    if (
      hasSavedCode &&
      !window.confirm('コードを作り直すと、Googleフォームの確認メッセージも書き換える必要があります。作り直しますか？')
    ) {
      return
    }
    setCompletionCode(generateCompletionCode())
    setCopiedCode(false)
  }

  const handleCopyCode = async () => {
    try {
      await navigator.clipboard.writeText(`CoLaboの完了コード：${completionCode}`)
      setCopiedCode(true)
      setTimeout(() => setCopiedCode(false), 2500)
    } catch (e) {
      console.error('Copy failed:', e)
    }
  }

  // 入力が止まって少ししたら自動保存。再読み込み・タブを閉じる直前にも保存する
  useEffect(() => {
    if (!open || !draftReady || !userId) return
    // 復元した直後の内容は保存済みとみなす
    if (restoredSynced.current) {
      restoredSynced.current = false
      syncedDraftJson.current = draftJson
    }
    const persist = () => {
      if (syncedDraftJson.current === draftJson) return
      syncedDraftJson.current = null
      const draft: ExperimentDraft = JSON.parse(draftJson)
      if (!isBlankDraft(draft)) {
        hasStoredDraft.current = true
        saveDraft(userId, draft).then((result) => {
          if (result === 'synced') syncedDraftJson.current = draftJson
        })
      } else if (hasStoredDraft.current) {
        hasStoredDraft.current = false
        clearDraft(userId)
      }
    }
    const timer = window.setTimeout(persist, 800)
    window.addEventListener('pagehide', persist)
    return () => {
      window.clearTimeout(timer)
      window.removeEventListener('pagehide', persist)
    }
  }, [open, draftReady, userId, draftJson])

  // ×・Esc・枠外・キャンセル。新規で入力があるときは、保存するか確認する
  // keep に含まれず、どの募集にも使われていない画像を削除する
  const cleanupImages = (keep: string[] = []) => {
    if (!userId) return
    removeUnusedImages(
      userId,
      Array.from(knownImagePaths.current).filter((p) => !keep.includes(p))
    )
  }

  const requestClose = (nextOpen: boolean) => {
    if (nextOpen) return onOpenChange(true)
    // 保存中に閉じると、これから使う画像を「未使用」として消してしまう
    if (loading) return
    if (uploadingImages) {
      setErrorMsg('画像の追加が終わるまでお待ちください。')
      return
    }
    if (draftReady && !isBlankDraft(currentDraft)) {
      setCloseConfirmOpen(true)
      return
    }
    if (isDirty && !window.confirm('保存していない変更があります。破棄して閉じますか？')) return
    if (draftReady && userId && hasStoredDraft.current) clearDraft(userId)
    if (!createdShareUrl) cleanupImages()
    onOpenChange(false)
  }

  const closeWithDraft = async (keep: boolean) => {
    if (!userId) return
    setDraftReady(false) // 自動保存を止める
    if (!keep) {
      clearDraft(userId)
      cleanupImages()
    } else {
      setSavingDraft(true)
      const result = await saveDraft(userId, currentDraft)
      setSavingDraft(false)
      if (result === 'failed') {
        setDraftReady(true)
        setCloseConfirmOpen(false)
        setErrorMsg('下書きを保存できませんでした。通信環境を確認してください。')
        return
      }
      cleanupImages(imagePaths)
      if (result === 'local') {
        alert('サーバーに保存できなかったため、この端末にだけ下書きを保存しました。')
      }
    }
    setCloseConfirmOpen(false)
    onOpenChange(false)
  }

  const handleRevert = () => {
    if (!window.confirm('変更を元に戻しますか？')) return
    cleanupImages()
    setResetKey((k) => k + 1)
  }

  const handleDiscardDraft = () => {
    if (userId) clearDraft(userId)
    cleanupImages()
    applyDraft(BLANK_DRAFT)
    setDraftRestored(false)
    setErrorMsg(null)
  }

  const toggleCategory = (id: ExperimentCategory) => {
    setCategories((prev) => {
      if (prev.includes(id)) return prev.filter((c) => c !== id)
      return prev.length >= MAX_CATEGORIES ? prev : [...prev, id]
    })
  }

  const handleModeChange = (newMode: 'in-person' | 'online') => {
    setMode(newMode)
    setIsTotalManuallyEdited(false)
    if (newMode === 'online' && rewardType && rewardType !== '謝礼なし' && rewardType !== savedRewardOption) {
      setRewardType('')
      setCustomRewardType('')
      setRewardAmount('0')
    }
    if (newMode === 'online') {
      setTotalSpots(30)
    } else {
      const calculated = slots.reduce((sum, s) => sum + (Number(s.capacity) || 0), 0)
      setTotalSpots(calculated)
    }
  }

  const handleAddNewSlot = () => {
    if (!generatedSlotTimeString) {
      setErrorMsg('有効な日付と開始時刻を指定してください。', 'slots')
      return
    }

    if (isDuplicateDetected && !allowDuplicateSlot) {
      setErrorMsg('同じ日時の枠がすでにあります。追加する場合は確認チェックを入れてください。', 'slots')
      return
    }

    if (splitSlotTime(generatedSlotTimeString, slotAnchor)?.date !== newSlotDate) {
      setErrorMsg('先の日付すぎるため設定できません。年と月を確認してください。', 'slots')
      return
    }

    if (isSlotStarted(generatedSlotTimeString, slotAnchor)) {
      setErrorMsg('過ぎた日時の枠は追加できません。', 'slots')
      return
    }

    setErrorMsg(null)
    setSlots((prev) => [
      ...prev,
      {
        id: Date.now().toString(),
        time: generatedSlotTimeString,
        capacity: Number(newSlotCapacity) || 1,
      },
    ])
    setAllowDuplicateSlot(false)

    // 次の候補は「終了＋休憩」。0時をまたいだら日付も進む
    const next = new Date(`${newSlotDate}T${newSlotStartTime}:00`)
    next.setMinutes(next.getMinutes() + (parseInt(durationMins, 10) || 30) + breakMins)
    setNewSlotStartTime(next.toTimeString().slice(0, 5))
    setNewSlotDate(toDateString(next))
  }

  const handleBulkAdd = (times: string[]) => {
    const ids = newSlotIds(times.length, [
      ...slots.map((s) => s.id),
      ...originalSlots.map((s) => s.id),
      ...slotBookings.map((b) => String(b.slot_id)),
    ])
    const capacity = Number(newSlotCapacity) || 1
    setErrorMsg(null)
    setSlots((prev) =>
      sortSlotsByTime(
        [...prev, ...times.map((time, i) => ({ id: ids[i], time, capacity }))],
        slotAnchor
      )
    )
  }

  // 登録済みの枠の日付・開始時刻を直す（長さはそのまま、曜日と終了時刻は自動）
  const handleSlotDateTime = (id: string, patch: { date?: string; start?: string }) => {
    setSlots((prev) =>
      prev.map((s) => {
        const current = s.id === id ? splitSlotTime(s.time, slotAnchor) : null
        if (!current) return s
        const time = buildSlotTime(
          patch.date ?? current.date,
          patch.start ?? current.start,
          current.minutes
        )
        // 年は保存されないので、読み戻して別の年になる日付は反映しない
        const date = patch.date ?? current.date
        return splitSlotTime(time, slotAnchor)?.date === date ? { ...s, time } : s
      })
    )
  }

  // 所要時間を変えたら、予約がなくこれからの枠の終了時刻も合わせる
  const handleDurationChange = (value: string) => {
    setDurationMins(value)
    const minutes = parseInt(value, 10)
    if (!(minutes > 0)) return
    setSlots((prev) =>
      prev.map((s) => {
        if (!bookingsLoaded && originalSlots.some((o) => o.id === s.id)) return s
        if (bookingsOfSlot(slotBookings, s.id).length > 0) return s
        if (isSlotStarted(s.time, slotAnchor)) return s
        const current = splitSlotTime(s.time, slotAnchor)
        return current ? { ...s, time: buildSlotTime(current.date, current.start, minutes) } : s
      })
    )
  }

  const handleRemoveSlot = (id: string) => {
    setSlots((prev) => prev.filter((s) => s.id !== id))
  }

  const handleSlotChange = (id: string, field: 'time' | 'capacity', value: any) => {
    setSlots((prev) =>
      prev.map((s) => (s.id === id ? { ...s, [field]: value } : s))
    )
  }

  const handleResetToSlotsTotal = () => {
    const calculated = slots.reduce((sum, s) => sum + (Number(s.capacity) || 0), 0)
    setTotalSpots(calculated)
    setIsTotalManuallyEdited(false)
  }

  const handleAddCustomQualification = () => {
    const trimmed = newCustomQualText.trim()
    if (!trimmed) return
    if (customQualifications.includes(trimmed)) {
      setNewCustomQualText('')
      return
    }
    setCustomQualifications((prev) => [...prev, trimmed])
    setNewCustomQualText('')
  }

  const handleRemoveCustomQualification = (index: number) => {
    setCustomQualifications((prev) => prev.filter((_, i) => i !== index))
  }

  const isAmountDisabled = !rewardType || rewardType === 'その他' || rewardType === '謝礼なし'

  // オンラインは今は「謝礼なし」だけ（対面の謝礼は CoLabo を通さないので制限しない）。
  // すでに謝礼つきで公開した募集は、編集時にその種類を残せる
  const savedRewardType: string = initialData?.reward_type || ''
  const savedRewardOption = !savedRewardType || savedRewardType.startsWith('謝礼なし')
    ? ''
    : REWARD_OPTIONS.includes(savedRewardType) ? savedRewardType : 'その他'
  const isRewardSelectable = (option: string) =>
    mode === 'in-person' || option === '謝礼なし' || option === savedRewardOption

  // 日時枠の欄は画面より長いので、先頭に合わせる
  const scrollToField = (field: string) => {
    document
      .getElementById(`cx-${field}`)
      ?.scrollIntoView({ behavior: 'smooth', block: field === 'slots' ? 'start' : 'center' })
  }

  // エラーは、欄の中のメッセージそのものが見える位置まで動かす
  useEffect(() => {
    if (!error) return
    const box = document.getElementById(`cx-${error.field ?? 'form'}`)
    const target = box?.querySelector('[role="alert"]') ?? box
    target?.scrollIntoView({ behavior: 'smooth', block: 'center' })
  }, [error])

  const fieldError = (field: string) =>
    error?.field === field && (
      <p role="alert" className="flex items-center gap-1.5 text-[11px] font-bold text-destructive">
        <AlertCircle className="size-3.5 shrink-0" />
        <span>{error.msg}</span>
      </p>
    )

  // 公開ボタンの上に出す、まだ埋まっていない必須項目
  const paysReward = !(mode === 'online' && !isLongTerm)
  const missingFields = [
    { field: 'title', label: 'タイトル', missing: !title.trim() },
    { field: 'lab', label: '研究室名', missing: !labName.trim() },
    { field: 'category', label: 'カテゴリ', missing: categories.length === 0 },
    { field: 'durationSpan', label: '実験期間', missing: isLongTerm && !durationSpan.trim() },
    { field: 'location', label: '実施場所', missing: mode === 'in-person' && !location.trim() },
    { field: 'url', label: '回答URL', missing: mode === 'online' && !isLongTerm && !surveyUrl.trim() },
    { field: 'duration', label: '所要時間', missing: !(parseInt(durationMins, 10) > 0) },
    { field: 'realName', label: '本名の扱い', missing: !realNameChoice },
    { field: 'code', label: '完了コード', missing: isCodeRequired && !completionCode },
    { field: 'slots', label: '日時枠', missing: mode === 'in-person' && slots.length === 0 },
    {
      field: 'total',
      label: '募集人数',
      missing: totalSpots <= 0 && !(mode === 'in-person' && slots.length === 0),
    },
    {
      field: 'reward',
      label: '謝礼の内容',
      missing:
        paysReward &&
        (!rewardType ||
          (rewardType === 'その他' && !customRewardType.trim()) ||
          (mode === 'in-person' && !isAmountDisabled && !(parseInt(rewardAmount, 10) > 0))),
    },
  ].filter((item) => item.missing)

  const toggleBadge = (id: BadgeId) => {
    setRequiredBadges((prev) => (prev.includes(id) ? prev.filter((b) => b !== id) : [...prev, id]))
  }

  const extraConditionCount = activeConditionCount - (filterPriorKnowledge ? 1 : 0)
  const conditionSummary = [
    isPrivate ? '限定公開' : '全体公開',
    requiredBadges.length
      ? `${BADGES.filter((b) => requiredBadges.includes(b.id)).map((b) => b.label).join('・')}バッジが必要`
      : 'バッジ指定なし',
    ...(extraConditionCount > 0 ? [`追加条件 ${extraConditionCount}件`] : []),
  ].join(' ／ ')

  const handlePreSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setErrorMsg(null)

    if (uploadingImages) {
      setErrorMsg('画像の追加が終わるまでお待ちください。')
      return
    }

    if (!title.trim()) {
      setErrorMsg('実験タイトルを入力してください。', 'title')
      return
    }

    if (!labName.trim()) {
      setErrorMsg('研究室名・プロジェクト名を入力してください。', 'lab')
      return
    }

    if (categories.length === 0) {
      setErrorMsg('カテゴリを1つ以上選択してください。', 'category')
      return
    }

    if (isLongTerm && !durationSpan.trim()) {
      setErrorMsg('継続実験の実験期間（例：2週間 / 全3回）を入力してください。', 'durationSpan')
      return
    }

    if (mode === 'in-person' && !location.trim()) {
      setErrorMsg('実施場所（教室・ラボ）を入力してください。', 'location')
      return
    }

    const durationNum = parseInt(durationMins, 10)
    if (isNaN(durationNum) || durationNum <= 0) {
      setErrorMsg('所要時間を1分以上で選択または入力してください。', 'duration')
      return
    }

    // 単発オンラインアンケートのみ回答URLを必須にする（継続実験ではDiscord案内等を任意入力可能）
    if (mode === 'online' && !isLongTerm && !surveyUrl.trim()) {
      setErrorMsg('オンラインアンケートの回答URL（Google Forms等）を入力してください。', 'url')
      return
    }

    if (usesCompletionCode) {
      const code = normalizeCompletionCode(completionCode)
      if (!code && isCodeRequired) {
        setErrorMsg('完了コードを発行してください。', 'code')
        return
      }
      if (code && (code.length < COMPLETION_CODE_MIN || code.length > COMPLETION_CODE_MAX)) {
        setErrorMsg(`完了コードは${COMPLETION_CODE_MIN}〜${COMPLETION_CODE_MAX}文字で入力してください。`, 'code')
        return
      }
    }

    if (!(mode === 'online' && !isLongTerm) && !rewardType) {
      setErrorMsg('謝礼の種類を選択してください。', 'reward')
      return
    }

    if (!realNameChoice) {
      setErrorMsg('参加者の本名が必要かどうかを選んでください。', 'realName')
      return
    }

    if (mode === 'in-person') {
      if (rewardType === 'その他' && !customRewardType.trim()) {
        setErrorMsg('謝礼種別で「その他」を選択した場合は、謝礼の詳細を入力してください。', 'reward')
        return
      }

      if (!isAmountDisabled) {
        const amt = parseInt(rewardAmount, 10)
        if (isNaN(amt) || amt <= 0) {
          setErrorMsg('謝礼金額を1円以上で入力してください。', 'reward')
          return
        }
      }
    }

    if (mode === 'in-person' && slots.length === 0) {
      setErrorMsg('日時枠を1つ以上追加してください。', 'slots')
      return
    }

    if (mode === 'in-person') {
      const started = slots.find(
        (s) =>
          originalSlots.find((o) => o.id === s.id)?.time !== s.time &&
          isSlotStarted(s.time, slotAnchor)
      )
      if (started) {
        setErrorMsg(`過ぎた日時の枠があります。直すか削除してください：${started.time}`, 'slots')
        return
      }
    }

    if (totalSpots <= 0) {
      setErrorMsg('総募集人数（枠）を1名以上に設定してください。', 'total')
      return
    }

    if (isEditing && originalSlots.length > 0) {
      setLoading(true)
      let bookings: SlotBooking[]
      try {
        bookings = await fetchSlotBookings(String(initialData.id))
      } catch (err) {
        console.error('Load slot bookings error:', err)
        setErrorMsg('予約の状況を確認できませんでした。もう一度お試しください。')
        return
      } finally {
        setLoading(false)
      }
      setSlotBookings(bookings)

      const nextSlots = mode === 'in-person' ? slots : []
      const slotError = validateSlotEdit(nextSlots, originalSlots, bookings)
      if (slotError) {
        // 枠の欄は対面のときしか出ない
        setErrorMsg(slotError, mode === 'in-person' ? 'slots' : undefined)
        return
      }
      const changes = findTimeChanges(nextSlots, originalSlots, bookings)
      const removed = originalSlots.filter((o) => !nextSlots.some((s) => s.id === o.id))
      if (removed.length > 0) {
        setRemovedSlots({ times: removed.map((o) => o.time), changes })
        return
      }
      if (changes.length > 0) {
        setTimeChanges(changes)
        return
      }
    }

    confirmAndSubmit()
  }

  const confirmAndSubmit = () => {
    if (!isPrivate && !filterPriorKnowledge) {
      setConfirmWarningOpen(true)
      return
    }

    executeSubmit()
  }

  const executeSubmit = async () => {
    setLoading(true)

    try {
      const finalRewardType =
        mode === 'online' && !isLongTerm
          ? '謝礼なし（ボランティア）'
          : rewardType === 'その他'
          ? customRewardType.trim() || 'その他'
          : rewardType

      const finalRewardAmount =
        (mode === 'online' && !isLongTerm) || isAmountDisabled
          ? 0
          : parseInt(rewardAmount) || 0

      const formattedSlots =
        mode === 'in-person'
          ? slots.map((s) => {
              const prev: any = originalSlots.find((os) => os.id === String(s.id))
              return {
                id: String(s.id),
                time: s.time,
                capacity: Number(s.capacity),
                bookedCount: Number(prev?.bookedCount || 0),
              }
            })
          : []

      const generatedRequirements: string[] = []
      if (requiredBadges.includes('keio')) generatedRequirements.push('慶應認証バッジ限定')
      if (filterPriorKnowledge) generatedRequirements.push('事前知識なし限定')
      if (filterSameLab) generatedRequirements.push('同研究室所属者不可')
      if (requiredDominantHand === 'right') generatedRequirements.push('右利き限定')
      if (requiredDominantHand === 'left') generatedRequirements.push('左利き限定')
      if (requiredVision === 'naked') generatedRequirements.push('裸眼限定')
      if (requiredVision === 'corrected') generatedRequirements.push('矯正視力限定')
      if (requiredGender === 'male') generatedRequirements.push('男性限定')
      if (requiredGender === 'female') generatedRequirements.push('女性限定')
      customQualifications.forEach((q) => generatedRequirements.push(q))

      const finalClosingDate =
        mode === 'online' && hasClosingDate && onlineClosingDate ? onlineClosingDate : null
      const parsedExpiryHours = parseInt(expiryHours, 10)

      // 継続オンライン実験は自動失効させないため 0（無制限）を保存
      const finalExpiryHours =
        mode === 'online'
          ? isLongTerm
            ? 0
            : Number.isNaN(parsedExpiryHours)
            ? 24
            : parsedExpiryHours
          : null

      const experimentPayload: any = {
        title: title.trim(),
        lab_name: labName.trim(),
        category: categories[0], // 1つ目を代表カテゴリとして従来の列にも保存
        categories,
        format: mode === 'online' ? 'オンライン' : '学内対面',
        location:
          mode === 'online'
            ? isLongTerm
              ? 'オンライン（継続実験・Discord等）'
              : 'オンライン（Webアンケート）'
            : location.trim(),
        duration_mins: parseInt(durationMins) || 30,
        reward_amount: finalRewardAmount,
        reward_type: finalRewardType,
        description: description.trim(),
        survey_url: mode === 'online' && surveyUrl.trim() ? surveyUrl.trim() : null,
        expiry_hours: finalExpiryHours,
        closing_date: finalClosingDate,
        deadline: finalClosingDate,
        spots_total: totalSpots,
        allow_multiple_slots: allowMultipleSlots,
        requires_keio_badge: requiredBadges.includes('keio'),
        requires_real_name: needsRealName,
        real_name_reason: needsRealName ? realNameReason.trim() || DEFAULT_REAL_NAME_REASON : null,
        is_private: isPrivate,
        is_long_term: isLongTerm,
        duration_span: isLongTerm ? durationSpan.trim() || null : null,
        participation_frequency: isLongTerm ? participationFrequency.trim() || null : null,
        requirements: generatedRequirements,
        filter_prior_knowledge: filterPriorKnowledge,
        filter_same_lab: filterSameLab,
        required_dominant_hand: requiredDominantHand,
        required_vision: requiredVision,
        custom_qualifications: customQualifications,
        slots: formattedSlots,
      }
      // 画像を使わない募集では列を送らない（image_paths 列が無くても保存できるように）
      if (imagePaths.length > 0 || resolveImagePaths(initialData?.image_paths).length > 0) {
        experimentPayload.image_paths = imagePaths
      }

      let savedRecordId: string | null = isEditing ? String(initialData.id) : null

      const attemptSave = async (payload: any) => {
        if (isEditing) {
          const { error } = await supabase
            .from('experiments')
            .update(payload)
            .eq('id', initialData.id)
          return error
        } else {
          payload.spots_left = totalSpots
          payload.created_at = new Date().toISOString()
          if (user?.id) {
            payload.created_by = user.id
          }

          const { data: insertedData, error } = await supabase
            .from('experiments')
            .insert(payload)
            .select('id')
            .single()

          if (!error && insertedData?.id) {
            savedRecordId = String(insertedData.id)
          }
          return error
        }
      }

      if (isEditing && guideLoadedFor !== String(initialData.id)) {
        throw new Error(
          '参加者限定案内を読み込めていません。少し待つか、画面を開き直してから保存してください。'
        )
      }

      let error = await attemptSave(experimentPayload)

      // categories 列が無い環境では、その列だけ外して保存し直す（他の項目は落とさない）
      if (error && error.message?.includes('categories')) {
        delete experimentPayload.categories
        error = await attemptSave(experimentPayload)
      }

      if (error) {
        console.warn('Initial save failed, retrying with core columns:', error)
        const corePayload = { ...experimentPayload }
        delete corePayload.filter_prior_knowledge
        delete corePayload.filter_same_lab
        delete corePayload.required_dominant_hand
        delete corePayload.required_vision
        delete corePayload.custom_qualifications
        delete corePayload.closing_date
        delete corePayload.category // 列が無い環境でも保存できるように
        delete corePayload.categories
        delete corePayload.deadline

        error = await attemptSave(corePayload)
        if (error && error.message?.includes('created_by')) {
          delete corePayload.created_by
          error = await attemptSave(corePayload)
        }
      }

      if (error) throw error

      // 完了コードは参加者に読まれないよう、募集とは別の表に保存する
      const code = usesCompletionCode ? normalizeCompletionCode(completionCode) : ''
      if (savedRecordId && code) {
        const { error: codeError } = await supabase
          .from('experiment_completion_codes')
          .upsert({ experiment_id: savedRecordId, code, updated_at: new Date().toISOString() })
        if (codeError) {
          console.error('Save completion code error:', codeError)
          // 新規募集がコードなしのまま公開されないように取り消す
          if (!isEditing) {
            const { data: removed } = await supabase
              .from('experiments')
              .delete()
              .eq('id', savedRecordId)
              .select('id')
            if (!removed?.length) {
              throw new Error(
                '完了コードを保存できませんでした。募集はコードなしで公開されています。もう一度投稿せず、募集管理から編集してコードを設定してください。'
              )
            }
          }
          throw new Error('完了コードの保存に失敗しました。もう一度お試しください。')
        }
      } else if (savedRecordId && !usesCompletionCode && hasSavedCode) {
        await supabase.from('experiment_completion_codes').delete().eq('experiment_id', savedRecordId)
      }

      // 参加者限定案内は、募集とは別の表に保存する
      const guide = isLongTerm ? participantGuide.trim() : ''
      if (savedRecordId && (guide || isEditing)) {
        const { error: guideError } = guide
          ? await supabase
              .from('experiment_guides')
              .upsert({ experiment_id: savedRecordId, guide, updated_at: new Date().toISOString() })
          : await supabase.from('experiment_guides').delete().eq('experiment_id', savedRecordId)
        if (guideError) {
          console.error('Save participant guide error:', guideError)
          // 新規募集が案内なしのまま公開されないように取り消す
          if (!isEditing) {
            await supabase.from('experiments').delete().eq('id', savedRecordId)
          }
          throw new Error('参加者限定案内の保存に失敗しました。もう一度お試しください。')
        }
      }

      // 公開できたら下書きは不要
      if (!isEditing && userId) {
        clearDraft(userId)
        setDraftReady(false)
      }

      cleanupImages(imagePaths)

      if (isEditing && mode === 'in-person') {
        const updated: { id: string; from: string }[] = []
        let syncFailed = false
        try {
          await syncBookingTimes(String(initialData.id), slots, originalSlots, updated)
        } catch (syncError) {
          console.error('Sync booking times error:', syncError)
          syncFailed = true
        }
        const mailWarning = await notifyParticipants({
          experimentId: String(initialData.id),
          kind: 'time_changed',
          applicationIds: updated.map((u) => u.id),
          oldTimes: Object.fromEntries(updated.map((u) => [u.id, u.from])),
        })
        if (mailWarning) window.alert(mailWarning)
        if (syncFailed) {
          onSuccess?.()
          throw new Error(
            '募集は保存しましたが、予約の時刻を更新できませんでした。この画面を閉じずに、もう一度保存してください。'
          )
        }
      }

      if (onSuccess) {
        onSuccess()
      }

      if (!isEditing && savedRecordId && typeof window !== 'undefined') {
        const shareUrl = `${window.location.origin}/?exp=${savedRecordId}`
        setCreatedShareUrl(shareUrl)
        setCreatedIsPrivate(isPrivate)
      } else {
        onOpenChange(false)
      }
    } catch (err: any) {
      console.error('Save experiment error:', err)
      setErrorMsg(err.message || '募集の保存に失敗しました。')
      void refreshPostQuota()
    } finally {
      setLoading(false)
      setConfirmWarningOpen(false)
    }
  }

  const handleCopyCreatedUrl = async () => {
    if (!createdShareUrl) return
    try {
      await navigator.clipboard.writeText(createdShareUrl)
      setCopiedLink(true)
      setTimeout(() => setCopiedLink(false), 2500)
    } catch (e) {
      console.error(e)
    }
  }

  return (
    <>
      <Dialog open={open} onOpenChange={requestClose}>
        <DialogContent
          style={{ maxWidth: '840px', width: '92vw' }}
          className="max-h-[90dvh] overflow-y-auto p-5 sm:p-7"
        >
          {createdShareUrl ? (
            <div className="py-8 px-2 text-center space-y-5 animate-in fade-in zoom-in-95 duration-200">
              <div className="mx-auto flex size-14 items-center justify-center rounded-full bg-emerald-500/15 text-emerald-500">
                <CheckCircle2 className="size-8" />
              </div>
              <div className="space-y-1.5">
                <DialogTitle className="text-lg font-bold text-foreground">
                  {createdIsPrivate
                    ? '限定公開の募集を作成しました！'
                    : '実験募集を公開しました！'}
                </DialogTitle>
                <DialogDescription className="text-xs text-muted-foreground max-w-md mx-auto leading-relaxed">
                  {createdIsPrivate
                    ? 'この募集はトップ画面の一覧には表示されません。下記の専用リンクを共有した相手だけがアクセスして参加できます。'
                    : 'トップ画面の一覧に公開されました。下記の個別リンクをSNSやLINEグループに貼ると、直接この募集モーダルが開きます。'}
                </DialogDescription>
              </div>

              <div className="max-w-md mx-auto p-3.5 rounded-2xl border bg-muted/30 space-y-2.5 text-left">
                <span className="text-[11px] font-bold text-foreground flex items-center gap-1.5">
                  <Link2 className="size-3.5 text-primary" />
                  <span>{createdIsPrivate ? '限定公開・招待用リンク' : 'この募集の個別共有リンク'}</span>
                </span>
                <div className="flex items-center gap-2">
                  <Input
                    readOnly
                    value={createdShareUrl}
                    className="text-xs font-mono bg-background h-9"
                  />
                  <Button
                    type="button"
                    size="sm"
                    onClick={handleCopyCreatedUrl}
                    className="h-9 px-3.5 text-xs font-bold gap-1.5 shrink-0 bg-primary text-primary-foreground"
                  >
                    {copiedLink ? <Check className="size-3.5" /> : <Copy className="size-3.5" />}
                    <span>{copiedLink ? 'コピー完了' : 'リンクコピー'}</span>
                  </Button>
                </div>
              </div>

              <div className="pt-2">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => requestClose(false)}
                  className="h-9 px-6 text-xs font-bold"
                >
                  閉じる
                </Button>
              </div>
            </div>
          ) : (
            <>
              <DialogHeader className="space-y-1.5 pb-2">
                <div className="flex items-center gap-2.5">
                  <span className="flex size-9 items-center justify-center rounded-xl bg-primary/10 text-primary">
                    {isEditing ? <Edit3 className="size-4" /> : <Sparkles className="size-4" />}
                  </span>
                  <DialogTitle className="text-lg font-bold text-foreground">
                    {isEditing ? '実験募集を編集' : '新規の被験者募集を作成'}
                  </DialogTitle>
                </div>
                <DialogDescription className="text-xs text-muted-foreground">
                  {isEditing
                    ? '募集内容や公開範囲、参加枠を更新します。'
                    : '上から順に入力してください。* は必須です。'}
                </DialogDescription>
              </DialogHeader>

              {!isEditing && postQuota && (
                <div
                  aria-live="polite"
                  className="rounded-lg border border-amber-500/30 bg-amber-500/10 p-3 text-xs text-foreground space-y-1"
                >
                  <p className="font-bold">
                    今日の投稿：{postQuota.used}件 ／ あと{postsLeft}件投稿できます
                  </p>
                  <p className="text-muted-foreground">
                    大学メール認証がまだのため、募集に認証バッジが付きません。投稿は1日{postQuota.limit}件までです（0時にリセット）。
                    <Link href="/profile" className="ml-1 text-primary underline">
                      マイページで認証する
                    </Link>
                  </p>
                </div>
              )}

              {draftRestored && (
                <div className="flex items-center justify-between gap-2 rounded-lg border border-primary/30 bg-primary/5 p-3 text-xs">
                  <span className="text-foreground">
                    前回の下書きを復元しました。日程や締切日が過ぎていないか確認してください。
                  </span>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={handleDiscardDraft}
                    disabled={uploadingImages}
                    className="h-7 shrink-0 text-[11px]"
                  >
                    最初から作る
                  </Button>
                </div>
              )}

              {draftLoading && (
                <div className="flex items-center justify-center gap-2 py-10 text-xs text-muted-foreground">
                  <Loader2 className="size-4 animate-spin" />
                  <span>下書きを確認しています…</span>
                </div>
              )}


                <form
                  onSubmit={handlePreSubmit}
                  className={draftLoading ? 'hidden' : 'space-y-5 pt-1'}
                >

                  <h3 className="flex items-center gap-2 text-sm font-bold text-foreground">
                    <span className="flex size-5 items-center justify-center rounded-full bg-primary text-[11px] text-primary-foreground">1</span>
                    形式
                  </h3>
                  {/* ① 実施形式選択（対面 / オンライン） */}
                  <div className="space-y-1.5">
                    <Label className="text-[11px] text-muted-foreground font-bold">
                      実施形式
                    </Label>
                    <div className="grid grid-cols-2 gap-3">
                      <button
                        type="button"
                        onClick={() => handleModeChange('in-person')}
                        className={`p-3.5 rounded-xl border text-xs font-bold flex items-center justify-center gap-2.5 transition-all ${mode === 'in-person'
                          ? 'border-primary bg-primary/10 text-primary shadow-xs ring-1 ring-primary/30'
                          : 'bg-card text-muted-foreground hover:bg-muted/40'
                          }`}
                      >
                        <Building2 className="size-4" />
                        <span>対面</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => handleModeChange('online')}
                        disabled={hasSlotBookings}
                        className={`p-3.5 rounded-xl border text-xs font-bold flex items-center justify-center gap-2.5 transition-all disabled:opacity-50 disabled:cursor-not-allowed ${mode === 'online'
                          ? 'border-primary bg-primary/10 text-primary shadow-xs ring-1 ring-primary/30'
                          : 'bg-card text-muted-foreground hover:bg-muted/40'
                          }`}
                      >
                        <Globe2 className="size-4" />
                        <span>オンライン</span>
                      </button>
                    </div>
                    {hasSlotBookings && (
                      <p className="text-[11px] text-muted-foreground">
                        予約がある枠があるため、オンラインには切り替えられません。
                      </p>
                    )}
                  </div>

                  {/* ② 期間タイプ選択（単発実験 / 継続実験） */}
                  <div className="space-y-1.5">
                    <Label className="text-[11px] text-muted-foreground font-bold">
                      期間
                    </Label>
                    <div className="grid grid-cols-2 gap-3">
                      <button
                        type="button"
                        onClick={() => setIsLongTerm(false)}
                        className={`p-3 rounded-xl border text-xs font-bold flex flex-col items-center justify-center gap-0.5 transition-all ${!isLongTerm
                          ? 'border-primary bg-primary/10 text-primary shadow-xs ring-1 ring-primary/30'
                          : 'bg-card text-muted-foreground hover:bg-muted/40'
                          }`}
                      >
                        <span className="flex items-center gap-1.5">
                          <Clock className="size-3.5" />
                          <span>単発実験</span>
                        </span>
                        <span className="text-[10px] font-normal opacity-80">
                          1回完結・スキマ時間向け
                        </span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setIsLongTerm(true)}
                        className={`p-3 rounded-xl border text-xs font-bold flex flex-col items-center justify-center gap-0.5 transition-all ${isLongTerm
                          ? 'border-indigo-500 bg-indigo-500/10 text-indigo-600 dark:text-indigo-400 shadow-xs ring-1 ring-indigo-500/30'
                          : 'bg-card text-muted-foreground hover:bg-muted/40'
                          }`}
                      >
                        <span className="flex items-center gap-1.5">
                          <CalendarRange className="size-3.5" />
                          <span>継続実験</span>
                        </span>
                        <span className="text-[10px] font-normal opacity-80">
                          複数回・数日〜数週間の参加
                        </span>
                      </button>
                    </div>
                  </div>

                  <SectionHeading number={2} title="内容" />

                  <div className="text-xs">
                    <div id="cx-title" className="space-y-1.5">
                      {/* 実験タイトル */}
                      <div className="space-y-1.5 text-xs">
                        <Label className="font-bold text-foreground">実験タイトル *</Label>
                        <Input
                          required
                          placeholder={
                            isLongTerm
                              ? '例: 【2週間継続】AI統治空間におけるマルチプレイヤー行動実験（Minecraft）'
                              : '例: 意思決定における視覚刺激の影響に関する認知実験'
                          }
                          value={title}
                          onChange={(e) => setTitle(e.target.value)}
                          className="text-xs h-10"
                        />
                      </div>
                      {fieldError('title')}
                    </div>
                  </div>

                  <div className="text-xs">
                    <div id="cx-lab" className="space-y-1.5">
                      <div className="space-y-1.5">
                        <Label className="font-bold text-foreground flex items-center gap-1">
                          <span>研究室名・プロジェクト名</span>
                          <span className="text-rose-500">*</span>
                        </Label>
                        <Input
                          required
                          placeholder="例: ○○研究室"
                          value={labName}
                          onChange={(e) => setLabName(e.target.value)}
                          className="text-xs h-10"
                        />
                      </div>
                      {fieldError('lab')}
                    </div>
                  </div>

                  <div className="text-xs">
                    <div id="cx-category" className="space-y-1.5">
                      {/* カテゴリ（探す側の表示・今後の絞り込みに使う） */}
                      <div className="space-y-1.5 text-xs">
                        <Label className="font-bold text-foreground">
                          カテゴリ <span className="text-rose-500">*</span>
                          <span className="font-normal text-muted-foreground">（1〜{MAX_CATEGORIES}つ選択）</span>
                        </Label>
                        <div role="group" aria-label="カテゴリ" className="flex flex-wrap gap-1.5">
                          {CATEGORIES.map((c) => {
                            const active = categories.includes(c.id)
                            const disabled = !active && categories.length >= MAX_CATEGORIES
                            return (
                              <button
                                key={c.id}
                                type="button"
                                aria-pressed={active}
                                disabled={disabled}
                                onClick={() => toggleCategory(c.id)}
                                className={`rounded-full border px-3 py-1.5 text-xs font-medium transition-colors disabled:pointer-events-none disabled:opacity-40 ${active
                                  ? 'border-primary bg-primary text-primary-foreground'
                                  : 'border-border bg-card text-muted-foreground hover:border-primary/40 hover:text-foreground'
                                  }`}
                              >
                                {c.ja}
                              </button>
                            )
                          })}
                        </div>
                      </div>
                      {fieldError('category')}
                    </div>
                  </div>

                  {/* 実験概要・詳細説明 */}
                  <div className="space-y-1.5 text-xs">
                    <Label className="font-bold text-foreground">実験概要・詳細（任意）</Label>
                    <textarea
                      rows={3}
                      placeholder="実験の内容、使用環境（PC / Minecraft Java版など）、参加の流れなどを記載してください。"
                      value={description}
                      onChange={(e) => setDescription(e.target.value)}
                      className="w-full rounded-md border border-input bg-background p-2.5 text-xs shadow-xs focus-visible:outline-hidden focus-visible:ring-1 focus-visible:ring-ring resize-none"
                    />
                  </div>

                  <ExperimentImagePicker
                    userId={userId}
                    paths={imagePaths}
                    onChange={setImagePaths}
                    onUploaded={(path) => knownImagePaths.current.add(path)}
                    uploading={uploadingImages}
                    onUploadingChange={setUploadingImages}
                  />

                  {isLongTerm && (
                    <div id="cx-durationSpan">
                      {isLongTerm && (
                        <div className="p-4 rounded-xl border border-indigo-500/30 bg-indigo-500/5 space-y-4 text-xs animate-in fade-in duration-200">
                          <div className="flex items-center gap-2 text-indigo-600 dark:text-indigo-400 font-bold">
                            <CalendarRange className="size-4 shrink-0" />
                            <span>継続実験の期間・参加者限定の案内</span>
                          </div>

                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                            <div className="space-y-1.5">
                              <Label className="font-bold text-foreground flex items-center gap-1">
                                <span>実験期間（目安）</span>
                                <span className="text-rose-500">*</span>
                              </Label>
                              <Input
                                required={isLongTerm}
                                placeholder="例: 2週間 / 1ヶ月 / 全3回"
                                value={durationSpan}
                                onChange={(e) => setDurationSpan(e.target.value)}
                                className="text-xs h-10 bg-background"
                              />
                            </div>

                            <div className="space-y-1.5">
                              <Label className="font-bold text-foreground">
                                参加頻度・稼働目安（任意）
                              </Label>
                              <Input
                                placeholder="例: 週2〜3回・各30分程度 / 毎日5分の記録"
                                value={participationFrequency}
                                onChange={(e) => setParticipationFrequency(e.target.value)}
                                className="text-xs h-10 bg-background"
                              />
                            </div>
                          </div>

                          <div className="space-y-1.5">
                            <Label className="font-bold text-foreground flex items-center gap-1.5">
                              <KeyRound className="size-3.5 text-indigo-500" />
                              <span>参加者限定アクセス案内（Discord招待URL・サーバー情報など）</span>
                            </Label>
                            <textarea
                              rows={3}
                              placeholder="例: 応募確定後にこちらのDiscordサーバーへ参加してください: https://discord.gg/xxxx&#10;サーバーIPや初回オリエンテーション案内なども記載できます。"
                              value={participantGuide}
                              onChange={(e) => setParticipantGuide(e.target.value)}
                              className="w-full rounded-md border border-input bg-background p-2.5 text-xs shadow-xs focus-visible:outline-hidden focus-visible:ring-1 focus-visible:ring-ring resize-none"
                            />
                            <p className="text-[10px] text-muted-foreground">
                              ※ 荒らし・無断参加防止のため、この欄の内容は<strong>応募を確定した被験者にのみ</strong>自動で開示されます。
                            </p>
                          </div>
                        </div>
                      )}
                      {fieldError('durationSpan')}
                    </div>
                  )}

                  <SectionHeading number={3} title={mode === 'in-person' ? '日時・場所・人数' : '回答方法・人数'} />

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
                    {mode === 'in-person' ? (
                      <div id="cx-location" className="space-y-1.5">
                        <div className="space-y-1.5">
                          <Label className="font-bold text-foreground flex items-center gap-1">
                            <span>実施場所（教室・ラボ）</span>
                            <span className="text-rose-500">*</span>
                          </Label>
                          <Input
                            required
                            placeholder="例: ○○棟 2F / 図書館 1F"
                            value={location}
                            onChange={(e) => setLocation(e.target.value)}
                            className="text-xs h-10"
                          />
                        </div>
                        {fieldError('location')}
                      </div>
                    ) : (
                      <div id="cx-url" className="space-y-1.5">
                        <div className="space-y-1.5">
                          <Label className="font-bold text-foreground flex items-center gap-1">
                            <span>
                              {isLongTerm
                                ? '事前アンケートURL（任意・Google Forms等）'
                                : '回答URL（Google Forms等）'}
                            </span>
                            {!isLongTerm && <span className="text-rose-500">*</span>}
                          </Label>
                          <Input
                            required={!isLongTerm}
                            placeholder="https://forms.gle/..."
                            value={surveyUrl}
                            onChange={(e) => setSurveyUrl(e.target.value)}
                            className="text-xs font-mono h-10"
                          />
                        </div>
                        {fieldError('url')}
                      </div>
                    )}
                    <div id="cx-duration" className="space-y-1.5">
                      <Label className="font-bold text-foreground flex items-center gap-1">
                        <span>{isLongTerm ? '1回あたりの所要時間（分）' : '所要時間（分）'}</span>
                        <span className="text-rose-500">*</span>
                      </Label>
                      <Input
                        type="number"
                        required
                        min="1"
                        placeholder="下から選ぶか入力"
                        value={durationMins}
                        onChange={(e) => handleDurationChange(e.target.value)}
                        className="text-xs h-10 font-bold"
                      />
                      <div className="flex items-center gap-1 flex-wrap pt-0.5">
                        {COMMON_DURATIONS.map((dur) => (
                          <button
                            key={dur}
                            type="button"
                            onClick={() => handleDurationChange(dur)}
                            className={`px-2 py-0.5 rounded text-[10px] font-semibold border transition-all ${durationMins === dur
                              ? 'bg-primary text-primary-foreground border-primary shadow-xs'
                              : 'bg-muted/40 hover:bg-muted text-muted-foreground border-border'
                              }`}
                          >
                            {dur}分
                          </button>
                        ))}
                      </div>
                      {fieldError('duration')}
                    </div>
                  </div>

                  {usesCompletionCode && (
                    <div id="cx-code">
                      <div className="space-y-1.5 text-xs">
                        <Label className="font-bold text-foreground flex items-center gap-1">
                          <span>完了コード（合言葉）</span>
                          {isCodeRequired ? (
                            <span className="text-rose-500">*</span>
                          ) : (
                            <span className="font-normal text-muted-foreground">（任意）</span>
                          )}
                        </Label>
                        <div className="flex flex-wrap items-center gap-2">
                          {completionCode ? (
                            <>
                              <span className="rounded-lg border bg-muted/30 px-3 py-2 text-base font-mono font-bold tracking-widest text-foreground">
                                {completionCode}
                              </span>
                              <Button type="button" size="sm" variant="outline" onClick={handleCopyCode} className="h-8 text-xs">
                                {copiedCode ? 'コピーしました' : 'コピー'}
                              </Button>
                              <Button type="button" size="sm" variant="ghost" onClick={handleIssueCode} className="h-8 text-xs">
                                作り直す
                              </Button>
                            </>
                          ) : (
                            <Button type="button" size="sm" variant="outline" onClick={handleIssueCode} className="h-8 text-xs">
                              コードを発行する
                            </Button>
                          )}
                        </div>
                        <p className="text-[11px] text-muted-foreground leading-relaxed">
                          参加者は、このコードを入力しないと「回答完了」にできません。「コピー」を押して、Googleフォームの「設定」→「プレゼンテーション」→「確認メッセージ」に貼り付けてください。
                        </p>
                        {isEditing && !hasSavedCode && (
                          <p className="text-[11px] text-amber-600 dark:text-amber-400 leading-relaxed">
                            コードを追加すると、回答枠を確保済みの参加者にも入力が必要になります。
                          </p>
                        )}
                      </div>
                      {fieldError('code')}
                    </div>
                  )}

                  {mode === 'online' && (
                    <div className="space-y-4">
                      {!isLongTerm ? (
                        <div className="text-xs">
                          <div className="space-y-1.5">
                            <Label className="font-bold text-foreground flex items-center gap-1">
                              <Clock className="size-3.5 text-primary" />
                              <span>回答の有効期限（自動失効時間）</span>
                            </Label>
                            <select
                              value={expiryHours}
                              onChange={(e) => setExpiryHours(e.target.value)}
                              className="w-full h-10 rounded-md border border-input bg-background px-3 py-1 text-xs shadow-xs focus-visible:outline-hidden focus-visible:ring-1 focus-visible:ring-ring"
                            >
                              {EXPIRY_OPTIONS.map((opt) => (
                                <option key={opt.value} value={opt.value}>
                                  {opt.label}
                                </option>
                              ))}
                            </select>
                            <p className="text-[10px] text-muted-foreground">
                              ※ 枠確保後この時間を過ぎても未回答の場合、自動で枠が全体に返却されます。
                            </p>
                          </div>
                        </div>
                      ) : (
                        <div className="p-3.5 rounded-xl border bg-muted/20 text-xs space-y-1">
                          <p className="font-bold text-foreground">有効期限：実験期間中ずっと有効</p>
                          <p className="text-[11px] text-muted-foreground leading-relaxed">
                            継続実験は自動で失効せず、期間中は参加中のままになります。
                          </p>
                        </div>
                      )}
                      <div className="p-3.5 rounded-xl border bg-card space-y-2.5 text-xs">
                        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                          <div className="space-y-0.5">
                            <p className="font-bold text-foreground flex items-center gap-1.5">
                              <CalendarDays className="size-4 text-primary" />
                              <span>受付の締切日</span>
                            </p>
                            <p className="text-[11px] text-muted-foreground">
                              指定した日付を過ぎると自動的に募集が締め切られ、新規の参加受付が終了します。
                            </p>
                          </div>
                          <ChoiceButtons
                            label="受付終了日"
                            options={[
                              { value: 'no', label: '期限なし' },
                              { value: 'yes', label: '日付を指定' },
                            ]}
                            value={hasClosingDate ? 'yes' : 'no'}
                            onChange={(v) => setHasClosingDate(v === 'yes')}
                          />
                        </div>

                        {hasClosingDate && (
                          <div className="pt-2 border-t border-border/60 max-w-sm animate-in fade-in">
                            <Label className="text-[11px] text-muted-foreground font-medium block mb-1">
                              受付を締め切る日付を選択
                            </Label>
                            <SegmentedDatePicker
                              value={onlineClosingDate}
                              onChange={(val) => setOnlineClosingDate(val)}
                            />
                          </div>
                        )}
                      </div>
                    </div>
                  )}

                  {mode === 'in-person' && (
                    <div id="cx-slots" className="space-y-4">
                      <div className="flex items-center justify-between">
                        <Label className="text-xs font-bold text-foreground flex items-center gap-1.5">
                          <CalendarIcon className="size-4 text-primary" />
                          <span>{isLongTerm ? '初回の日時枠' : '日時枠'} *</span>
                        </Label>
                        <span className="text-xs text-muted-foreground font-medium">計 {slots.length} 枠</span>
                      </div>
                      {fieldError('slots')}

                      {!(parseInt(durationMins, 10) > 0) && (
                        <p className="rounded-xl border border-dashed p-4 text-center text-xs text-muted-foreground">
                          先に上の「所要時間」を選ぶと、日時枠を追加できます。
                        </p>
                      )}
                      <div className={parseInt(durationMins, 10) > 0 ? '' : 'hidden'}>

                        <div className="p-4 rounded-xl border border-primary/25 bg-primary/5 space-y-4 text-xs">
                          <p className="font-bold text-foreground flex items-center gap-1.5 text-xs">
                            <Plus className="size-4 text-primary" />
                            <span>新しい日時枠を追加</span>
                          </p>

                          <div className="grid grid-cols-2 gap-1 p-1 rounded-lg bg-muted/60">
                            {[false, true].map((bulk) => (
                              <button
                                key={String(bulk)}
                                type="button"
                                aria-pressed={isBulkAdd === bulk}
                                onClick={() => setIsBulkAdd(bulk)}
                                className={`py-1.5 rounded-md text-[11px] font-bold transition-all ${isBulkAdd === bulk
                                  ? 'bg-background text-foreground shadow-xs'
                                  : 'text-muted-foreground'
                                  }`}
                              >
                                {bulk ? 'まとめて作る' : '1枠ずつ'}
                              </button>
                            ))}
                          </div>

                          {/* 切り替えても選んだ内容が消えないように、両方を残して隠す */}
                          <div className={isBulkAdd ? '' : 'hidden'}>
                            <BulkSlotBuilder
                              duration={parseInt(durationMins, 10) || 30}
                              breakMins={breakMins}
                              onBreakChange={setBreakMins}
                              capacity={newSlotCapacity}
                              onCapacityChange={setNewSlotCapacity}
                              anchor={slotAnchor}
                              existingTimes={slots.map((s) => s.time)}
                              isTotalFixed={isTotalManuallyEdited}
                              onAdd={handleBulkAdd}
                            />
                          </div>

                          <div className={isBulkAdd ? 'hidden' : 'space-y-4'}>
                            <div className="grid grid-cols-2 md:grid-cols-12 gap-3.5 items-end">
                              <div className="space-y-1.5 col-span-2 md:col-span-7">
                                <Label className="text-[11px] text-muted-foreground font-medium">
                                  日付選択 (年/月/日)
                                </Label>
                                <SegmentedDatePicker
                                  value={newSlotDate}
                                  onChange={(val) => setNewSlotDate(val)}
                                />
                              </div>

                              <div className="space-y-1.5 col-span-2 md:col-span-5">
                                <Label className="text-[11px] text-muted-foreground font-medium">
                                  開始時刻 (所要時間: {durationMins}分)
                                </Label>
                                <AnalogTimePicker
                                  value={newSlotStartTime}
                                  onChange={(val) => setNewSlotStartTime(val)}
                                />
                              </div>

                              <div className="space-y-1.5 md:col-span-6">
                                <Label className="text-[11px] text-muted-foreground font-medium">定員（名）</Label>
                                <Input
                                  type="number"
                                  min="1"
                                  value={newSlotCapacity}
                                  onChange={(e) => setNewSlotCapacity(parseInt(e.target.value) || 1)}
                                  className="text-xs bg-background font-bold h-10 text-center"
                                />
                              </div>

                              <div className="space-y-1.5 md:col-span-6">
                                <Label className="text-[11px] text-muted-foreground font-medium">休憩（分）</Label>
                                <Input
                                  type="number"
                                  min="0"
                                  value={breakMins}
                                  onChange={(e) => setBreakMins(Math.max(0, parseInt(e.target.value) || 0))}
                                  className="text-xs bg-background font-bold h-10 text-center"
                                />
                              </div>
                            </div>

                            {generatedSlotTimeString && (
                              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-2 border-t border-primary/15">
                                <div className="space-y-0.5">
                                  <span className="text-[10px] text-muted-foreground block font-medium">
                                    追加される枠のプレビュー:
                                  </span>
                                  <span className="font-mono font-bold text-primary text-xs tracking-wide">
                                    {generatedSlotTimeString}（定員: {newSlotCapacity}名）
                                  </span>
                                </div>

                                <Button
                                  type="button"
                                  size="sm"
                                  onClick={handleAddNewSlot}
                                  disabled={isDuplicateDetected && !allowDuplicateSlot}
                                  className="h-8 text-xs font-bold gap-1 bg-primary text-primary-foreground shrink-0 self-end sm:self-auto px-4"
                                >
                                  <Plus className="size-3.5" />
                                  <span>この枠を追加</span>
                                </Button>
                              </div>
                            )}

                            {isDuplicateDetected && (
                              <div className="p-3 rounded-lg border border-amber-500/30 bg-amber-500/10 text-amber-700 dark:text-amber-400 space-y-1.5 animate-in fade-in">
                                <div className="flex items-center gap-1.5 font-bold">
                                  <AlertTriangle className="size-4 shrink-0" />
                                  <span>同じ日時の枠が既に存在します</span>
                                </div>
                                <p className="text-[11px] text-muted-foreground leading-relaxed">
                                  同一日時に複数の並行ブースを設ける場合のみ、下の確認にチェックを入れて追加してください。
                                </p>
                                <label className="flex items-center gap-2 pt-0.5 cursor-pointer text-xs text-foreground font-semibold">
                                  <input
                                    type="checkbox"
                                    checked={allowDuplicateSlot}
                                    onChange={(e) => setAllowDuplicateSlot(e.target.checked)}
                                    className="rounded border-input size-4"
                                  />
                                  <span>同じ日時の枠を追加することを承認する</span>
                                </label>
                              </div>
                            )}
                          </div>
                        </div>
                      </div>

                      {/* 追加した日時枠 */}
                      <div className={slots.length === 0 && !(parseInt(durationMins, 10) > 0) ? 'hidden' : 'space-y-2 pt-1'}>
                        <Label className="text-[11px] text-muted-foreground font-medium">
                          追加した日時枠
                        </Label>

                        {hasOverlappingSlots(slots, slotAnchor) && (
                          <p className="text-[11px] text-amber-600 dark:text-amber-400">
                            時間が重なっている枠があります。意図していない場合は直してください。
                          </p>
                        )}

                        {slots.length === 0 ? (
                          <div className="p-5 rounded-xl border border-dashed bg-muted/10 text-center text-xs text-muted-foreground space-y-1">
                            <p className="font-semibold text-foreground">まだ日時枠がありません</p>
                            <p className="text-[11px]">上の「新しい日時枠を追加」で日時と定員を決めてください。</p>
                          </div>
                        ) : (
                          slots.map((s) => {
                            const booked = bookingsOfSlot(slotBookings, s.id).length
                            const locked = isLockedSlot(
                              originalSlots.find((o) => o.id === s.id),
                              slotBookings
                            )
                            const fields = locked ? null : splitSlotTime(s.time, slotAnchor)
                            return (
                              <div key={s.id} className="space-y-1.5 rounded-xl border p-2.5">
                                {fields && (
                                  <div className="grid grid-cols-1 sm:grid-cols-[3fr_2fr] gap-2">
                                    <SegmentedDatePicker
                                      value={fields.date}
                                      onChange={(date) => handleSlotDateTime(s.id, { date })}
                                    />
                                    <AnalogTimePicker
                                      value={fields.start}
                                      onChange={(start) => handleSlotDateTime(s.id, { start })}
                                    />
                                  </div>
                                )}
                                <div className="flex items-center gap-2">
                                  {fields ? (
                                    <span className="flex-1 font-mono text-xs font-bold text-foreground">
                                      {s.time}
                                    </span>
                                  ) : (
                                    // 読み取れない形式の古い枠と、時刻を固定した枠
                                    <Input
                                      value={s.time}
                                      disabled={locked}
                                      onChange={(e) => handleSlotChange(s.id, 'time', e.target.value)}
                                      placeholder="日時（例: 10/20 (火) 13:00-13:30）"
                                      className="text-xs flex-1 font-mono h-9"
                                    />
                                  )}
                                  <div className="flex items-center gap-1.5 shrink-0">
                                    <Input
                                      type="number"
                                      min="1"
                                      value={s.capacity}
                                      onChange={(e) =>
                                        handleSlotChange(s.id, 'capacity', parseInt(e.target.value) || 1)
                                      }
                                      className="w-16 text-xs text-center font-bold h-9"
                                      title="定員"
                                    />
                                    <span className="text-xs text-muted-foreground">名</span>
                                  </div>
                                  <Button
                                    type="button"
                                    variant="ghost"
                                    size="sm"
                                    onClick={() => handleRemoveSlot(s.id)}
                                    disabled={booked > 0}
                                    className="h-9 w-9 p-0 text-muted-foreground hover:text-destructive shrink-0"
                                  >
                                    <Trash2 className="size-4" />
                                  </Button>
                                </div>
                                {!locked && isSlotStarted(s.time, slotAnchor) && (
                                  <p className="text-[11px] text-amber-600 dark:text-amber-400">
                                    開始時刻を過ぎているため、参加者は予約できません
                                  </p>
                                )}
                                {booked > 0 && (
                                  <p className="text-[11px] text-muted-foreground">
                                    予約 {booked}名のため削除できません
                                    {locked && '（終了済みのため時刻も変更できません）'}
                                  </p>
                                )}
                              </div>
                            )
                          })
                        )}
                      </div>
                    </div>
                  )}

                  <div id="cx-total">
                    <div className="p-4 rounded-xl border bg-muted/20 space-y-2 text-xs">
                      <div className="flex items-center justify-between">
                        <div className="space-y-0.5">
                          <Label className="font-bold text-foreground flex items-center gap-1.5 text-sm">
                            <Users className="size-4 text-primary" />
                            <span>募集人数（合計）*</span>
                          </Label>
                          <p className="text-[11px] text-muted-foreground">
                            {mode === 'in-person'
                              ? isTotalManuallyEdited
                                ? '手動で編集された人数が適用されます'
                                : slots.length === 0
                                  ? '上で日時枠を追加すると自動で計算されます'
                                  : '日時枠の定員の合計です'
                              : 'オンライン参加を受け付ける上限人数'}
                          </p>
                        </div>

                        <div className="flex items-center gap-2">
                          <Input
                            type="number"
                            min="0"
                            value={totalSpots}
                            onChange={(e) => {
                              setTotalSpots(parseInt(e.target.value) || 0)
                              setIsTotalManuallyEdited(true)
                            }}
                            className="w-24 text-center text-sm font-bold bg-background h-10"
                          />
                          <span className="text-xs text-muted-foreground font-semibold">名</span>
                        </div>
                      </div>

                      {mode === 'in-person' && isTotalManuallyEdited && (
                        <div className="flex justify-end pt-1">
                          <button
                            type="button"
                            onClick={handleResetToSlotsTotal}
                            className="text-[11px] text-primary hover:underline font-medium"
                          >
                            ↺ 日時枠の合計に戻す
                          </button>
                        </div>
                      )}
                    </div>
                    {fieldError('total')}
                  </div>

                  {(mode === 'in-person' || !isLongTerm) && (
                    <SettingRow
                      title={mode === 'in-person' ? '1人が参加できる枠の数' : '1人が回答できる回数'}
                      description={
                        mode === 'in-person'
                          ? allowMultipleSlots
                            ? '1人が複数の日時枠に応募できます'
                            : '1人が参加できる日時枠は1つだけです'
                          : allowMultipleSlots
                            ? '1人が何回でも回答できます（反復・定期調査向け）'
                            : '1人が回答できるのは1回だけです'
                      }
                    >
                      <ChoiceButtons
                        label={mode === 'in-person' ? '1人が参加できる枠の数' : '1人が回答できる回数'}
                        options={
                          mode === 'in-person'
                            ? [
                              { value: 'one', label: '1枠だけ' },
                              { value: 'many', label: '複数枠OK' },
                            ]
                            : [
                              { value: 'one', label: '1回だけ' },
                              { value: 'many', label: '複数回OK' },
                            ]
                        }
                        value={allowMultipleSlots ? 'many' : 'one'}
                        onChange={(v) => setAllowMultipleSlots(v === 'many')}
                      />
                    </SettingRow>
                  )}

                  <SectionHeading number={4} title="謝礼" />

                  {mode === 'online' && !isLongTerm ? (
                    <div className="p-3.5 rounded-xl border bg-muted/20 flex items-start gap-2.5 text-xs">
                      <HeartHandshake className="size-4 text-primary shrink-0 mt-0.5" />
                      <p className="text-muted-foreground leading-relaxed">
                        単発のオンライン回答は、今は「謝礼なし（ボランティア）」の募集のみ受け付けています。
                      </p>
                    </div>
                  ) : (
                    <div id="cx-reward" className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 text-xs">
                      <div className="space-y-1.5">
                        <Label className="font-bold text-foreground flex items-center gap-1">
                          <span>謝礼種別</span>
                          <span className="text-rose-500">*</span>
                        </Label>
                        <select
                          value={rewardType}
                          onChange={(e) => {
                            const val = e.target.value
                            setRewardType(val)
                            if(val === '謝礼なし') {
                              setRewardAmount('0')
                            }
                          }}
                          className="w-full h-10 rounded-md border border-input bg-background px-3 py-1 text-xs shadow-xs focus-visible:outline-hidden focus-visible:ring-1 focus-visible:ring-ring font-medium"
                        >
                          <option value="" disabled>選択してください</option>
                          {REWARD_OPTIONS.map((opt) => (
                            <option key={opt} value={opt} disabled={!isRewardSelectable(opt)}>
                              {opt}
                            </option>
                          ))}
                        </select>
                      </div>
                      <div className="space-y-1.5">
                        <Label className="font-bold text-foreground flex items-center gap-1">
                          <span>謝礼金額（円）</span>
                          {!isAmountDisabled && <span className="text-rose-500">*</span>}
                          {isAmountDisabled && <span className="text-[10px] text-muted-foreground font-normal">（不要）</span>}
                        </Label>
                        <Input
                          type="number"
                          min="0"
                          disabled={isAmountDisabled}
                          value={isAmountDisabled ? '0' : rewardAmount}
                          onChange={(e) => setRewardAmount(e.target.value)}
                          className="text-xs h-10 disabled:opacity-40 disabled:bg-muted/40 font-bold"
                        />
                      </div>
                      {rewardType === 'その他' && (
                        <div className="sm:col-span-2 space-y-1.5">
                          <Label className="font-bold text-foreground flex items-center gap-1">
                            <span>謝礼の詳細（その他）</span>
                            <span className="text-rose-500">*</span>
                          </Label>
                          <Input
                            required
                            placeholder="例: 図書カード1,000円分 / 特製ノベルティ・記念品 / カフェチケット"
                            value={customRewardType}
                            onChange={(e) => setCustomRewardType(e.target.value)}
                            className="text-xs h-10"
                          />
                        </div>
                      )}
                      {mode === 'online' && (
                        <p className="sm:col-span-2 text-[11px] text-muted-foreground">
                          オンラインは現在「謝礼なし」の募集のみ受け付けています。ギフト券や現金などの謝礼は、今後対応する予定です。
                        </p>
                      )}
                      <div className="sm:col-span-2">{fieldError('reward')}</div>
                    </div>
                  )}

                  <SectionHeading number={5} title="公開範囲・参加条件" />

                  <SettingRow
                    title="この研究の事前知識がある人の参加（推奨：遠慮してもらう）"
                    description="ゼミや進捗報告で仮説や手順を知っている人の参加を防ぎます。"
                  >
                    <ChoiceButtons
                      label="事前知識がある人の参加"
                      options={[
                        { value: 'allow', label: '参加できる' },
                        { value: 'deny', label: '遠慮してもらう' },
                      ]}
                      value={filterPriorKnowledge ? 'deny' : 'allow'}
                      onChange={(v) => setFilterPriorKnowledge(v === 'deny')}
                    />
                  </SettingRow>

                  <div id="cx-realName" className="space-y-1.5">
                    <div className="p-3 rounded-lg border bg-background space-y-2.5 text-xs">
                      <div className="flex items-start justify-between gap-3">
                        <div className="space-y-0.5">
                          <p className="font-bold text-foreground">参加者の本名 *</p>
                          <p className="text-[11px] text-muted-foreground leading-snug">
                            {!realNameChoice
                              ? '本人確認などで本名が必要かを選んでください。'
                              : needsRealName
                                ? '漢字などとローマ字の本名を入力してもらいます。'
                                : '本名は集めず、参加者が入力した表示名を名簿に載せます。メールアドレスは表示されます。'}
                          </p>
                        </div>
                        <div className="flex shrink-0 gap-1">
                          {(['yes', 'no'] as const).map((value) => (
                            <button
                              key={value}
                              type="button"
                              aria-pressed={realNameChoice === value}
                              onClick={() => setRealNameChoice(value)}
                              className={`px-3 py-1.5 rounded-lg text-xs font-bold border transition-all ${realNameChoice === value
                                ? 'bg-primary text-primary-foreground border-primary shadow-xs'
                                : 'bg-muted/60 text-muted-foreground border-border hover:bg-muted'
                                }`}
                            >
                              {value === 'yes' ? '必要' : '不要'}
                            </button>
                          ))}
                        </div>
                      </div>
                      {needsRealName && (
                        <div className="space-y-1">
                          <label htmlFor="real-name-reason" className="text-[11px] text-muted-foreground">
                            本名が必要な理由（参加者に表示します）
                          </label>
                          <Input
                            id="real-name-reason"
                            value={realNameReason}
                            maxLength={MAX_REAL_NAME_REASON}
                            placeholder={DEFAULT_REAL_NAME_REASON}
                            onChange={(e) => setRealNameReason(e.target.value)}
                            className="text-xs"
                          />
                        </div>
                      )}
                      {needsRealName && isEditing && !requiresRealName(initialData) && (
                        <p className="text-[11px] font-bold text-amber-600 dark:text-amber-400">
                          すでに予約している人の本名は集まりません。必要な場合は直接確認してください。
                        </p>
                      )}
                    </div>
                    {fieldError('realName')}
                  </div>

                  <div className="rounded-xl border bg-card overflow-hidden text-xs">
                    <button
                      type="button"
                      aria-expanded={isConditionsOpen}
                      onClick={() => setIsConditionsOpen((prev) => !prev)}
                      className="w-full p-4 flex items-center justify-between gap-3 hover:bg-muted/30 transition-colors text-left"
                    >
                      <span className="font-bold text-foreground leading-relaxed">{conditionSummary}</span>
                      <span className="flex items-center gap-1 text-primary font-semibold shrink-0">
                        {isConditionsOpen ? '閉じる' : '変更する'}
                        {isConditionsOpen ? <ChevronUp className="size-4" /> : <ChevronDown className="size-4" />}
                      </span>
                    </button>

                    {isConditionsOpen && (
                      <div className="p-3 border-t space-y-3 bg-muted/10">
                        <SettingRow
                          title="公開範囲"
                          description={
                            isPrivate
                              ? '一覧には表示されず、専用リンクを知っている人だけが参加できます。'
                              : '募集一覧に表示され、誰でも見られます。'
                          }
                        >
                          <ChoiceButtons
                            label="公開範囲"
                            options={[
                              { value: 'public', label: '全体公開' },
                              { value: 'private', label: '限定公開' },
                            ]}
                            value={isPrivate ? 'private' : 'public'}
                            onChange={(v) => setIsPrivate(v === 'private')}
                          />
                        </SettingRow>

                        <SettingRow
                          title="参加に必要なバッジ（複数選択可）"
                          description={
                            requiredBadges.length
                              ? '選んだバッジのどれか1つを持っている人だけが応募できます（慶應は慶應メールの認証）。'
                              : '指定なし。誰でも応募できます。'
                          }
                        >
                          <div role="group" aria-label="参加に必要なバッジ" className="flex flex-wrap gap-1 shrink-0">
                            <button
                              type="button"
                              aria-pressed={requiredBadges.length === 0}
                              onClick={() => setRequiredBadges([])}
                              className={badgeChipClass(requiredBadges.length === 0)}
                            >
                              指定なし
                            </button>
                            {BADGES.map((badge) => {
                              const active = requiredBadges.includes(badge.id)
                              return (
                                <button
                                  key={badge.id}
                                  type="button"
                                  aria-pressed={active}
                                  onClick={() => toggleBadge(badge.id)}
                                  className={badgeChipClass(active)}
                                >
                                  {active && <Check className="mr-1 inline size-3" />}
                                  {badge.label}
                                </button>
                              )
                            })}
                          </div>
                        </SettingRow>

                        <div className="p-4 pt-1 border-t space-y-4 bg-muted/10 animate-in fade-in duration-200">
                          <div className="space-y-2.5">
                            <span className="text-[11px] font-bold text-primary flex items-center gap-1.5 uppercase tracking-wider">
                              <ShieldCheck className="size-3.5" />
                              <span>研究倫理</span>
                            </span>

                            <div className="space-y-2">
                              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 p-3 rounded-lg bg-background border">
                                <div className="space-y-0.5">
                                  <p className="font-bold text-foreground">同じ研究室/研究会の所属者</p>
                                  <p className="text-[11px] text-muted-foreground">
                                    内輪のメンバーではなく、クリーンな外部の被験者のみを募集します。
                                  </p>
                                </div>
                                <ChoiceButtons
                                  label="同じ研究室の所属者"
                                  options={[
                                    { value: 'allow', label: '参加できる' },
                                    { value: 'deny', label: '参加不可' },
                                  ]}
                                  value={filterSameLab ? 'deny' : 'allow'}
                                  onChange={(v) => setFilterSameLab(v === 'deny')}
                                />
                              </div>
                            </div>
                          </div>

                          <div className="space-y-2.5 pt-1 border-t">
                            <span className="text-[11px] font-bold text-primary flex items-center gap-1.5 uppercase tracking-wider">
                              <Users className="size-3.5" />
                              <span>身体条件（マイページと自動で照合）</span>
                            </span>

                            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                              <div className="p-3 rounded-lg bg-background border space-y-1.5">
                                <Label className="text-foreground font-bold flex items-center gap-1">
                                  <Hand className="size-3.5 text-muted-foreground" />
                                  <span>利き手の制限</span>
                                </Label>
                                <select
                                  value={requiredDominantHand}
                                  onChange={(e: any) => setRequiredDominantHand(e.target.value)}
                                  className="w-full h-8 rounded-md border border-input bg-card px-2.5 text-xs font-medium"
                                >
                                  <option value="any">指定なし（両方可）</option>
                                  <option value="right">右利き限定</option>
                                  <option value="left">左利き限定</option>
                                </select>
                              </div>

                              <div className="p-3 rounded-lg bg-background border space-y-1.5">
                                <Label className="text-foreground font-bold flex items-center gap-1">
                                  <Eye className="size-3.5 text-muted-foreground" />
                                  <span>視力・矯正の制限</span>
                                </Label>
                                <select
                                  value={requiredVision}
                                  onChange={(e: any) => setRequiredVision(e.target.value)}
                                  className="w-full h-8 rounded-md border border-input bg-card px-2.5 text-xs font-medium"
                                >
                                  <option value="any">指定なし（裸眼・矯正可）</option>
                                  <option value="naked">裸眼限定</option>
                                  <option value="corrected">矯正視力限定</option>
                                </select>
                              </div>

                              <div className="p-3 rounded-lg bg-background border space-y-1.5">
                                <Label className="text-foreground font-bold flex items-center gap-1">
                                  <Scale className="size-3.5 text-muted-foreground" />
                                  <span>性別の制限</span>
                                </Label>
                                <select
                                  value={requiredGender}
                                  onChange={(e: any) => setRequiredGender(e.target.value)}
                                  className="w-full h-8 rounded-md border border-input bg-card px-2.5 text-xs font-medium"
                                >
                                  <option value="any">指定なし（問わない）</option>
                                  <option value="male">男性限定</option>
                                  <option value="female">女性限定</option>
                                </select>
                              </div>
                            </div>
                          </div>

                          <div className="space-y-2.5 pt-1 border-t">
                            <span className="text-[11px] font-bold text-primary flex items-center gap-1.5 uppercase tracking-wider">
                              <Plus className="size-3.5" />
                              <span>独自の同意条件（任意）</span>
                            </span>

                            {customQualifications.map((item, idx) => (
                              <div key={idx} className="flex items-center justify-between gap-2 p-2.5 rounded-lg bg-background border text-xs">
                                <span className="font-medium text-foreground truncate">・{item}</span>
                                <button
                                  type="button"
                                  onClick={() => handleRemoveCustomQualification(idx)}
                                  className="text-muted-foreground hover:text-destructive p-1 shrink-0"
                                >
                                  <Trash2 className="size-3.5" />
                                </button>
                              </div>
                            ))}

                            <div className="flex items-center gap-2">
                              <Input
                                placeholder="例: 身長160cm以上の方 / カラーコンタクト着用不可"
                                value={newCustomQualText}
                                onChange={(e) => setNewCustomQualText(e.target.value)}
                                onKeyDown={(e) => {
                                  if(e.key === 'Enter') {
                                    e.preventDefault()
                                    handleAddCustomQualification()
                                  }
                                }}
                                className="text-xs h-9 bg-background"
                              />
                              <Button
                                type="button"
                                variant="outline"
                                size="sm"
                                onClick={handleAddCustomQualification}
                                disabled={!newCustomQualText.trim()}
                                className="h-9 px-3 text-xs shrink-0 gap-1 font-semibold"
                              >
                                <Plus className="size-3.5" />
                                <span>条件を追加</span>
                              </Button>
                            </div>
                          </div>
                        </div>
                      </div>
                    )}
                  </div>

                  {errorMsg && !error?.field && (
                    <div id="cx-form" className="p-3 rounded-lg bg-destructive/10 text-destructive text-xs flex items-center gap-2">
                      <AlertCircle className="size-4 shrink-0" />
                      <span>{errorMsg}</span>
                    </div>
                  )}

                  {isPostLimitReached ? (
                    <p className="border-t pt-3 text-xs text-amber-600 dark:text-amber-400">
                      今日の投稿の上限に達しているため、公開できません（0時にリセットされます）。
                    </p>
                  ) : (
                    missingFields.length > 0 && (
                      <div className="border-t pt-3 flex flex-wrap items-center gap-1.5 text-[11px] text-muted-foreground">
                        <span>{isEditing ? '保存' : '公開'}まであと：</span>
                        {missingFields.map((item) => (
                          <button
                            key={item.field}
                            type="button"
                            onClick={() => scrollToField(item.field)}
                            className="rounded-full border border-amber-500/40 bg-amber-500/10 px-2.5 py-1 font-bold text-foreground"
                          >
                            {item.label}
                          </button>
                        ))}
                      </div>
                    )
                  )}
                  <div
                    className={
                      isDirty
                        ? 'sticky -bottom-5 sm:-bottom-7 z-20 flex flex-wrap items-center justify-end gap-2.5 rounded-xl border border-amber-500/50 bg-popover p-3 shadow-lg'
                        : 'flex items-center justify-end gap-2.5 pt-3 border-t'
                    }
                  >
                    {isDirty && (
                      <p className="mr-auto text-xs font-bold text-foreground">
                        保存していない変更があります
                        {deletedSlotCount > 0 && (
                          <span className="block text-[11px] text-amber-600 dark:text-amber-400">
                            日時枠を{deletedSlotCount}件削除します
                          </span>
                        )}
                      </p>
                    )}
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={isDirty ? handleRevert : () => requestClose(false)}
                      disabled={isDirty && (loading || uploadingImages)}
                      className="text-xs h-9 px-4"
                    >
                      {isDirty ? '元に戻す' : 'キャンセル'}
                    </Button>
                    <Button
                      type="submit"
                      size="sm"
                      disabled={loading || uploadingImages || isPostLimitReached}
                      className="text-xs font-bold gap-1.5 bg-primary text-primary-foreground min-w-32 h-9 px-4"
                    >
                      {loading && <Loader2 className="size-3.5 animate-spin" />}
                      <span>
                        {isEditing
                          ? '更新を保存する'
                          : `${isPrivate ? '限定公開で作成する' : '募集を公開する'}${totalSpots > 0 ? `（計${totalSpots}名）` : ''}`}
                      </span>
                    </Button>
                  </div>
                </form>
            </>

          )}
        </DialogContent>

        {/* 閉じる前の下書き保存確認（親の「枠外クリック」扱いにならないよう入れ子にする） */}
        <Dialog open={closeConfirmOpen} onOpenChange={setCloseConfirmOpen}>
          <DialogContent className="max-w-sm p-5">
            <DialogTitle className="text-base font-bold text-foreground">
              今の下書きを保存しますか？
            </DialogTitle>
            <DialogDescription className="text-xs text-muted-foreground leading-relaxed">
              保存すると、次に新規募集を開いたときに続きから入力できます（同じアカウントなら別の端末でも再開できます）。保存しない場合、下書きは削除されます。
            </DialogDescription>
            <div className="flex flex-col gap-2 pt-2">
              <Button type="button" size="sm" disabled={savingDraft} onClick={() => closeWithDraft(true)} className="h-9 text-xs font-bold">
                {savingDraft ? '保存中…' : '保存して閉じる'}
              </Button>
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={savingDraft}
                onClick={() => closeWithDraft(false)}
                className="h-9 text-xs text-destructive"
              >
                保存せずに閉じる
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => setCloseConfirmOpen(false)}
                className="h-9 text-xs"
              >
                編集に戻る
              </Button>
            </div>
          </DialogContent>
        </Dialog>

        {/* 保存前の確認ダイアログ（親の「枠外クリック」扱いにならないよう入れ子にする） */}
        <Dialog open={timeChanges !== null} onOpenChange={(o) => !o && setTimeChanges(null)}>
          <DialogContent className="max-w-md sm:max-w-md p-6 space-y-4">
            <DialogHeader className="space-y-2">
              <DialogTitle className="text-base font-bold">予約の時刻も変更します</DialogTitle>
              <DialogDescription className="text-xs text-muted-foreground leading-relaxed">
                保存すると、対象の参加者にメールで知らせます。参加者がGoogleカレンダーなどに追加済みの予定は自動では変わりません。
              </DialogDescription>
            </DialogHeader>
            <ul className="space-y-2 text-xs max-h-[40dvh] overflow-y-auto">
              {timeChanges?.map((c) => (
                <li key={`${c.from}→${c.to}`} className="rounded-lg border p-2.5 space-y-0.5">
                  <p className="text-muted-foreground line-through">{c.from}</p>
                  <p className="font-bold text-foreground">
                    → {c.to}（{c.ids.length}名）
                  </p>
                </li>
              ))}
            </ul>
            <div className="flex justify-end gap-2">
              <Button type="button" variant="outline" size="sm" onClick={() => setTimeChanges(null)}>
                戻る
              </Button>
              <Button
                type="button"
                size="sm"
                onClick={() => {
                  setTimeChanges(null)
                  confirmAndSubmit()
                }}
              >
                変更して保存
              </Button>
            </div>
          </DialogContent>
        </Dialog>

        <Dialog open={removedSlots !== null} onOpenChange={(o) => !o && setRemovedSlots(null)}>
          <DialogContent className="max-w-md sm:max-w-md p-6 space-y-4">
            <DialogHeader className="space-y-2">
              <DialogTitle className="text-base font-bold">日時枠を削除しますか？</DialogTitle>
              <DialogDescription className="text-xs text-muted-foreground leading-relaxed">
                保存すると、次の枠は募集からなくなります。
              </DialogDescription>
            </DialogHeader>
            <ul className="space-y-2 text-xs max-h-[40dvh] overflow-y-auto">
              {removedSlots?.times.map((time, idx) => (
                <li key={`${time}-${idx}`} className="rounded-lg border p-2.5 font-bold text-foreground">
                  {time}
                </li>
              ))}
            </ul>
            <div className="flex justify-end gap-2">
              <Button type="button" variant="outline" size="sm" onClick={() => setRemovedSlots(null)}>
                戻る
              </Button>
              <Button
                type="button"
                size="sm"
                onClick={() => {
                  const changes = removedSlots?.changes ?? []
                  setRemovedSlots(null)
                  if (changes.length > 0) setTimeChanges(changes)
                  else confirmAndSubmit()
                }}
              >
                削除して保存
              </Button>
            </div>
          </DialogContent>
        </Dialog>

        <Dialog open={confirmWarningOpen} onOpenChange={setConfirmWarningOpen}>
          <DialogContent className="max-w-md sm:max-w-md p-6 space-y-4">
            <DialogHeader className="space-y-2">
              <div className="flex items-center gap-2 text-amber-600 dark:text-amber-400">
                <AlertTriangle className="size-5" />
                <DialogTitle className="text-base font-bold">
                  事前知識フィルターの設定をおすすめします
                </DialogTitle>
              </div>
              <DialogDescription className="text-xs text-muted-foreground leading-relaxed">
                「事前知識がある人の参加」が「参加できる」になっています。実験結果に予期せぬバイアスが生じるリスクがあります。
              </DialogDescription>
            </DialogHeader>

            <div className="p-3.5 rounded-xl bg-amber-500/10 border border-amber-500/30 text-xs text-amber-700 dark:text-amber-300 leading-relaxed">
              研究の仮説や実験手順をすでに知っている被験者が参加すると、学術データの妥当性が損なわれる場合があります。設定しておくことを推奨します。
            </div>

            <div className="flex items-center justify-end gap-2.5 pt-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => {
                  setFilterPriorKnowledge(true)
                  setConfirmWarningOpen(false)
                }}
                className="text-xs font-bold"
              >
                「遠慮してもらう」にする（推奨）
              </Button>
              <Button
                type="button"
                size="sm"
                onClick={executeSubmit}
                className="text-xs text-muted-foreground hover:text-foreground bg-muted hover:bg-muted/80"
              >
                このまま公開する
              </Button>
            </div>
          </DialogContent>
        </Dialog>
      </Dialog>
    </>
  )
}