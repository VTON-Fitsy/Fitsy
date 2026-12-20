import {
  Check,
  Coins,
  X,
  ImagePlus,
  LoaderCircle,
  Maximize2,
  ShieldCheck,
  Shirt,
  Trash2,
  Upload,
  UserRound,
} from 'lucide-react'
import { forwardRef, useCallback, useEffect, useImperativeHandle, useRef, useState, type ChangeEvent } from 'react'
import { personApi } from '../../services/person-api'
import { PersonImageHistory } from './PersonImageHistory'
import { processPersonImage, validatePersonImage } from '../../services/person-image-processing'
import { selectedItemCount, useFittingRoomStore } from '../../store/useFittingRoomStore'
import { sampleLookImagePath } from '../../shared/sample-closet/catalog'
import { garmentCategoryLabels, type GarmentCategory, type PersonImageHistoryItem } from '../../types/fitting-room'
import type { CreditStatus } from '../../types/fitting-room'
import { ConfirmDialog } from '../../shared/components/ConfirmDialog'
import { ImageLightbox } from '../../shared/components/ImageLightbox'
import { thumbnailUrl } from '../../services/image-url'
import { t } from '../../i18n'

const categories = Object.keys(garmentCategoryLabels) as GarmentCategory[]
const MAX_PERSON_IMAGE_HISTORY = 5

type PersonPanelProps = {
  onGenerate: () => Promise<void>
  onClearResults: () => void
  onReloadResults: () => Promise<void>
  isGenerating: boolean
  creditStatus: CreditStatus | null
  onOpenPlans: () => void
}

export type PersonPanelHandle = {
  chooseImage: () => void
}

