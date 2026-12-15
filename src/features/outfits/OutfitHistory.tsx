import { featureEnabled } from '../../lib/features'
import { matchOutfits } from '../../../server/closet-search/match'
import { SearchField } from '../../shared/components/SearchField'
import { tryOnApi } from '../../services/try-on-api'
import { ShareOutfitPoll } from '../social/ShareOutfitPoll'
import { ArrowLeft, ImagePlus, Images, LoaderCircle, Maximize2, Pencil, RefreshCw, Shirt, Sparkles, Trash2, Users, X } from 'lucide-react'
import { useCallback, useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import type { KocFeedPost } from '../../../server/koc/types'
import type { SharedOutfit, SocialSnapshot } from '../../../server/social/types'
import type { Act } from '../social/SocialPage'
import { OutfitPollDialog } from './OutfitPollDialog'
import { getOutfitCustomizations, removeOutfitCustomization, saveOutfitCustomization, type OutfitCustomization } from '../../services/outfit-customizations'
import { socialApi } from '../../services/social-api'
import { MAX_SAVED_OUTFITS, type SavedOutfit, type Garment } from '../../types/fitting-room'
import { ConfirmDialog } from '../../shared/components/ConfirmDialog'
import { EditOutfitModal } from './EditOutfitModal'
import { ImageLightbox } from '../../shared/components/ImageLightbox'
import { thumbnailProps } from '../../services/image-url'
import { appLocale, t } from '../../i18n'

type OutfitHistoryProps = {
  outfits: SavedOutfit[]
  garments?: readonly Garment[]
  isLoading: boolean
  error: string | null
  onDelete: (id: string) => Promise<void>
  /** Tải một ảnh bộ đồ lên trực tiếp; không có = ẩn nút tải ảnh. */
  onUploadPhoto?: (file: File) => Promise<void>
  onBack: () => void
  onUpdateOutfit?: (id: string, updates: Partial<SavedOutfit>) => void
  /**
   * Mở lại bộ đồ trong phòng thử. Bộ phối lại từ bài KOC kèm bài đang hiển thị (`remixPost`);
   * null khi bộ đồ không có món KOC hoặc người dùng chỉ muốn mở đồ trong tủ.
   */
  onEditInFitting?: (outfit: SavedOutfit, remixPost: KocFeedPost | null) => void
  maxSavedOutfits?: number
  /** false với tài khoản KOL/KOC: KOC không tạo link nhờ bạn bè chọn giúp. */
  allowSharedPolls?: boolean
}

const formatDate = (value: string) => new Intl.DateTimeFormat(appLocale(), {
  dateStyle: 'medium',
  timeStyle: 'short',
}).format(new Date(value))

export function OutfitHistory({
  outfits,
  garments = [],
  isLoading,
  error,
  onDelete,
  onUploadPhoto,
  onBack,
  onUpdateOutfit,
  onEditInFitting,
  maxSavedOutfits = MAX_SAVED_OUTFITS,
  allowSharedPolls = true,
}: OutfitHistoryProps) {
  const [social, setSocial] = useState<SocialSnapshot | null>(null)
  const [uploading, setUploading] = useState(false)
  const [uploadError, setUploadError] = useState<string | null>(null)
  const [socialFailed, setSocialFailed] = useState(false)
  const [socialAttempt, setSocialAttempt] = useState(0)
  useEffect(() => {
    let active = true
    setSocialFailed(false)
    void socialApi.snapshot().then(data => { if (active) setSocial(data) }).catch(() => { if (active) setSocialFailed(true) })
    return () => { active = false }
  }, [socialAttempt])

  const officialIds = social?.policies.filter(policy => policy.official).map(policy => policy.outfitId) ?? []
  // T16: bình chọn của mình dùng bộ đồ này. Máy chủ gỡ chúng khi bộ đồ chuyển sang "Chỉ mình tôi" hoặc bị xoá.
  const pollsUsing = (outfitId: string) => social
    ? social.polls.filter(poll => poll.owner.id === social.me.id && poll.outfits.some(item => item.id === outfitId)).length
    : 0

  const [preview, setPreview] = useState<SavedOutfit | null>(null)
  const [lightbox, setLightbox] = useState<{ src: string; alt: string } | null>(null)
  const [customizations, setCustomizations] = useState<Record<string, OutfitCustomization>>(() => getOutfitCustomizations())
  useEffect(() => {
    let active = true
    async function importTitles() {
      for (const outfit of outfits) {
        const title = customizations[outfit.id]?.title?.trim().slice(0,60)
        if (!active || outfit.title !== undefined || !title) continue
        const imported = await tryOnApi.renameOutfit(outfit.id, title, true)
        if (imported && active) onUpdateOutfit?.(outfit.id, { title })
      }
    }
    void importTitles().catch(()=>{})
    return () => { active = false }
  }, [outfits,customizations,onUpdateOutfit])
  const [editingOutfit, setEditingOutfit] = useState<SavedOutfit | null>(null)
  const [pendingDelete, setPendingDelete] = useState<SavedOutfit | null>(null)
  const [deletingId, setDeletingId] = useState<string | null>(null)
  const [deleteError, setDeleteError] = useState<string | null>(null)
  const [inspirationBusyId, setInspirationBusyId] = useState<string | null>(null)
  const [inspirationError, setInspirationError] = useState<{ outfitId: string; message: string } | null>(null)
  const [editBusyId, setEditBusyId] = useState<string | null>(null)
  const [editNotice, setEditNotice] = useState<{ outfitId: string; message: string } | null>(null)
  const [isPollOpen, setIsPollOpen] = useState(false)
  const [pollError, setPollError] = useState<string | null>(null)
  const [pollNotice, setPollNotice] = useState<string | null>(null)
  const [query, setQuery] = useState('')
  const [visibleLimit, setVisibleLimit] = useState(30)
  const searching = Boolean(query.trim())
  const matchedOutfits = searching
    ? matchOutfits(outfits, garments, query, outfit => outfit.title ?? customizations[outfit.id]?.title ?? '')
    : outfits
  const renderedOutfits = matchedOutfits.slice(0, visibleLimit)

  const remove = async (outfit: SavedOutfit) => {
    setDeletingId(outfit.id)
    setDeleteError(null)
    const hadPolls = pollsUsing(outfit.id) > 0
    try {
      await onDelete(outfit.id)
      if (hadPolls) setSocialAttempt(attempt => attempt + 1)
      removeOutfitCustomization(outfit.id)
      if (preview?.id === outfit.id) setPreview(null)
      if (editingOutfit?.id === outfit.id) setEditingOutfit(null)
      setCustomizations(getOutfitCustomizations())
    } catch (removeError) {
      setDeleteError(removeError instanceof Error ? removeError.message : t('Không thể xoá bộ ảnh.'))
    } finally {
      setDeletingId(null)
      setPendingDelete(null)
    }
  }

  const handleSaveOutfit = async (id: string, updates: {
    title?: string | null
    visibility: 'private' | 'friends' | 'groups'
    groupIds: string[]
  }) => {
    // Chỉ gửi quyền xem khi thật sự đổi: gửi lại "Chỉ mình tôi" (kể cả khi chỉ đổi tên) làm máy chủ xoá
    // các bình chọn đang dùng bộ đồ này.
    const policy = social?.policies.find(item => item.outfitId === id)
    const currentVisibility = policy?.visibility ?? social?.me.defaultVisibility ?? 'private'
    const sameGroups = [...(policy?.groupIds ?? [])].sort().join(',') === [...updates.groupIds].sort().join(',')
    if (updates.visibility !== currentVisibility || !sameGroups) {
      const nextSocial = await socialApi.act('outfit-policy', {
        outfitId: id,
        visibility: updates.visibility,
        groupIds: updates.groupIds,
      })
      setSocial(nextSocial)
    }
    const title = updates.title?.trim() ?? ''
    await tryOnApi.renameOutfit(id, title)
    onUpdateOutfit?.(id,{title})
    saveOutfitCustomization(id, { title })
    setCustomizations(getOutfitCustomizations())
  }

  const handleRemoveAngle = (id: string, angle: 'front' | 'back') => {
    const target = outfits.find((o) => o.id === id)
    if (!target) return
    const custom = customizations[id]
    const currentBack = custom?.backImageUrl !== undefined ? custom.backImageUrl : target.backImageUrl

    if (angle === 'back') {
      saveOutfitCustomization(id, { backImageUrl: null })
      if (onUpdateOutfit) onUpdateOutfit(id, { backImageUrl: null })
      setCustomizations(getOutfitCustomizations())
    } else if (angle === 'front') {
      if (currentBack) {
        saveOutfitCustomization(id, { frontImageUrl: currentBack, backImageUrl: null })
        if (onUpdateOutfit) onUpdateOutfit(id, { frontImageUrl: currentBack, backImageUrl: null })
        setCustomizations(getOutfitCustomizations())
      }
    }
  }

  const toggleInspirationCredit = async (outfit: SavedOutfit) => {
    const inspiration = outfit.inspiration
    if (!inspiration || inspirationBusyId) return
    const next = !inspiration.credit
    setInspirationBusyId(outfit.id)
    setInspirationError(null)
    onUpdateOutfit?.(outfit.id, { inspiration: { ...inspiration, credit: next } })
    try {
      const credit = await tryOnApi.setInspirationCredit(outfit.id, next)
      if (credit !== next) onUpdateOutfit?.(outfit.id, { inspiration: { ...inspiration, credit } })
    } catch (toggleError) {
      onUpdateOutfit?.(outfit.id, { inspiration })
      setInspirationError({ outfitId: outfit.id, message: toggleError instanceof Error ? toggleError.message : t('Chưa đổi được cách ghi nguồn.') })
    } finally {
      setInspirationBusyId(null)
    }
  }

  // Bộ phối lại từ bài KOC: mở lại khay từ bài đang hiển thị; bài đã ẩn thì báo và cho chọn chỉ mở đồ trong tủ.
  const editInFitting = async (outfit: SavedOutfit) => {
    if (!onEditInFitting || editBusyId) return
    setEditNotice(null)
    const postId = outfit.kocItems?.[0]?.postId
    if (!postId) { onEditInFitting(outfit, null); return }
    setEditBusyId(outfit.id)
    try {
      const post = await tryOnApi.getKocPost(postId)
      onEditInFitting(outfit, post)
    } catch {
      setEditNotice({ outfitId: outfit.id, message: t('Bài KOC của bộ này không còn hiển thị nên không mở lại được các món từ bài.') })
    } finally {
      setEditBusyId(null)
    }
  }

  const pollOutfits: SharedOutfit[] = outfits.map((outfit) => {
    const custom = customizations[outfit.id]
    const inspiration = outfit.inspiration
    return {
      id: outfit.id,
      frontImageUrl: custom?.frontImageUrl || outfit.frontImageUrl,
      backImageUrl: custom?.backImageUrl !== undefined ? custom.backImageUrl : outfit.backImageUrl,
      official: officialIds.includes(outfit.id),
      // Chủ bộ đồ chỉ biết tên KOC; id/username để trống vì thẻ chỉ dẫn tới bài (postId).
      ...(inspiration?.credit && inspiration.published && inspiration.kocName
        ? { inspiration: { postId: inspiration.postId, koc: { id: '', name: inspiration.kocName, username: '' } } }
        : {}),
    }
  })

  const pollAct: Act = async (action, body) => {
    setPollError(null)
    try {
      setSocial(await socialApi.act(action, body))
      setPollNotice(t('Đã gửi bình chọn cho bạn bè.'))
      return true
    } catch (actError) {
      setPollError(actError instanceof Error ? actError.message : t('Chưa gửi được bình chọn.'))
      return false
    }
  }

  const closePoll = useCallback(() => {
    setIsPollOpen(false)
    setPollError(null)
  }, [])

  const handleDeleteOutfit = async (id: string) => {
    const hadPolls = pollsUsing(id) > 0
    removeOutfitCustomization(id)
    await onDelete(id)
    if (hadPolls) setSocialAttempt(attempt => attempt + 1)
    if (editingOutfit?.id === id) setEditingOutfit(null)
    if (preview?.id === id) setPreview(null)
    setCustomizations(getOutfitCustomizations())
  }

  return (
    <main className="mx-auto w-full max-w-[1500px] px-3 py-4 sm:px-6 sm:py-6 lg:px-8 lg:py-8">
      <section className="overflow-hidden rounded-[24px] border border-black/[0.065] bg-white/80 shadow-[0_20px_50px_rgba(23,33,29,0.06)] backdrop-blur-md sm:rounded-[32px]">
        <div className="flex flex-col gap-4 border-b border-black/[0.055] px-6 py-6 sm:flex-row sm:items-end sm:justify-between sm:px-8 sm:py-8">
          <div>
            <h2 className="font-display text-2xl font-bold tracking-tight text-ink sm:text-3xl">{t('Bộ đồ của tôi')}</h2>
            <div className="mt-3 flex flex-wrap gap-3 text-xs font-semibold text-sage-800">
              <a href="/bang-tin?compose=1" className="underline">{t('Đăng bộ đồ →')}</a>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-3 self-start sm:self-auto">
            {allowSharedPolls && outfits.length > 0 && !social && socialFailed && (
              <>
                <p role="alert" className="text-xs font-semibold text-red-700">{t('Chưa tải được danh sách bạn bè.')}</p>
                <button
                  type="button"
                  onClick={() => setSocialAttempt(attempt => attempt + 1)}
                  className="inline-flex items-center gap-2 rounded-2xl border border-black/10 bg-white px-4 py-2.5 text-xs font-bold text-ink shadow-2xs transition hover:bg-black/5"
                >
                  <RefreshCw size={14} aria-hidden="true" />
                  <span>{t('Thử lại')}</span>
                </button>
              </>
            )}
            {allowSharedPolls && outfits.length > 0 && (social || !socialFailed) && (
              <button
                type="button"
                onClick={() => { setPollNotice(null); setIsPollOpen(true) }}
                disabled={!social}
                aria-busy={!social}
                className="inline-flex items-center gap-2 rounded-2xl bg-ink px-4 py-2.5 text-xs font-bold text-white shadow-2xs transition hover:bg-black disabled:opacity-50 dark:text-[#16171b]"
              >
                {social ? <Users size={14} aria-hidden="true" /> : <LoaderCircle size={14} className="animate-spin" aria-hidden="true" />}
                <span>{t('Xin ý kiến bạn bè')}</span>
              </button>
            )}
            {onUploadPhoto && (
              <label className={`inline-flex cursor-pointer items-center gap-2 rounded-2xl border border-black/10 bg-white px-4 py-2.5 text-xs font-bold text-ink shadow-2xs transition hover:bg-black/5 ${uploading || outfits.length >= maxSavedOutfits ? 'pointer-events-none opacity-50' : ''}`}>
                {uploading ? <LoaderCircle size={14} className="animate-spin" aria-hidden="true" /> : <ImagePlus size={14} aria-hidden="true" />}
                <span>{t('Tải ảnh lên')}</span>
                <input
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  className="sr-only"
                  disabled={uploading || outfits.length >= maxSavedOutfits}
                  onChange={async (event) => {
                    const file = event.target.files?.[0]
                    event.target.value = ''
                    if (!file) return
                    setUploading(true)
                    setUploadError(null)
                    try {
                      await onUploadPhoto(file)
                    } catch (cause) {
                      setUploadError(cause instanceof Error ? cause.message : t('Chưa tải được ảnh. Vui lòng thử lại.'))
                    } finally {
                      setUploading(false)
                    }
                  }}
                />
              </label>
            )}
            <span className="rounded-full border border-black/[0.07] bg-black/[0.035] px-3 py-2 text-xs font-bold text-ink/65">
              {maxSavedOutfits >= 100_000 ? t('{0} bộ · Không giới hạn', outfits.length) : <>{outfits.length}/{maxSavedOutfits}{' '}{t('bộ')}</>}</span>
            <button
              type="button"
              onClick={onBack}
              className="inline-flex items-center gap-2 rounded-2xl border border-black/10 bg-white px-4 py-2.5 text-xs font-bold text-ink shadow-2xs transition hover:bg-black/5"
            >
              <ArrowLeft size={14} />
              <span>{t('Phòng thử')}</span>
            </button>
          </div>
        </div>

        <div className="p-6 sm:p-8">
          {deleteError && (
            <div className="mb-6 rounded-2xl border border-red-200 bg-red-50 p-4 text-xs font-semibold text-red-700">
              {deleteError}
            </div>
          )}

          {error && (
            <div className="mb-6 rounded-2xl border border-red-200 bg-red-50 p-4 text-xs font-semibold text-red-700">
              {error}
            </div>
          )}
          {uploadError && (
            <div role="alert" className="mb-6 rounded-2xl border border-red-200 bg-red-50 p-4 text-xs font-semibold text-red-700">
              {uploadError}
            </div>
          )}

          {pollNotice && (
            <div className="mb-6 rounded-2xl border border-sage-300 bg-sage-50 p-4 text-xs font-semibold text-sage-700" role="status">
              {pollNotice}
            </div>
          )}

          {outfits.length > 0 && (
            <div className="mb-5 max-w-xl">
              <SearchField label={t('Tìm bộ đồ đã lưu')} placeholder={t('Tìm theo tên bộ hoặc món trong bộ…')} value={query} onChange={value => {
                setQuery(value)
                setVisibleLimit(30)
              }} />
              {searching && !isLoading && !error && <p role="status" className="mt-2 text-xs text-ink/70">{matchedOutfits.length}{' '}{t('bộ phù hợp')}</p>}
            </div>
          )}
          {allowSharedPolls && <ShareOutfitPoll />}
          {isLoading ? (
            <div className="grid min-h-[320px] place-items-center">
              <div className="flex flex-col items-center gap-3">
                <LoaderCircle size={28} className="animate-spin text-ink/40" />
                <p className="text-xs font-bold text-ink/50">{t('Đang tải các bộ đồ đã lưu...')}</p>
              </div>
            </div>
          ) : outfits.length === 0 ? (
            <div className="grid min-h-[360px] place-items-center rounded-3xl border border-dashed border-black/10 bg-panel/60 p-8 text-center">
              <div className="max-w-sm">
                <div className="mx-auto mb-4 grid size-12 place-items-center rounded-2xl bg-black/5 text-ink/40">
                  <Images size={20} />
                </div>
                <h3 className="font-display text-lg font-bold text-ink">{t('Chưa có bộ đồ nào được lưu')}</h3>
                <button
                  type="button"
                  onClick={onBack}
                  className="mt-5 inline-flex items-center gap-2 rounded-2xl bg-ink px-5 py-2.5 text-xs font-bold text-white shadow-xs transition hover:bg-black"
                >
                  <span>{t('Đến phòng thử ngay')}</span>
                </button>
              </div>
            </div>
          ) : matchedOutfits.length === 0 ? (
            <div className="grid min-h-44 place-items-center rounded-3xl border border-dashed border-black/15 p-6 text-center text-sm">
              <p>{t('Chưa tìm thấy bộ đồ phù hợp. Hãy thử tên bộ hoặc tên một món trong bộ.')}</p>
            </div>
          ) : (
            <div className="grid gap-6 sm:grid-cols-2 xl:grid-cols-3">
              {renderedOutfits.map((outfit, index) => {
                const defaultTitle = t('Bộ thử {0}', outfits.length - index)
                const custom = customizations[outfit.id]
                const displayTitle = (outfit.title ?? custom?.title) || defaultTitle
                const frontImageUrl = custom?.frontImageUrl || outfit.frontImageUrl
                const backImageUrl = custom?.backImageUrl !== undefined ? custom.backImageUrl : outfit.backImageUrl

                return (
                  <article
                    key={outfit.id}
                    className="group flex flex-col overflow-hidden rounded-[26px] border border-black/[0.065] bg-white shadow-[0_12px_36px_rgba(40,54,47,0.06)] transition duration-200 hover:-translate-y-1 hover:shadow-[0_20px_48px_rgba(40,54,47,0.12)]"
                  >
                    {officialIds.includes(outfit.id) && (
                      <p className="bg-sage-100 px-4 py-2 text-xs font-bold text-sage-800">{t('★ Outfit chính thức · Bạn bè đã bình chọn')}</p>
                    )}

                    {/* Image Area - Cân đối tỉ lệ cố định h-64 sm:h-72 */}
                    <div className="p-3">
                      {backImageUrl ? (
                        <div className="grid h-64 sm:h-72 w-full grid-cols-2 gap-2">
                          {/* Góc trước */}
                          <div
                            onClick={() => setLightbox({ src: frontImageUrl, alt: t('{0} (mặt trước)', displayTitle) })}
                            className="group/img relative h-full w-full cursor-zoom-in overflow-hidden rounded-2xl bg-[#eeece6] transition hover:opacity-95"
                            role="button"
                            tabIndex={0}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter' || e.key === ' ') {
                                setLightbox({ src: frontImageUrl, alt: t('{0} (mặt trước)', displayTitle) })
                              }
                            }}
                            aria-label={t('Phóng to {0} mặt trước', displayTitle)}
                          >
                            <img
                              {...thumbnailProps(frontImageUrl)}
                              alt={t('Ảnh mặt trước')}
                              loading="lazy"
                              decoding="async"
                              className="h-full w-full object-contain transition-transform duration-300 ease-out group-hover/img:scale-105"
                            />
                            <span className="absolute left-2.5 top-2.5 rounded-full bg-ink/75 px-2.5 py-1 text-[9px] font-bold tracking-wider text-white backdrop-blur-md">{t('TRƯỚC')}</span>
                            <span className="absolute bottom-2.5 right-2.5 grid size-8 place-items-center rounded-xl bg-white/95 text-ink opacity-0 shadow-md backdrop-blur-md transition-all duration-200 group-hover/img:opacity-100 hover:scale-110">
                              <Maximize2 size={13} />
                            </span>
                          </div>

                          {/* Góc sau */}
                          <div
                            onClick={() => setLightbox({ src: backImageUrl, alt: t('{0} (mặt sau)', displayTitle) })}
                            className="group/img relative h-full w-full cursor-zoom-in overflow-hidden rounded-2xl bg-[#eeece6] transition hover:opacity-95"
                            role="button"
                            tabIndex={0}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter' || e.key === ' ') {
                                setLightbox({ src: backImageUrl, alt: t('{0} (mặt sau)', displayTitle) })
                              }
                            }}
                            aria-label={t('Phóng to {0} mặt sau', displayTitle)}
                          >
                            <img
                              {...thumbnailProps(backImageUrl)}
                              alt={t('Ảnh mặt sau')}
                              loading="lazy"
                              decoding="async"
                              className="h-full w-full object-contain transition-transform duration-300 ease-out group-hover/img:scale-105"
                            />
                            <span className="absolute left-2.5 top-2.5 rounded-full bg-ink/75 px-2.5 py-1 text-[9px] font-bold tracking-wider text-white backdrop-blur-md">
                              {t('SAU')}
                            </span>
                            <span className="absolute bottom-2.5 right-2.5 grid size-8 place-items-center rounded-xl bg-white/95 text-ink opacity-0 shadow-md backdrop-blur-md transition-all duration-200 group-hover/img:opacity-100 hover:scale-110">
                              <Maximize2 size={13} />
                            </span>
                          </div>
                        </div>
                      ) : (
                        /* Đồ 1 góc: Giữ đúng chiều cao h-64 sm:h-72, ảnh căn giữa nền #eeece6 tỉ lệ đồng đều */
                        <div
                          onClick={() => setLightbox({ src: frontImageUrl, alt: t('{0} (mặt trước)', displayTitle) })}
                          className="group/img relative h-64 sm:h-72 w-full cursor-zoom-in overflow-hidden rounded-2xl bg-[#eeece6] transition hover:opacity-95"
                          role="button"
                          tabIndex={0}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter' || e.key === ' ') {
                              setLightbox({ src: frontImageUrl, alt: t('{0} (mặt trước)', displayTitle) })
                            }
                          }}
                          aria-label={t('Phóng to {0} mặt trước', displayTitle)}
                        >
                          <img
                            {...thumbnailProps(frontImageUrl)}
                            alt={t('Ảnh mặt trước')}
                            loading="lazy"
                            decoding="async"
                            className="h-full w-full object-contain transition-transform duration-300 ease-out group-hover/img:scale-105"
                          />
                          <span className="absolute left-2.5 top-2.5 rounded-full bg-ink/75 px-2.5 py-1 text-[9px] font-bold tracking-wider text-white backdrop-blur-md">{t('TRƯỚC')}</span>
                          <span className="absolute bottom-2.5 right-2.5 grid size-8 place-items-center rounded-xl bg-white/95 text-ink opacity-0 shadow-md backdrop-blur-md transition-all duration-200 group-hover/img:opacity-100 hover:scale-110">
                            <Maximize2 size={13} />
                          </span>
                        </div>
                      )}
                    </div>

                    {/* Metadata & Actions */}
                    <div className="flex items-center justify-between border-t border-black/[0.05] px-4 py-3 sm:px-5">
                      <button
                        type="button"
                        onClick={() => setEditingOutfit(outfit)}
                        className="min-w-0 flex-1 rounded-xl text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sage-600"
                        aria-label={t('Chỉnh sửa {0}', displayTitle)}
                      >
                        <span className="flex items-center gap-2">
                          <h4 className="font-display text-sm font-bold tracking-tight text-ink sm:text-base">
                            {displayTitle}
                          </h4>
                          <span
                            className={
                              'rounded-full px-2 py-0.5 text-[10px] font-bold ' +
                              (backImageUrl
                                ? 'bg-emerald-50 text-emerald-800 border border-emerald-200/60'
                                : 'bg-amber-50 text-amber-800 border border-amber-200/60')
                            }
                          >
                            {backImageUrl ? t('2 góc đầy đủ') : t('1 góc trước')}
                          </span>
                        </span>
                      </button>

                      <div className="flex items-center gap-1">
                        {onEditInFitting && (outfit.garmentIds.length > 0 || Boolean(outfit.kocItems?.length)) && (
                          <button
                            type="button"
                            onClick={() => void editInFitting(outfit)}
                            disabled={editBusyId !== null}
                            className="grid size-9 shrink-0 place-items-center rounded-xl text-ink/40 transition hover:bg-black/5 hover:text-ink disabled:opacity-40"
                            aria-label={t('Sửa {0} trong phòng thử', displayTitle)}
                            title={t('Sửa trong phòng thử')}
                          >
                            {editBusyId === outfit.id ? <LoaderCircle size={15} className="animate-spin" /> : <Shirt size={15} />}
                          </button>
                        )}
                        {/* Nút Xoá bộ thử */}
                        <button
                          type="button"
                          onClick={() => setPendingDelete(outfit)}
                          disabled={deletingId === outfit.id}
                          className="grid size-9 shrink-0 place-items-center rounded-xl text-ink/30 transition hover:bg-red-50 hover:text-red-600 disabled:opacity-40"
                          aria-label={t('Xoá {0}', displayTitle)}
                          title={t('Xoá bộ ảnh')}
                        >
                          {deletingId === outfit.id ? <LoaderCircle size={15} className="animate-spin" /> : <Trash2 size={15} />}
                        </button>
                      </div>
                    </div>

                    {editNotice?.outfitId === outfit.id && (
                      <div className="border-t border-black/[0.05] px-4 py-3 text-[11px] text-ink/65 sm:px-5" role="status">
                        <p>{editNotice.message}</p>
                        {outfit.garmentIds.length > 0 && onEditInFitting && (
                          <button
                            type="button"
                            onClick={() => onEditInFitting(outfit, null)}
                            className="mt-1.5 font-bold text-sage-700 underline"
                          >{t('Chỉ mở đồ trong tủ')}</button>
                        )}
                      </div>
                    )}

                    {featureEnabled('koc') && outfit.inspiration && (() => {
                      const inspiration = outfit.inspiration
                      const name = inspiration.kocName ?? t('bài KOC')
                      const hintId = `inspiration-hint-${outfit.id}`
                      return (
                        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-black/[0.05] px-4 py-2.5 sm:px-5">
                          <span className="inline-flex min-w-0 max-w-full items-center gap-1.5 rounded-full border border-amber-200 bg-amber-50 px-2.5 py-1 text-[11px] font-bold text-amber-800">
                            <Sparkles size={12} aria-hidden="true" className="shrink-0" />
                            <span className="truncate">{t('Cảm hứng:')}{' '}
                              {inspiration.published
                                ? <a href={`/bang-tin?koc=${encodeURIComponent(inspiration.postId)}`} className="underline">{name}</a>
                                : name}
                            </span>
                          </span>
                          <span className="flex items-center gap-2">
                            <span id={hintId} className="text-[10px] text-ink/45">
                              {inspiration.published ? t('Ghi nguồn khi nhờ bạn bè chọn') : t('Bài đang ẩn, bạn bè chưa thấy nguồn')}
                            </span>
                            <button
                              type="button"
                              role="switch"
                              aria-checked={inspiration.credit}
                              aria-label={t('Ghi nguồn cảm hứng cho {0}', displayTitle)}
                              aria-describedby={hintId}
                              disabled={inspirationBusyId === outfit.id}
                              onClick={() => void toggleInspirationCredit(outfit)}
                              className={'relative h-5 w-9 shrink-0 rounded-full transition disabled:opacity-50 ' + (inspiration.credit ? 'bg-sage-700' : 'bg-black/20 dark:bg-white/20')}
                            >
                              <span className={'absolute top-0.5 size-4 rounded-full bg-white shadow transition-all ' + (inspiration.credit ? 'left-[18px]' : 'left-0.5')} />
                            </button>
                          </span>
                          {inspirationError?.outfitId === outfit.id && (
                            <p className="w-full text-[11px] font-semibold text-red-700" role="alert">{inspirationError.message}</p>
                          )}
                        </div>
                      )
                    })()}

                  </article>
                )
              })}
              {renderedOutfits.length < matchedOutfits.length && (
                <button
                  type="button"
                  onClick={() => setVisibleLimit((current) => current + 30)}
                  className="col-span-full mx-auto rounded-full border border-black/10 bg-white px-5 py-2.5 text-xs font-bold text-ink shadow-sm transition hover:border-black/20 hover:bg-black/[0.03]"
                >{t('Hiện thêm')}{' '}{Math.min(30, matchedOutfits.length - renderedOutfits.length)}{' '}{t('bộ')}</button>
              )}
            </div>
          )}
        </div>
      </section>

      {/* Lightbox Phóng to ảnh */}
      <ImageLightbox
        open={Boolean(lightbox)}
        src={lightbox?.src ?? ''}
        alt={lightbox?.alt ?? ''}
        onClose={() => setLightbox(null)}
      />

      <ConfirmDialog
        open={pendingDelete !== null}
        title={t('Xoá bộ đồ?')}
        description={pendingDelete
          ? t('“{0}” sẽ bị xoá khỏi Bộ đồ của tôi. Hành động này không thể hoàn tác.', (pendingDelete.title ?? customizations[pendingDelete.id]?.title) || t('Bộ thử'))
            + (pollsUsing(pendingDelete.id) > 0 ? ' ' + t('{0} bình chọn của bạn đang dùng bộ đồ này cũng sẽ bị gỡ.', pollsUsing(pendingDelete.id)) : '')
          : ''}
        confirmLabel={t('Xoá bộ đồ')}
        cancelLabel={t('Giữ lại')}
        isBusy={deletingId !== null}
        onCancel={() => setPendingDelete(null)}
        onConfirm={() => {
          if (pendingDelete) void remove(pendingDelete)
        }}
      />

      {isPollOpen && social && (
        <OutfitPollDialog
          data={social}
          outfits={pollOutfits}
          act={pollAct}
          error={pollError}
          onClose={closePoll}
          onCreateOutfit={() => { closePoll(); onBack() }}
        />
      )}

      {/* Modal Chỉnh sửa bộ thử */}
      {editingOutfit && (() => {
        const custom = customizations[editingOutfit.id]
        const resolvedEditingOutfit: SavedOutfit = {
          ...editingOutfit,
          frontImageUrl: custom?.frontImageUrl || editingOutfit.frontImageUrl,
          backImageUrl: custom?.backImageUrl !== undefined ? custom.backImageUrl : editingOutfit.backImageUrl,
        }
        const outfitIndex = outfits.findIndex((o) => o.id === editingOutfit.id)
        const defaultTitle = t('Bộ thử {0}', outfitIndex !== -1 ? outfits.length - outfitIndex : '')
        const policy = social?.policies.find((item) => item.outfitId === editingOutfit.id)

        return (
          <EditOutfitModal
            outfit={resolvedEditingOutfit}
            defaultTitle={defaultTitle}
            currentTitle={(editingOutfit.title ?? custom?.title) || undefined}
            currentVisibility={policy?.visibility ?? social?.me.defaultVisibility ?? 'private'}
            currentGroupIds={policy?.groupIds ?? []}
            groups={social?.groups ?? []}
            garments={garments}
            onClose={() => setEditingOutfit(null)}
            onSave={handleSaveOutfit}
            onRemoveAngle={handleRemoveAngle}
            onDeleteOutfit={handleDeleteOutfit}
            onZoom={(src, alt) => setLightbox({ src, alt })}
            pollCount={pollsUsing(editingOutfit.id)}
          />
        )
      })()}

      {/* Modal Xem 2 góc */}
      {preview && (() => {
        const custom = customizations[preview.id]
        const previewTitle = (preview.title ?? custom?.title) || formatDate(preview.createdAt)
        const previewFront = custom?.frontImageUrl || preview.frontImageUrl
        const previewBack = custom?.backImageUrl !== undefined ? custom.backImageUrl : preview.backImageUrl

        return createPortal(
          <div
            className="fixed inset-0 z-[100] grid place-items-end bg-black/85 p-0 backdrop-blur-xl sm:place-items-center sm:p-4"
            role="presentation"
            onMouseDown={(event) => event.target === event.currentTarget && setPreview(null)}
          >
            <section
              role="dialog"
              aria-modal="true"
              aria-label={t('Xem bộ ảnh')}
              className="relative max-h-[100dvh] w-full max-w-4xl overflow-y-auto border border-white/10 bg-[#16171b] shadow-2xl sm:max-h-[92dvh] sm:rounded-[32px]"
            >
              <div className="flex items-center justify-between border-b border-white/10 px-6 py-4 text-white">
                <div className="flex items-center gap-2.5">
                  <span className="text-[10px] font-bold uppercase tracking-[0.2em] text-white/50">Atelier Preview</span>
                  <span className="text-white/20">·</span>
                  <span className="text-xs font-semibold text-white/80">{previewTitle}</span>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setEditingOutfit(preview)
                      setPreview(null)
                    }}
                    className="grid size-9 place-items-center rounded-full bg-white/10 text-white/70 transition hover:bg-white/20 hover:text-white"
                    title={t('Chỉnh sửa bộ thử')}
                    aria-label={t('Chỉnh sửa bộ thử')}
                  >
                    <Pencil size={15} />
                  </button>
                  <button
                    type="button"
                    onClick={() => setPreview(null)}
                    className="grid size-9 place-items-center rounded-full bg-white/10 text-white/70 transition hover:bg-white/20 hover:text-white"
                    aria-label={t('Đóng')}
                  >
                    <X size={18} />
                  </button>
                </div>
              </div>

              <div className={'grid gap-px bg-white/10 ' + (previewBack ? 'grid-cols-1 sm:grid-cols-2' : 'grid-cols-1 max-w-lg mx-auto')}>
                <div
                  className="group/p relative aspect-[4/5] cursor-zoom-in bg-[#111215]"
                  onClick={() => setLightbox({ src: previewFront, alt: t('{0} - Góc trước', previewTitle) })}
                >
                  <img src={previewFront} alt={t('Ảnh mặt trước phóng to')} className="h-full w-full object-contain" />
                  {previewBack && (
                    <span className="absolute left-4 top-4 rounded-full bg-white/15 px-3 py-1 text-[10px] font-bold text-white backdrop-blur-md">{t('GÓC TRƯỚC')}</span>
                  )}
                  <span className="absolute bottom-3 right-3 grid size-8 place-items-center rounded-xl bg-white/90 text-ink opacity-0 transition group-hover/p:opacity-100">
                    <Maximize2 size={13} />
                  </span>
                </div>
                {previewBack && (
                  <div
                    className="group/p relative grid aspect-[4/5] cursor-zoom-in place-items-center bg-[#111215]"
                    onClick={() => setLightbox({ src: previewBack, alt: t('{0} - Góc sau', previewTitle) })}
                  >
                    <img src={previewBack} alt={t('Ảnh mặt sau phóng to')} className="h-full w-full object-contain" />
                    <span className="absolute left-4 top-4 rounded-full bg-white/15 px-3 py-1 text-[10px] font-bold text-white backdrop-blur-md">{t('GÓC SAU')}</span>
                    <span className="absolute bottom-3 right-3 grid size-8 place-items-center rounded-xl bg-white/90 text-ink opacity-0 transition group-hover/p:opacity-100">
                      <Maximize2 size={13} />
                    </span>
                  </div>
                )}
              </div>
            </section>
          </div>,
          document.body,
        )
      })()}
    </main>
  )
}
