import { Check, CheckCircle2, Loader2, Minus, Plus } from 'lucide-react'
import { useCallback, useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { ExtractReadInterrupted, garmentApi, type AiExtractResponse } from '../../services/garment-api'
import { useObjectUrl } from '../../shared/hooks/useObjectUrl'
import { garmentCategoryLabels, type Garment, type GarmentCategory } from '../../types/fitting-room'
import { appLanguage, t } from '../../i18n'
import { intakeCopy, extractPhotoCopy } from '../../shared/wardrobe/intake-copy'
import { collectWardrobePhotos, wardrobePhotoBatchLimit } from '../../shared/wardrobe/photo-intake'
import { validateGarmentImage } from '../../services/background-removal'
import { GarmentCatalogFields } from './GarmentCatalogFields'
import { GarmentPreviewLightbox } from './upload-garment/GarmentPreviewLightbox'
import { PhotoBox } from './upload-garment/PhotoBox'
import { ExtractCreditsLine, useExtractCredits } from './upload-garment/useExtractCredits'
import { outfitExtractDraftKey, readDraft, writeDraft, type DraftExtractedItem } from './upload-garment/photo-drafts'
import { GarmentCategoryPicker } from './upload-garment/GarmentCategoryPicker'
import { saveExtractedItems } from './upload-garment/save-extracted'

type OutfitExtractFormProps = {
  /** Đã thêm xong các món vào tủ. */
  onSaved: (garments: Garment[]) => void
  /** Mọi món đã chọn đều vào tủ: khung về trạng thái ban đầu. Còn món lỗi thì không gọi. */
  onDone: (count: number) => void
  /** Ảnh mang từ khung thêm từng món sang. */
  initialPhoto?: File | null
  /** Chuyển sang thêm từng món theo loại, mang theo ảnh đang chọn. */
  onPickCategory: (category: GarmentCategory, photo: File | null) => void
  /** Số món tối đa còn lưu được trong tủ theo gói. */
  remainingSlots: number
  /** Số món tối đa AI tách từ một ảnh theo gói; 0 = gói không có. */
  planLimit: number
  /** Khoá bản nháp theo người dùng; thiếu thì không giữ trạng thái khi đóng/tải lại. */
  userId?: string
}

type FailedItem = { name: string; reason: 'moderated' | 'failed' | 'not_detected' | 'download' }

/** Trạng thái giữ lại khi đóng cửa sổ hay tải lại trang, tới khi người dùng thêm vào tủ hoặc bỏ. */
type OutfitDraft = {
  file: File | null
  pending?: File[]
  crop?: boolean
  count: number | null
  jobId: string | null
  /** null = chưa có kết quả; mảng (kể cả rỗng) = đã tách xong, chờ xác nhận. */
  items: DraftExtractedItem[] | null
  failed: FailedItem[]
}

type ResultCard = DraftExtractedItem & { previewUrl: string }

const EMPTY_DRAFT: OutfitDraft = { file: null, count: null, jobId: null, items: null, failed: [] }

const fetchStudioImage = async (url: string): Promise<Blob> => {
  const response = await fetch(url + (url.includes('?') ? '&proxy=1' : '?proxy=1'))
  if (!response.ok) throw new Error(`studio image HTTP ${response.status}`)
  const blob = await response.blob()
  if (!blob.type.startsWith('image/')) throw new Error('studio image is not an image')
  return blob
}

/**
 * Thêm tất cả các món có trong 1 ảnh: ảnh bộ đang mặc, đồ trải phẳng hay cả tủ đồ; AI nhận ra từng món (áo, quần, giày,
 * phụ kiện…) và tạo ảnh sản phẩm. Các món tách được nằm lại trong hộp chờ người dùng chọn, sửa rồi thêm vào tủ.
 * Toàn bộ trạng thái (ảnh, lượt đang tách, kết quả) được giữ khi đóng cửa sổ hay tải lại trang.
 */
export function OutfitExtractForm({ onSaved, onDone, initialPhoto = null, onPickCategory, remainingSlots, planLimit, userId }: OutfitExtractFormProps) {
  const draftKey = userId && typeof indexedDB !== 'undefined' ? outfitExtractDraftKey(userId) : null
  const [draftLoaded, setDraftLoaded] = useState(!draftKey)
  const [file, setFile] = useState<File | null>(null)
  const [pending, setPending] = useState<File[]>([])
  const [storageFailed, setStorageFailed] = useState(false)
  const photoCopy = intakeCopy[appLanguage()]
  const extractCopy = extractPhotoCopy[appLanguage()]
  const [jobId, setJobId] = useState<string | null>(null)
  const [cards, setCards] = useState<ResultCard[] | null>(null)
  const [failed, setFailed] = useState<FailedItem[]>([])
  const [isStarting, setIsStarting] = useState(false)
  const [isSaving, setIsSaving] = useState(false)
  const [zoomId, setZoomId] = useState<string | null>(null)
  useEffect(() => {
    if (!zoomId) return
    const onKey = (event: KeyboardEvent) => { if (event.key === 'Escape') setZoomId(null) }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [zoomId])
  const [error, setError] = useState<string | null>(null)
  const previewUrl = useObjectUrl(file)
  const { credits, noCredits, refresh: refreshCredits } = useExtractCredits()
  const maxItems = Math.max(0, Math.min(planLimit, remainingSlots, credits && !credits.unlimited ? credits.remaining ?? 0 : planLimit))
  const notInPlan = planLimit <= 0
  // Số món muốn tách; null = mặc định lấy hết hạn mức. AI chỉ nhận diện và tạo chừng ấy món nổi bật nhất.
  const [chosenCount, setChosenCount] = useState<number | null>(null)
  // Chữ đang gõ trong ô số (cho phép xoá trống tạm thời); rời ô thì về số hợp lệ.
  const [countDraft, setCountDraft] = useState<string | null>(null)
  const count = Math.max(1, Math.min(chosenCount ?? maxItems, maxItems))
  const [crop, setCrop] = useState(false)
  const [interrupted, setInterrupted] = useState(false)
  const isExtracting = isStarting || Boolean(jobId)
  const result = cards !== null
  const selected = cards?.filter((card) => card.selected) ?? []

  // Ghi bản nháp: ảnh/lượt/kết quả ghi ngay, sửa tên thì gộp lại ghi sau 300ms.
  const latest = useRef<OutfitDraft>(EMPTY_DRAFT)
  latest.current = {
    file,
    pending,
    crop,
    count: chosenCount,
    jobId,
    items: cards?.map(({ previewUrl: _previewUrl, ...item }) => item) ?? null,
    failed,
  }
  const writeChain = useRef<Promise<void>>(Promise.resolve())
  const persist = useCallback(() => {
    if (!draftKey) return writeChain.current
    const draft = latest.current
    const empty = !draft.file && !draft.jobId && draft.items === null
    writeChain.current = writeChain.current.then(() => writeDraft(draftKey, empty ? null : draft)).catch(() => setStorageFailed(true))
    return writeChain.current
  }, [draftKey])
  const persistTimer = useRef<number | null>(null)
  const persistSoon = useCallback(() => {
    if (persistTimer.current !== null) window.clearTimeout(persistTimer.current)
    persistTimer.current = window.setTimeout(() => { persistTimer.current = null; void persist() }, 300)
  }, [persist])
  const flush = useCallback(() => {
    if (persistTimer.current !== null) {
      window.clearTimeout(persistTimer.current)
      persistTimer.current = null
      return persist()
    }
    return writeChain.current
  }, [persist])

  // Chờ lượt tách ở máy chủ; đóng cửa sổ thì chỉ dừng chờ (mã lượt vẫn trong bản nháp).
  const waitAbort = useRef<AbortController | null>(null)
  const waitingFor = useRef<string | null>(null)
  const previews = useRef(new Set<string>())
  const replaceCards = useCallback((next: ResultCard[] | null) => {
    const kept = new Set(next?.map(card => card.previewUrl))
    for (const url of previews.current) if (!kept.has(url)) URL.revokeObjectURL(url)
    previews.current = kept
    setCards(next)
  }, [])

  const awaitJob = useCallback(async (id: string) => {
    setInterrupted(false)
    waitingFor.current = id
    const controller = new AbortController()
    waitAbort.current = controller
    let response: AiExtractResponse
    try {
      response = await garmentApi.waitAiExtract(id, { signal: controller.signal, expectedUserId: userId })
    } catch (waitError) {
      if (controller.signal.aborted) return
      if (waitError instanceof ExtractReadInterrupted) {
        setInterrupted(true)
        return
      }
      setJobId(null)
      setError(waitError instanceof Error ? waitError.message : t('Không thể tách đồ từ ảnh này.'))
      return
    }
    // Tải ảnh studio về máy ngay để kết quả còn nguyên khi tải lại trang (ảnh tạm trên máy chủ có hạn).
    const downloaded = await Promise.allSettled(response.items.map(async (item) => ({ item, blob: await fetchStudioImage(item.studioImageUrl) })))
    if (controller.signal.aborted) return
    const next: ResultCard[] = []
    const lost: FailedItem[] = []
    downloaded.forEach((outcome, index) => {
      if (outcome.status === 'fulfilled') {
        const { item, blob } = outcome.value
        next.push({
          id: item.id, category: item.category, name: item.name, description: item.description,
          itemType: item.attributes?.itemType ?? null, tags: item.attributes?.tags ?? [],
          attributes: item.attributes, names: item.names, blob, selected: true, previewUrl: URL.createObjectURL(blob),
        })
      } else {
        lost.push({ name: response.items[index]!.name, reason: 'download' })
      }
    })
    replaceCards(next)
    setFailed([...(response.failed ?? []), ...lost])
    setJobId(null)
    refreshCredits()
  }, [refreshCredits, replaceCards, userId])

  useEffect(() => {
    if (!draftKey) return
    let active = true
    void readDraft<OutfitDraft>(draftKey).then((draft) => {
      if (!active || !draft) return
      setFile(draft.file)
      setPending(draft.pending ?? [])
      setCrop(Boolean(draft.crop))
      setChosenCount(draft.count)
      setFailed(draft.failed ?? [])
      if (draft.items) replaceCards(draft.items.map((item) => ({ ...item, previewUrl: URL.createObjectURL(item.blob) })))
      setJobId(draft.jobId)
    }).catch(() => { if (active) setStorageFailed(true) }).finally(() => { if (active) setDraftLoaded(true) })
    return () => { active = false }
  }, [draftKey, replaceCards])

  // Mở lại khi còn lượt đang tách: chờ tiếp.
  useEffect(() => {
    if (!draftLoaded || !jobId || waitingFor.current === jobId) return
    void awaitJob(jobId)
  }, [awaitJob, draftLoaded, jobId])

  // Đổi ảnh, lượt hay danh sách món thì ghi ngay; sửa tên/loại/chọn món ghi trễ qua persistSoon.
  const cardIds = cards?.map((card) => card.id).join('|') ?? null
  useEffect(() => { if (draftLoaded) void persist() }, [draftLoaded, persist, file, pending, crop, jobId, cardIds, failed, chosenCount])

  useEffect(() => () => {
    waitAbort.current?.abort()
    waitingFor.current = null
    for (const url of previews.current) URL.revokeObjectURL(url)
    previews.current.clear()
    void flush()
  }, [flush])

  const acceptFiles = (files: File[]) => {
    const occupied = pending.length + (file ? 1 : 0)
    const { accepted, rejected, overflow } = collectWardrobePhotos(files, occupied, photo => !validateGarmentImage(photo))
    setError([rejected ? photoCopy.rejected(rejected) : '', overflow ? photoCopy.limit(wardrobePhotoBatchLimit) : ''].filter(Boolean).join(' ') || null)
    if (!accepted.length) return
    if (!file) setFile(accepted.shift()!)
    if (accepted.length) setPending(current => [...current, ...accepted])
  }

  // Ảnh mang từ cột "Thêm món": không đè lên lượt đang tách hay kết quả chưa lưu.
  const initialHandled = useRef(false)
  useEffect(() => {
    if (!draftLoaded || initialHandled.current) return
    initialHandled.current = true
    if (!initialPhoto) return
    if (jobId || cards) setError(t('Lượt tách trước chưa xong. Thêm vào tủ hoặc bỏ kết quả rồi chọn lại ảnh mới.'))
    else acceptFiles([initialPhoto])
  // eslint-disable-next-line react-hooks/exhaustive-deps -- chỉ nhận ảnh một lần, ngay sau khi đọc xong bản nháp
  }, [draftLoaded])

  /** Xoá bản nháp ngay, bỏ lần ghi đang hẹn. */
  const discardDraft = () => {
    if (persistTimer.current !== null) window.clearTimeout(persistTimer.current)
    persistTimer.current = null
    if (draftKey) writeChain.current = writeChain.current.then(() => writeDraft(draftKey, null)).catch(() => undefined)
    return writeChain.current
  }

  const pickCategory = (category: GarmentCategory) => {
    void discardDraft().then(() => onPickCategory(category, file))
  }

  // Chỉ nhận ảnh dán khi đã đọc xong bản nháp và người dùng đang chọn ảnh.
  useEffect(() => {
    const onPaste = (event: ClipboardEvent) => {
      if (!draftLoaded || !maxItems || isExtracting || result || document.querySelector('[aria-modal="true"]')) return
      const images = Array.from(event.clipboardData?.files ?? []).filter(item => item.type.startsWith('image/'))
      if (!images.length) {
        for (const item of Array.from(event.clipboardData?.items ?? [])) {
          const photo = item.kind === 'file' && item.type.startsWith('image/') ? item.getAsFile() : null
          if (photo) images.push(photo)
        }
      }
      if (!images.length) return
      event.preventDefault()
      acceptFiles(images)
    }
    window.addEventListener('paste', onPaste)
    return () => window.removeEventListener('paste', onPaste)
  })

  const extract = async () => {
    if (!file || isExtracting || maxItems === 0 || noCredits) return
    setIsStarting(true)
    setError(null)
    try {
      const id = await garmentApi.startAiExtract(file, 'tops', { maxItems: count, expectedUserId: userId, crop })
      // Lưu cả hàng chờ nếu khung bị đóng trong lúc tải ảnh lên.
      latest.current = { ...latest.current, jobId: id }
      void persist()
      setJobId(id)
    } catch (extractError) {
      setError(extractError instanceof Error ? extractError.message : t('Không thể tách đồ từ ảnh này.'))
    } finally {
      setIsStarting(false)
    }
  }

  const updateCard = (id: string, change: Partial<ResultCard>) => {
    setCards((current) => current?.map((card) => card.id === id ? { ...card, ...change } : card) ?? null)
    persistSoon()
  }

  const addToWardrobe = async () => {
    if (!cards || selected.length === 0 || isSaving) return
    if (selected.length > remainingSlots) {
      setError(t('Tủ đồ chỉ còn chỗ cho {0} món. Bỏ chọn bớt rồi thêm lại.', remainingSlots))
      return
    }
    setIsSaving(true)
    setError(null)
    const { saved: savedItems, error: firstError } = await saveExtractedItems(selected, userId)
    const added = savedItems.map((entry) => entry.garment)
    const savedIds = new Set(savedItems.map((entry) => entry.id))
    if (added.length) {
      onSaved(added)
      garmentApi.clearCache()
    }
    setIsSaving(false)
    if (firstError) {
      // Món lưu được rồi thì bỏ khỏi khung, món lỗi giữ lại để thêm lại.
      replaceCards(cards.filter((card) => !savedIds.has(card.id)))
      setError(firstError instanceof Error ? firstError.message : t('Không thể lưu các món đồ.'))
      return
    }
    if (pending.length) {
      nextPhoto()
      return
    }
    discardDraft().then(() => onDone(added.length)).catch(() => undefined)
  }

  const nextPhoto = () => {
    waitAbort.current?.abort()
    waitingFor.current = null
    setInterrupted(false)
    setJobId(null)
    setFile(pending[0] ?? null)
    setPending(pending.slice(1))
    setChosenCount(null)
    setCrop(false)
    setCountDraft(null)
    setZoomId(null)
    replaceCards(null)
    setFailed([])
    setError(null)
  }

  const failedNotice = failed.some((item) => item.reason === 'not_detected') ? (
    <p className="rounded-2xl border border-amber-200 bg-amber-50 px-3 py-2 text-xs leading-5 text-amber-800">{t('AI chưa nhận ra món đồ nào trong ảnh, lượt đã được hoàn lại. Thử ảnh rõ hơn, thấy hết bộ đồ, hoặc chọn từng loại đồ.')}</p>
  ) : failed.length > 0 && (
    <>
      {failed.some(item => item.reason === 'download') && (
        <p className="text-xs text-red-700">{appLanguage() === 'en' ? 'Could not download previews for ' : 'Không tải được ảnh xem trước của '}{failed.filter(item => item.reason === 'download').map(item => item.name).join(', ')}</p>
      )}
      {failed.some((item) => item.reason === 'moderated') && (
        <p className="rounded-2xl border border-amber-200 bg-amber-50 px-3 py-2 text-xs leading-5 text-amber-800">{t('Bộ lọc nội dung đã chặn ảnh của:')}{' '}{failed.filter((item) => item.reason === 'moderated').map((item) => item.name).join(', ')}{t('. Lượt của các món này đã được hoàn lại. Thử ảnh chỉ có món đồ, không lộ người.')}</p>
      )}
      {failed.some((item) => item.reason === 'failed') && (
        <p className="rounded-2xl border border-amber-200 bg-amber-50 px-3 py-2 text-xs leading-5 text-amber-800">{t('Chưa tách được:')}{' '}{failed.filter((item) => item.reason === 'failed').map((item) => item.name).join(', ')}{t('. Lượt của các món này đã được hoàn lại. Thử chụp riêng món đó rồi chọn đúng loại đồ.')}</p>
      )}
    </>
  )

  const primaryClass = 'inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-full bg-[#111114] px-4 text-sm font-bold text-white transition hover:bg-black focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sage-500 focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-40 dark:bg-white dark:text-black dark:hover:bg-neutral-200'

  const zoomCard = cards?.find((card) => card.id === zoomId)

  return (
    <div className="space-y-3.5">
      {storageFailed && <p role="alert" className="text-xs text-ink/75">{photoCopy.cacheFailed}</p>}
      {pending.length > 0 && <p className="break-words text-xs text-ink/75" aria-live="polite">{photoCopy.pending(pending.length, pending[0]!.name)}</p>}
      {!result && (
        <>
          <GarmentCategoryPicker narrow value="all" onChange={(value) => { if (value !== 'all') pickCategory(value) }} disabled={!draftLoaded || isExtracting || pending.length > 0} />
          {notInPlan && (
            <p className="rounded-2xl border border-amber-200 bg-amber-50 px-3 py-2 text-xs leading-5 text-amber-800">{t('Gói Free chưa có Thêm tất cả. Chọn một loại đồ ở trên để thêm từng món, hoặc nâng lên gói Plus.')}</p>
          )}
          <PhotoBox
            wide multiple
            label={file ? t('Ảnh đã chọn') : t('Chọn ảnh')}
            hint={extractCopy.chooseUpTo(wardrobePhotoBatchLimit)}
            url={previewUrl}
            busy={isExtracting}
            disabled={!draftLoaded || isExtracting || maxItems === 0}
            onFiles={acceptFiles}
          />
          {file && !isExtracting && (
            <div className="space-y-1 text-xs text-ink/75">
              <p>{photoCopy.webHint}</p>
              <button type="button" className="min-h-11 font-semibold underline" onClick={nextPhoto}>{photoCopy.skip}</button>
            </div>
          )}
          {file && maxItems > 0 && !isExtracting && (
            <div className="text-sm">
              <label className="flex min-h-11 cursor-pointer items-center gap-2">
                <input type="checkbox" checked={crop} onChange={event => setCrop(event.target.checked)} />
                {extractCopy.crop}
              </label>
              {crop && <p className="text-xs text-ink/75">{extractCopy.cropHint}</p>}
            </div>
          )}
          {file && maxItems > 1 && (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-black/[0.06] bg-[#faf9f6] px-4 py-3">
              <p className="min-w-0 text-sm font-bold text-ink">{t('Số món muốn tách')}</p>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setChosenCount(count - 1)}
                  disabled={isExtracting || count <= 1}
                  className="grid size-11 place-items-center rounded-full border border-black/15 text-ink transition hover:bg-black/[0.04] disabled:opacity-30"
                  aria-label={t('Giảm số món')}
                >
                  <Minus size={16} />
                </button>
                <input
                  type="number"
                  inputMode="numeric"
                  min={1}
                  max={maxItems}
                  step={1}
                  value={countDraft ?? String(count)}
                  disabled={isExtracting}
                  onChange={(event) => {
                    const text = event.target.value
                    setCountDraft(text)
                    const typed = Number(text)
                    if (text !== '' && Number.isInteger(typed)) setChosenCount(Math.max(1, Math.min(typed, maxItems)))
                  }}
                  onBlur={() => setCountDraft(null)}
                  onKeyDown={(event) => { if (event.key === 'Enter') event.currentTarget.blur() }}
                  aria-label={t('Số món muốn tách, từ 1 đến {0}', maxItems)}
                  className="h-11 w-16 rounded-xl border border-black/15 bg-white text-center font-display text-lg font-bold tabular-nums text-ink outline-none transition [appearance:textfield] focus:border-ink/40 disabled:opacity-40 [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
                />
                <button
                  type="button"
                  onClick={() => setChosenCount(count + 1)}
                  disabled={isExtracting || count >= maxItems}
                  className="grid size-11 place-items-center rounded-full border border-black/15 text-ink transition hover:bg-black/[0.04] disabled:opacity-30"
                  aria-label={t('Tăng số món')}
                >
                  <Plus size={16} />
                </button>
              </div>
            </div>
          )}
          {interrupted && jobId
            ? <div className="space-y-2 text-sm">
                <p role="alert">{photoCopy.interrupted}</p>
                <button type="button" className={primaryClass} onClick={() => void awaitJob(jobId)}>{photoCopy.resume}</button>
                <button type="button" className="min-h-11 underline" onClick={nextPhoto}>{photoCopy.skip}</button>
              </div>
            : isExtracting
            ? <p role="status" className="text-xs leading-5 text-ink/75">{t('Đang tách đồ, có thể mất 1–2 phút. Đóng khung thì lượt này vẫn chạy tiếp.')}</p>
            : !notInPlan && <ExtractCreditsLine credits={credits} />}
        </>
      )}

      {cards && (
        <div className="space-y-3">
          <p role="status" className="flex items-start gap-2 text-sm font-bold text-ink">
            <CheckCircle2 size={18} className="mt-0.5 shrink-0 text-sage-700" aria-hidden="true" />
            {cards.length === 0 ? t('Chưa tách được món nào.') : t('Đã tách {0} món. Chọn món muốn thêm vào tủ đồ.', cards.length)}
          </p>
          {cards.length > 0 && (
                <ul className="grid grid-cols-2 gap-2.5">
                  {cards.map((card) => (
                    <li key={card.id} className={'relative rounded-2xl border p-2 transition ' + (card.selected ? 'border-sage-300 bg-[#faf9f6]' : 'border-black/[0.06] bg-white opacity-60')}>
                      <button
                        type="button"
                        onClick={() => updateCard(card.id, { selected: !card.selected })}
                        aria-pressed={card.selected}
                        aria-label={card.selected ? t('Bỏ chọn {0}', card.name) : t('Chọn {0}', card.name)}
                        className="absolute left-3 top-3 z-10 grid size-7 place-items-center rounded-lg bg-white/90 shadow-sm"
                      >
                        {card.selected
                          ? <span className="grid size-5 place-items-center rounded-md bg-sage-700 text-white"><Check size={13} strokeWidth={3} /></span>
                          : <span className="size-5 rounded-md border-2 border-black/20 bg-white" />}
                      </button>
                      <button type="button" onClick={() => setZoomId(card.id)} aria-label={t('Phóng to: {0}', card.name)} className="block w-full rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sage-500">
                        <img src={card.previewUrl} alt={card.name} className="aspect-square w-full rounded-xl bg-white object-contain" />
                      </button>
                      <input
                        value={card.name}
                        maxLength={80}
                        onChange={(event) => updateCard(card.id, { name: event.target.value })}
                        aria-label={t('Tên món đồ')}
                        className="mt-1.5 w-full rounded-lg border border-black/10 bg-white px-2 py-1 text-xs font-bold text-ink outline-none focus:border-sage-500"
                      />
                      <select
                        value={card.category}
                        onChange={(event) => updateCard(card.id, { category: event.target.value as GarmentCategory, itemType: null })}
                        aria-label={t('Phân loại tủ đồ')}
                        className="mt-1 w-full rounded-lg border border-black/10 bg-white px-1.5 py-1 text-xs text-ink/70 outline-none focus:border-sage-500"
                      >
                        {(Object.keys(garmentCategoryLabels) as GarmentCategory[]).map((value) => (
                          <option key={value} value={value}>{garmentCategoryLabels[value]}</option>
                        ))}
                      </select>
                      <details className="mt-2 text-xs">
                        <summary className="cursor-pointer py-2 font-semibold text-ink">{appLanguage() === 'en' ? 'Type and tags' : 'Kiểu đồ và nhãn'}</summary>
                        <GarmentCatalogFields category={card.category} itemType={card.itemType ?? null} tags={card.tags ?? []} language={appLanguage()}
                          onType={itemType => updateCard(card.id, { itemType })} onTags={tags => updateCard(card.id, { tags })} />
                      </details>
                    </li>
                  ))}
                </ul>
          )}
          {failedNotice}
        </div>
      )}

      {error && <p className="rounded-2xl border border-red-200 bg-red-50 px-3 py-2 text-xs leading-5 text-red-700" role="alert">{error}</p>}

      <div className="add-garment-submit">
      {interrupted ? null : !result ? (
        <button type="button" onClick={() => void extract()} disabled={!draftLoaded || !file || isExtracting || maxItems === 0 || noCredits} className={primaryClass}>
          {isExtracting && <Loader2 size={15} className="animate-spin" aria-hidden="true" />}
          {isExtracting ? t('Đang tách…') : t('Thêm')}
        </button>
      ) : (
        <div className="space-y-1 text-center">
          {cards && cards.length > 0 && (
            <button type="button" onClick={() => void addToWardrobe()} disabled={isSaving || selected.length === 0} className={primaryClass}>
              {isSaving && <Loader2 size={15} className="animate-spin" aria-hidden="true" />}
              {t('Thêm {0} món vào tủ', selected.length)}
            </button>
          )}
          <button type="button" onClick={nextPhoto} disabled={isSaving} className="min-h-9 rounded-lg px-2 text-xs font-semibold text-ink/75 underline underline-offset-2 hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sage-500 disabled:opacity-40">{t('Bỏ kết quả')}{pending.length > 0 && ' · ' + photoCopy.review}</button>
        </div>
      )}
      </div>

      {zoomCard && createPortal(
        <GarmentPreviewLightbox
          image={{ url: zoomCard.previewUrl, title: zoomCard.name }}
          garmentName={zoomCard.name}
          categoryLabel={garmentCategoryLabels[zoomCard.category]}
          onClose={() => setZoomId(null)}
        />,
        document.body,
      )}
    </div>
  )
}