export const PersonPanel = forwardRef<PersonPanelHandle, PersonPanelProps>(function PersonPanel(
  { onGenerate, onClearResults, onReloadResults, isGenerating, creditStatus, onOpenPlans },
  ref,
) {
  const [history, setHistory] = useState<PersonImageHistoryItem[]>([])
  const [historyBusyId, setHistoryBusyId] = useState<string | null>(null)
  const [pendingHistoryDelete, setPendingHistoryDelete] = useState<PersonImageHistoryItem | null>(null)
  const inputRef = useRef<HTMLInputElement>(null)
  const [isProcessing, setIsProcessing] = useState(false)
  const [isDeleting, setIsDeleting] = useState(false)
  const [isDeleteConfirmOpen, setIsDeleteConfirmOpen] = useState(false)
  const [processingLabel, setProcessingLabel] = useState(t('Đang xử lý ảnh…'))
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const [isPreviewOpen, setIsPreviewOpen] = useState(false)
  const garments = useFittingRoomStore((state) => state.garments)
  const outfit = useFittingRoomStore((state) => state.outfit)
  const selectionLimit = useFittingRoomStore((state) => state.selectionLimit)
  const personImage = useFittingRoomStore((state) => state.personImage)
  const privacyConsent = useFittingRoomStore((state) => state.privacyConsent)
  const preservePoseFront = useFittingRoomStore((state) => state.preservePoseFront)
  const preservePoseBack = useFittingRoomStore((state) => state.preservePoseBack)
  const setPersonImage = useFittingRoomStore((state) => state.setPersonImage)
  const setPrivacyConsent = useFittingRoomStore((state) => state.setPrivacyConsent)
  const setPreservePoseFront = useFittingRoomStore((state) => state.setPreservePoseFront)
  const setPreservePoseBack = useFittingRoomStore((state) => state.setPreservePoseBack)
  const clearUserData = useFittingRoomStore((state) => state.clearUserData)
  const kocTray = useFittingRoomStore((state) => state.kocTray)
  const kocSelected = useFittingRoomStore((state) => state.kocSelected)
  const kocItems = kocTray ? kocTray.items.filter((item) => kocSelected.includes(item.position)) : []
  const sampleLook = useFittingRoomStore((state) => state.sampleLook)
  const selectedCount = selectedItemCount({ outfit, kocSelected, sampleLook })
  const hasCredits = creditStatus === null || creditStatus.unlimited || (creditStatus.remaining ?? 0) > 0
  const canGenerate = Boolean(personImage && privacyConsent && selectedCount > 0 && hasCredits)

  useImperativeHandle(ref, () => ({
    chooseImage: () => inputRef.current?.click(),
  }), [])

  const refreshHistory = useCallback(async () => {
    try {
      setHistory(await personApi.listHistory())
    } catch {
      // Lịch sử chỉ là tiện ích: không tải được thì ẩn đi, không chặn việc thử đồ.
      setHistory([])
    }
  }, [])

  // Tải lại mỗi khi ảnh đang dùng đổi (tải ảnh mới, chọn lại ảnh cũ, gỡ ảnh).
  useEffect(() => {
    void refreshHistory()
  }, [personImage?.imageUrl, refreshHistory])

  const selectFromHistory = async (item: PersonImageHistoryItem) => {
    setHistoryBusyId(item.id)
    setError(null)
    setNotice(null)
    try {
      const saved = await personApi.activate(item.id)
      setPersonImage(saved)
      await onReloadResults()
      setNotice(item.hasResults ? t('Đã dùng lại ảnh này. Kết quả thử đồ trước đó của ảnh đã hiện lại.') : t('Đã dùng lại ảnh này.'))
    } catch (selectError) {
      setError(selectError instanceof Error ? selectError.message : t('Không thể dùng lại ảnh này.'))
    } finally {
      setHistoryBusyId(null)
    }
  }

  const deleteFromHistory = async () => {
    const item = pendingHistoryDelete
    if (!item) return
    setHistoryBusyId(item.id)
    setError(null)
    try {
      setHistory(await personApi.deleteFromHistory(item.id))
      setNotice(t('Đã xoá ảnh khỏi lịch sử.'))
    } catch (deleteError) {
      setError(deleteError instanceof Error ? deleteError.message : t('Không thể xoá ảnh.'))
    } finally {
      setHistoryBusyId(null)
      setPendingHistoryDelete(null)
    }
  }

  const uploadPersonImage = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0] ?? null
    event.target.value = ''
    if (!file) return
    const validationError = validatePersonImage(file)
    if (validationError) {
      setError(validationError)
      return
    }

    setError(null)
    setNotice(null)
    setIsProcessing(true)
    setProcessingLabel(t('Đang resize ảnh…'))
    try {
      const processed = await processPersonImage(file)
      setProcessingLabel(t('Đang tải ảnh lên…'))
      const saved = await personApi.upload(processed)
      setPersonImage(saved)
      onClearResults()
      setNotice(t('Ảnh đã sẵn sàng để thử đồ.'))
    } catch (uploadError) {
      setError(uploadError instanceof Error ? uploadError.message : t('Không thể xử lý ảnh.'))
    } finally {
      setIsProcessing(false)
      setProcessingLabel(t('Đang xử lý ảnh…'))
    }
  }

  const deletePersonImage = async () => {
    setIsDeleting(true)
    setError(null)
    try {
      await personApi.deletePersonImage()
      clearUserData()
      setNotice(t('Đã gỡ ảnh toàn thân. Các outfit và kết quả đã tạo vẫn được giữ lại.'))
    } catch (deleteError) {
      setError(deleteError instanceof Error ? deleteError.message : t('Không thể xoá dữ liệu.'))
    } finally {
      setIsDeleting(false)
      setIsDeleteConfirmOpen(false)
    }
  }

  return (
    <aside id="fitting-setup" className="flex min-h-0 scroll-mt-24 flex-col overflow-hidden rounded-[28px] border border-black/[0.06] bg-panel/85 shadow-[0_16px_42px_rgba(23,33,29,0.06)] backdrop-blur-md lg:h-full">
      <div className="border-b border-black/[0.05] px-6 pb-4 pt-5">
        <div className="mb-1 flex items-center justify-between">
          <div className="flex items-center gap-2 text-ink">
            <span className="grid size-7 place-items-center rounded-lg bg-black/[0.04] text-ink/75">
              <UserRound size={15} aria-hidden="true" />
            </span>
            <h2 className="font-display text-base font-bold">{t('Ảnh của bạn')}</h2>
          </div>
        </div>
        {/* Hướng dẫn chụp ảnh: mở sẵn khi chưa có ảnh, gọn lại khi đã có (tham khảo danh sách yêu cầu ảnh của Google Try-On). */}
        <details open={!personImage} className="group/guide mt-1 text-xs leading-5 text-ink/65">
          <summary className="flex min-h-[32px] cursor-pointer list-none items-center gap-1 font-semibold text-ink/70 hover:text-ink">
            {t('Cách chọn ảnh cho kết quả đẹp')}
            <span aria-hidden="true" className="transition group-open/guide:rotate-180">▾</span>
          </summary>
          <div className="mt-1.5 grid gap-x-4 gap-y-1 sm:grid-cols-2">
            <ul className="space-y-1" aria-label={t('Nên')}>
              {[t('Thấy cả người, từ đầu tới chân'), t('Đứng thẳng, hai tay để ngoài'), t('Đủ sáng, nền gọn'), t('Mặc đồ vừa người, chỉ có một mình bạn')].map((tip) => (
                <li key={tip} className="flex items-start gap-1.5"><Check size={13} className="mt-1 shrink-0 text-emerald-700" aria-hidden="true" />{tip}</li>
              ))}
            </ul>
            <ul className="space-y-1" aria-label={t('Tránh')}>
              {[t('Ngồi, cúi hoặc bị cắt chân'), t('Chụp quá gần hoặc quá xa'), t('Đồ quá rộng che dáng'), t('Ảnh có người khác hoặc trẻ em')].map((tip) => (
                <li key={tip} className="flex items-start gap-1.5"><X size={13} className="mt-1 shrink-0 text-red-600" aria-hidden="true" />{tip}</li>
              ))}
            </ul>
          </div>
        </details>
      </div>

      <div className="flex-1 overflow-y-auto">
        <div className="p-5">
          <input ref={inputRef} type="file" accept="image/jpeg,image/png,image/webp" className="sr-only" onChange={(event) => void uploadPersonImage(event)} />
          {personImage ? (
            <div className="group relative overflow-hidden rounded-[24px] border border-black/[0.08] bg-[#eae7de]/80 shadow-xs dark:bg-[#191d1b]">
              <span className="viewfinder-corner-tl" />
              <span className="viewfinder-corner-tr" />
              <span className="viewfinder-corner-bl" />
              <span className="viewfinder-corner-br" />

              <button type="button" onClick={() => setIsPreviewOpen(true)} className="group/btn block w-full cursor-zoom-in focus-visible:outline-none" aria-label={t('Phóng to')}>
                <img src={personImage.imageUrl} alt={t('Ảnh toàn thân')} className="aspect-[4/5] w-full object-contain transition-transform duration-300 group-hover/btn:scale-[1.01]" />
                <span className="absolute right-3.5 top-3.5 grid size-8 place-items-center rounded-xl bg-white/90 text-ink/70 opacity-80 shadow-xs backdrop-blur-md transition group-hover/btn:opacity-100 group-hover/btn:scale-105" aria-hidden="true"><Maximize2 size={14} /></span>
              </button>
              {isProcessing && <div className="absolute inset-0 z-10 grid place-items-center bg-[#16171b]/60 px-4 text-center text-white backdrop-blur-sm"><div><LoaderCircle size={24} className="mx-auto mb-2 animate-spin text-white" /><p className="text-xs font-bold">{processingLabel}</p></div></div>}

              <div className="absolute inset-x-3.5 bottom-3.5 flex gap-2">
                <button type="button" onClick={() => inputRef.current?.click()} disabled={isProcessing || isDeleting} className="flex flex-1 items-center justify-center gap-1.5 rounded-full border border-black/[0.06] bg-white/95 px-3.5 py-2 text-xs font-bold text-ink shadow-xs backdrop-blur-md transition hover:bg-white hover:shadow-sm">
                  <Upload size={13} />{' '}{t('Đổi ảnh')}</button>
                <button type="button" onClick={() => setIsDeleteConfirmOpen(true)} disabled={isDeleting} className="grid size-9 place-items-center rounded-full border border-black/[0.06] bg-white/95 text-red-600 shadow-xs backdrop-blur-md transition hover:bg-red-50" aria-label={t('Gỡ ảnh toàn thân')}>
                  {isDeleting ? <LoaderCircle size={14} className="animate-spin" /> : <Trash2 size={14} />}
                </button>
              </div>
              <span className="absolute left-3.5 top-3.5 rounded-full border border-white/20 bg-black/60 px-2.5 py-0.5 font-mono text-[8.5px] font-bold text-white shadow-xs backdrop-blur-md">{personImage.width} × {personImage.height}</span>
            </div>
          ) : (
            <button type="button" onClick={() => inputRef.current?.click()} disabled={isProcessing} className="group relative grid aspect-[4/5] w-full place-items-center overflow-hidden rounded-[24px] border-2 border-dashed border-black/15 bg-black/[0.02] p-6 transition hover:border-black/30 hover:bg-black/[0.035] disabled:cursor-wait">
              <div className="text-center">
                <span className="mx-auto mb-3 grid size-13 place-items-center rounded-2xl border border-black/[0.08] bg-white text-ink shadow-xs transition-transform duration-300 group-hover:scale-110">
                  {isProcessing ? <LoaderCircle size={22} className="animate-spin text-ink" /> : <ImagePlus size={22} className="text-ink/65" />}
                </span>
                <p className="text-sm font-bold text-ink">{isProcessing ? processingLabel : t('Tải ảnh toàn thân')}</p>

              </div>
            </button>
          )}

          <PersonImageHistory
            items={history}
            max={MAX_PERSON_IMAGE_HISTORY}
            busyId={historyBusyId}
            disabled={Boolean(historyBusyId) || isProcessing || isDeleting || isGenerating}
            onSelect={(item) => void selectFromHistory(item)}
            onDelete={setPendingHistoryDelete}
          />

          {error && <div className="mt-3.5 rounded-2xl border border-red-200 bg-red-50/80 px-3.5 py-2.5 text-xs leading-5 text-red-700" role="alert">{error}</div>}
          {notice && <div className="mt-3.5 rounded-2xl border border-sage-200 bg-sage-50/80 px-3.5 py-2.5 text-xs leading-5 text-sage-800" role="status">{notice}</div>}
        </div>

        <details className="mx-5 border-t border-black/[0.05] pt-4">
          <summary className="mb-3 flex cursor-pointer list-none items-center justify-between">
            <div className="flex items-center gap-2 text-xs font-bold text-ink">
              <Shirt size={14} className="text-ink/50" />{' '}{t('Bộ đồ đã chọn')}</div>
            <span className={'rounded-full px-2 py-0.5 font-mono text-[10px] font-bold ' + (selectedCount > selectionLimit ? 'bg-red-50 text-red-700' : 'bg-black/[0.05] text-ink')}>
              {selectedCount}/{selectionLimit}
            </span>
          </summary>
          <div className="space-y-1.5">
            {sampleLook && (
              <div className="flex h-11 items-center gap-2.5 rounded-2xl border border-sage-200 bg-white/70 px-2.5 transition-all dark:border-sage-400/25">
                <img src={sampleLookImagePath(sampleLook)} alt="" loading="lazy" decoding="async" className="size-8 rounded-xl bg-[#f4f2ec] object-contain p-0.5 dark:bg-white/[0.08]" />
                <span className="min-w-0 flex-1 truncate text-xs font-bold text-ink">{t('Bộ phối sẵn')}</span>
                <span className="shrink-0 rounded-full bg-sage-100 px-1.5 py-0.5 text-[9px] font-bold text-sage-800">{t('Từ Tủ đồ mẫu')}</span>
              </div>
            )}
            {!sampleLook && categories.map((category) => {
              if (category === 'accessories') {
                if (outfit.accessories.length === 0) {
                  return (
                    <div key="accessories-empty" className="flex h-11 items-center gap-2.5 rounded-2xl border border-black/[0.04] bg-white/70 px-2.5 transition-all">
                      <span className="grid size-7 place-items-center rounded-xl border border-dashed border-black/15 text-[10px] font-bold text-ink/25">+</span>
                      <span className="text-xs font-medium text-ink/35">{garmentCategoryLabels.accessories}</span>
                      <span className="ml-auto text-[9.5px] font-mono text-ink/25">{t('Trống')}</span>
                    </div>
                  )
                }
                return outfit.accessories.map((accId) => {
                  const garment = garments.find((item) => item.id === accId)
                  if (!garment) return null
                  return (
                    <div key={garment.id} className="flex h-11 items-center gap-2.5 rounded-2xl border border-black/[0.04] bg-white/70 px-2.5 transition-all">
                      <img src={thumbnailUrl(garment.frontProcessedUrl, 160)} alt="" loading="lazy" decoding="async" className="size-8 rounded-xl bg-[#f4f2ec] object-contain p-0.5 dark:bg-white/[0.08]" />
                      <span className="min-w-0 flex-1 truncate text-xs font-bold text-ink">{garment.name}</span>
                      <span className="grid size-5 place-items-center rounded-full bg-emerald-100 text-emerald-700">
                        <Check size={11} strokeWidth={3} />
                      </span>
                    </div>
                  )
                })
              }
              const garment = garments.find((item) => item.id === outfit[category])
              return (
                <div key={category} className="flex h-11 items-center gap-2.5 rounded-2xl border border-black/[0.04] bg-white/70 px-2.5 transition-all">
                  {garment ? (
                    <>
                      <img src={thumbnailUrl(garment.frontProcessedUrl, 160)} alt="" loading="lazy" decoding="async" className="size-8 rounded-xl bg-[#f4f2ec] object-contain p-0.5 dark:bg-white/[0.08]" />
                      <span className="min-w-0 flex-1 truncate text-xs font-bold text-ink">{garment.name}</span>
                      <span className="grid size-5 place-items-center rounded-full bg-emerald-100 text-emerald-700">
                        <Check size={11} strokeWidth={3} />
                      </span>
                    </>
                  ) : (
                    <>
                      <span className="grid size-7 place-items-center rounded-xl border border-dashed border-black/15 text-[10px] font-bold text-ink/25">+</span>
                      <span className="text-xs font-medium text-ink/35">{garmentCategoryLabels[category]}</span>
                      <span className="ml-auto text-[9.5px] font-mono text-ink/25">{t('Trống')}</span>
                    </>
                  )}
                </div>
              )
            })}
            {kocItems.map((item) => (
              <div key={`koc-${item.position}`} className="flex h-11 items-center gap-2.5 rounded-2xl border border-amber-200 bg-white/70 px-2.5 transition-all dark:border-amber-400/25">
                <img src={item.product.imageUrl} alt="" loading="lazy" decoding="async" referrerPolicy="no-referrer" className="size-8 rounded-xl bg-[#f4f2ec] object-contain p-0.5 dark:bg-white/[0.08]" />
                <span className="min-w-0 flex-1 truncate text-xs font-bold text-ink">{item.label}</span>
                <span className="shrink-0 rounded-full bg-amber-100 px-1.5 py-0.5 text-[9px] font-bold text-amber-800">{t('Từ bài KOC')}</span>
              </div>
            ))}
          </div>
        </details>

        <details className="mx-5 mt-3 rounded-2xl border border-black/[0.06] bg-black/[0.025]">
          <summary className="cursor-pointer list-none px-4 py-3 text-xs font-bold text-ink/65">{t('Tùy chọn ảnh')}</summary>
          <div className="flex items-center justify-between border-t border-black/[0.05] px-4 py-3">
            <label className="flex cursor-pointer select-none items-center gap-2 text-xs font-semibold text-ink">
              <input
                type="checkbox"
                checked={preservePoseFront}
                onChange={(event) => setPreservePoseFront(event.target.checked)}
                className="size-4 rounded border-black/20 text-ink focus:ring-ink"
              />
              <span>{t('Giữ dáng trước')}</span>
            </label>
            <div className="h-4 w-px bg-black/10" />
            <label className="flex cursor-pointer select-none items-center gap-2 text-xs font-semibold text-ink">
              <input
                type="checkbox"
                checked={preservePoseBack}
                onChange={(event) => setPreservePoseBack(event.target.checked)}
                className="size-4 rounded border-black/20 text-ink focus:ring-ink"
              />
              <span>{t('Giữ dáng sau')}</span>
            </label>
          </div>
        </details>

        <div className="mx-5 mt-3 rounded-2xl border border-black/[0.06] bg-black/[0.025] p-3.5">
          <div className="mb-1.5 flex items-center gap-2 text-xs font-bold text-ink"><ShieldCheck size={14} className="text-ink/60" />{' '}{t('Xác nhận sử dụng ảnh')}</div>
          <label className={'flex items-start gap-2.5 text-[11px] leading-5 ' + (personImage ? 'cursor-pointer text-ink/75' : 'cursor-not-allowed text-ink/35')}>
            <input
              type="checkbox"
              checked={privacyConsent}
              onChange={(event) => setPrivacyConsent(event.target.checked)}
              disabled={!personImage}
              className="mt-1 size-4 rounded border-black/20 text-ink focus:ring-ink"
            />
            <span>{t('Tôi xác nhận đây là ảnh của mình và đồng ý gửi ảnh tới dịch vụ AI để tạo kết quả thử đồ.')}</span>
          </label>
          <ul className="mt-2 space-y-0.5 pl-6 text-xs leading-5 text-ink/60">
            <li>{t('Ảnh chỉ dùng để tạo ảnh thử đồ cho bạn, không công khai.')}</li>
            <li>{t('Bạn gỡ ảnh bất cứ lúc nào bằng nút thùng rác.')}</li>
            <li>{t('Ảnh tạo ra là mô phỏng, không thay cho bảng size.')}</li>
          </ul>
          <a href="/chinh-sach-quyen-rieng-tu" target="_blank" rel="noreferrer" className="mt-1.5 inline-block pl-6 text-xs font-semibold text-ink/70 underline underline-offset-2 hover:text-ink">{t('Xem chính sách quyền riêng tư')}</a>
        </div>
      </div>

      <div id="generate-try-on" className="scroll-mt-28 border-t border-black/[0.05] bg-white/50 p-5 backdrop-blur-sm">
        {creditStatus && !creditStatus.unlimited && creditStatus.remaining === 0 && (
          <div className="mb-3 rounded-2xl border border-amber-200 bg-amber-50 p-3 text-amber-900">
            <div className="flex items-start gap-2.5"><Coins size={16} className="mt-0.5 shrink-0"/><div><p className="text-xs font-bold">{t('Bạn đã dùng hết lượt tạo ảnh')}</p><p className="mt-1 text-[10px] leading-4 text-amber-800/75">{t('Đăng ký thêm để tiếp tục tạo ảnh và mở rộng kho lưu trữ.')}</p></div></div>
            <button type="button" onClick={onOpenPlans} className="mt-3 w-full rounded-xl bg-amber-900 px-3 py-2 text-xs font-bold text-white transition hover:bg-black">{t('Xem các gói đăng ký')}</button>
          </div>
        )}
        <button
          type="button"
          disabled={!canGenerate || isGenerating}
          onClick={() => void onGenerate()}
          className={
            'relative overflow-hidden group flex w-full items-center justify-center gap-2.5 rounded-2xl py-3.5 px-5 text-sm font-bold text-white transition-all duration-300 ' +
            (canGenerate && !isGenerating
              ? 'bg-gradient-to-r from-[#16171b] via-[#252831] to-[#16171b] shadow-[0_12px_28px_rgba(22,23,27,0.28)] hover:-translate-y-0.5 hover:shadow-[0_16px_36px_rgba(22,23,27,0.38)] active:translate-y-0'
              : 'bg-black/25 text-white/50 cursor-not-allowed shadow-none')
          }
        >
          {canGenerate && !isGenerating && (
            <span className="pointer-events-none absolute inset-0 -translate-x-full bg-gradient-to-r from-transparent via-white/15 to-transparent animate-shimmer-slow" />
          )}
          {isGenerating && (
            <LoaderCircle size={18} className="animate-spin text-white" />
          )}
          <span className="tracking-wide">
            {isGenerating ? t('Đang tạo ảnh…') : t('Tạo ảnh thử đồ')}
          </span>
        </button>
        {/* Minh bạch lượt: luôn cho biết lần bấm này trừ bao nhiêu và còn lại bao nhiêu. */}
        {creditStatus && !creditStatus.unlimited && (creditStatus.remaining ?? 0) > 0 && (
          <p className="mt-2 flex items-center justify-center gap-1.5 text-xs font-semibold text-ink/65" data-testid="try-on-credit-cost">
            <Coins size={13} aria-hidden="true" />{t('Trừ 1 lượt · còn {0} lượt', creditStatus.remaining ?? 0)}
          </p>
        )}
        <p className="mt-1.5 text-center text-xs leading-5 text-ink/55 font-medium">
          {!hasCredits ? t('Cần đăng ký thêm để tiếp tục tạo ảnh.') : !personImage ? t('Cần tải ảnh toàn thân trước.') : !privacyConsent ? t('Cần tích chọn xác nhận quyền riêng tư.') : selectedCount === 0 ? t('Cần chọn ít nhất 1 món đồ trong tủ đồ.') : ''}
        </p>
      </div>

      {personImage && (
        <ImageLightbox
          open={isPreviewOpen}
          src={personImage.imageUrl}
          alt={t('Phóng to')}
          onClose={() => setIsPreviewOpen(false)}
        />
      )}

      <ConfirmDialog
        open={isDeleteConfirmOpen}
        title={t('Gỡ ảnh toàn thân?')}
        description={t('Chỉ ảnh bạn đã tải lên bị gỡ. Các outfit và kết quả thử đồ đã tạo vẫn được giữ lại.')}
        confirmLabel={t('Gỡ ảnh')}
        cancelLabel={t('Giữ lại')}
        isBusy={isDeleting}
        onCancel={() => setIsDeleteConfirmOpen(false)}
        onConfirm={() => void deletePersonImage()}
      />

      <ConfirmDialog
        open={Boolean(pendingHistoryDelete)}
        title={t('Xoá ảnh khỏi lịch sử?')}
        description={t('Ảnh toàn thân này sẽ bị xoá. Outfit đã lưu từ ảnh này vẫn được giữ trong Bộ đồ của tôi.')}
        confirmLabel={t('Xoá ảnh')}
        cancelLabel={t('Giữ lại')}
        isBusy={Boolean(historyBusyId)}
        onCancel={() => setPendingHistoryDelete(null)}
        onConfirm={() => void deleteFromHistory()}
      />
    </aside>
  )
})
