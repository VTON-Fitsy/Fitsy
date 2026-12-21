import { Check, CheckCircle2, ImagePlus, Loader2, Minus, Plus, Upload, X } from 'lucide-react'
import { useCallback, useEffect, useRef, useState, type ChangeEvent } from 'react'
import { createPortal } from 'react-dom'
import { garmentApi, type AiExtractResponse } from '../../services/garment-api'
import { useObjectUrl } from '../../shared/hooks/useObjectUrl'
import { useFittingRoomStore } from '../../store/useFittingRoomStore'
import { garmentCategoryLabels, type Garment, type GarmentCategory } from '../../types/fitting-room'
import { appLanguage, t } from '../../i18n'
import { intakeCopy } from '../../shared/wardrobe/intake-copy'
import { ExtractCreditsLine, useExtractCredits } from './upload-garment/useExtractCredits'
import { readDraft, writeDraft, type DraftExtractedItem } from './upload-garment/photo-drafts'
import { saveExtractedItems } from './upload-garment/save-extracted'

type OutfitExtractModalProps = {
  onClose: () => void
  /** Số món tối đa còn lưu được trong tủ theo gói. */
  remainingSlots: number
  /** Số món tối đa AI tách từ một ảnh theo gói; 0 = gói không có. */
  planLimit: number
  /** Khoá bản nháp theo người dùng; thiếu thì không giữ trạng thái khi đóng/tải lại. */
  userId?: string
}

type FailedItem = { name: string; reason: 'moderated' | 'failed' | 'not_detected' }

/** Trạng thái giữ lại khi đóng cửa sổ hay tải lại trang, tới khi người dùng thêm vào tủ hoặc bỏ. */
type OutfitDraft = {
  file: File | null
  count: number | null
  jobId: string | null
  /** null = chưa có kết quả; mảng (kể cả rỗng) = đã tách xong, chờ xác nhận. */
  items: DraftExtractedItem[] | null
  failed: FailedItem[]
}

type ResultCard = DraftExtractedItem & { previewUrl: string }

const ACCEPTED_TYPES = ['image/jpeg', 'image/png', 'image/webp']
const EMPTY_DRAFT: OutfitDraft = { file: null, count: null, jobId: null, items: null, failed: [] }

const fetchStudioImage = async (url: string): Promise<Blob> => {
  const response = await fetch(url + (url.includes('?') ? '&proxy=1' : '?proxy=1'))
  if (!response.ok) throw new Error(`studio image HTTP ${response.status}`)
  const blob = await response.blob()
  if (!blob.type.startsWith('image/')) throw new Error('studio image is not an image')
  return blob
}

/**
 * Thêm nhiều món từ 1 ảnh: ảnh bộ đang mặc, đồ trải phẳng hay cả tủ đồ; AI nhận ra từng món (áo, quần, giày,
 * phụ kiện…) và tạo ảnh sản phẩm. Các món tách được nằm lại trong hộp chờ người dùng chọn, sửa rồi thêm vào tủ.
 * Toàn bộ trạng thái (ảnh, lượt đang tách, kết quả) được giữ khi đóng cửa sổ hay tải lại trang.
 */
export function OutfitExtractModal({ onClose, remainingSlots, planLimit, userId }: OutfitExtractModalProps) {
  const addGarment = useFittingRoomStore((state) => state.addGarment)
  const revealAddedGarments = useFittingRoomStore((state) => state.revealAddedGarments)
  const draftKey = userId && typeof indexedDB !== 'undefined' ? JSON.stringify([userId, 'outfit-extract']) : null
  const [draftLoaded, setDraftLoaded] = useState(!draftKey)
  const [file, setFile] = useState<File | null>(null)
  const [jobId, setJobId] = useState<string | null>(null)
  const [cards, setCards] = useState<ResultCard[] | null>(null)
  const [failed, setFailed] = useState<FailedItem[]>([])
  const [isStarting, setIsStarting] = useState(false)
  const [isSaving, setIsSaving] = useState(false)
  const [saved, setSaved] = useState<Garment[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const previewUrl = useObjectUrl(file)
  const inputRef = useRef<HTMLInputElement>(null)
  const maxItems = Math.max(0, Math.min(planLimit, remainingSlots))
  const notInPlan = planLimit <= 0
  // Số món muốn tách; null = mặc định lấy hết hạn mức. AI chỉ nhận diện và tạo chừng ấy món nổi bật nhất.
  const [chosenCount, setChosenCount] = useState<number | null>(null)
  // Chữ đang gõ trong ô số (cho phép xoá trống tạm thời); rời ô thì về số hợp lệ.
  const [countDraft, setCountDraft] = useState<string | null>(null)
  const count = Math.max(1, Math.min(chosenCount ?? maxItems, maxItems))
  const isExtracting = isStarting || Boolean(jobId)
  const result = cards !== null
  const selected = cards?.filter((card) => card.selected) ?? []

  const photoCopy = intakeCopy[appLanguage()]
  const { credits, noCredits, refresh: refreshCredits } = useExtractCredits()
  const [isPasting, setIsPasting] = useState(false)

  // Ghi bản nháp: ảnh/lượt/kết quả ghi ngay, sửa tên thì gộp lại ghi sau 300ms.
  const latest = useRef<OutfitDraft>(EMPTY_DRAFT)
  latest.current = {
    file,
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
    writeChain.current = writeChain.current.then(() => writeDraft(draftKey, empty ? null : draft)).catch(() => undefined)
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
  const replaceCards = useCallback((next: ResultCard[] | null) => {
    setCards((current) => {
      const kept = new Set(next?.map((card) => card.previewUrl))
      current?.forEach((card) => { if (!kept.has(card.previewUrl)) URL.revokeObjectURL(card.previewUrl) })
      return next
    })
  }, [])

  const awaitJob = useCallback(async (id: string) => {
    waitingFor.current = id
    const controller = new AbortController()
    waitAbort.current = controller
    let response: AiExtractResponse
    try {
      response = await garmentApi.waitAiExtract(id, { signal: controller.signal, expectedUserId: userId })
    } catch (waitError) {
      if (controller.signal.aborted) return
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
          attributes: item.attributes, names: item.names, blob, selected: true, previewUrl: URL.createObjectURL(blob),
        })
      } else {
        lost.push({ name: response.items[index]!.name, reason: 'failed' })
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
      setChosenCount(draft.count)
      setFailed(draft.failed ?? [])
      if (draft.items) replaceCards(draft.items.map((item) => ({ ...item, previewUrl: URL.createObjectURL(item.blob) })))
      setJobId(draft.jobId)
    }).catch(() => undefined).finally(() => { if (active) setDraftLoaded(true) })
    return () => { active = false }
  }, [draftKey, replaceCards])

  // Mở lại khi còn lượt đang tách: chờ tiếp.
  useEffect(() => {
    if (!draftLoaded || !jobId || waitingFor.current === jobId) return
    void awaitJob(jobId)
  }, [awaitJob, draftLoaded, jobId])

  // Đổi ảnh, lượt hay danh sách món thì ghi ngay; sửa tên/loại/chọn món ghi trễ qua persistSoon.
  const cardIds = cards?.map((card) => card.id).join('|') ?? null
  useEffect(() => { if (draftLoaded) void persist() }, [draftLoaded, persist, file, jobId, cardIds, failed])

  useEffect(() => () => {
    waitAbort.current?.abort()
    void flush()
  }, [flush])

  const close = useCallback(() => {
    if (isSaving) return
    void flush().then(onClose)
  }, [flush, isSaving, onClose])

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') close()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [close])

  const acceptFile = (next: File) => {
    if (!ACCEPTED_TYPES.includes(next.type)) {
      setError(t('Chỉ nhận ảnh JPG, PNG hoặc WebP.'))
      return
    }
    if (next.size > 10 * 1024 * 1024) {
      setError(t('Ảnh phải nhỏ hơn hoặc bằng 10MB.'))
      return
    }
    setError(null)
    setSaved(null)
    replaceCards(null)
    setFailed([])
    setFile(next)
  }

  const pickFile = (event: ChangeEvent<HTMLInputElement>) => {
    const next = event.target.files?.[0] ?? null
    event.target.value = ''
    if (next) acceptFile(next)
  }

  // Dán ảnh từ bộ nhớ tạm (nút "Dán ảnh" hoặc Ctrl+V khi hộp đang mở): chỉ lấy 1 ảnh.
  const pastePhoto = async () => {
    if (isExtracting || isPasting) return
    setIsPasting(true)
    try {
      if (!navigator.clipboard?.read) throw new Error('clipboard')
      for (const item of await navigator.clipboard.read()) {
        const type = ACCEPTED_TYPES.find((value) => item.types.includes(value))
        if (!type) continue
        const blob = await item.getType(type)
        acceptFile(new File([blob], 'image.' + (type === 'image/jpeg' ? 'jpg' : type.slice(6)), { type }))
        return
      }
      setError(photoCopy.emptyClipboard)
    } catch {
      setError(photoCopy.pasteFallback)
    } finally {
      setIsPasting(false)
    }
  }

  useEffect(() => {
    const onPaste = (event: ClipboardEvent) => {
      if (isExtracting || result || saved) return
      const image = Array.from(event.clipboardData?.files ?? []).find((item) => item.type.startsWith('image/'))
        ?? Array.from(event.clipboardData?.items ?? []).find((item) => item.kind === 'file' && item.type.startsWith('image/'))?.getAsFile()
      if (!image) return
      event.preventDefault()
      acceptFile(image)
    }
    window.addEventListener('paste', onPaste)
    return () => window.removeEventListener('paste', onPaste)
  })

  const extract = async () => {
    if (!file || isExtracting) return
    setIsStarting(true)
    setError(null)
    try {
      const id = await garmentApi.startAiExtract(file, 'tops', { maxItems: count, expectedUserId: userId })
      waitingFor.current = id
      setJobId(id)
      void awaitJob(id)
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
    added.forEach(addGarment)
    revealAddedGarments(added)
    if (added.length) garmentApi.clearCache()
    setIsSaving(false)
    if (firstError) {
      // Món lưu được rồi thì bỏ khỏi khung, món lỗi giữ lại để thêm lại.
      replaceCards(cards.filter((card) => !savedIds.has(card.id)))
      setError(firstError instanceof Error ? firstError.message : t('Không thể lưu các món đồ.'))
      return
    }
    replaceCards(null)
    setFile(null)
    setFailed([])
    setSaved(added)
  }

  const startOver = () => {
    waitAbort.current?.abort()
    waitingFor.current = null
    setJobId(null)
    setFile(null)
    replaceCards(null)
    setFailed([])
    setSaved(null)
    setError(null)
  }

  const failedNotice = failed.some((item) => item.reason === 'not_detected') ? (
    <p className="rounded-2xl border border-amber-200 bg-amber-50 px-3 py-2 text-xs leading-5 text-amber-800">{t('AI chưa nhận ra món đồ nào trong ảnh, lượt đã được hoàn lại. Thử ảnh rõ hơn, thấy hết bộ đồ, hoặc dùng nút “Thêm” theo loại.')}</p>
  ) : failed.length > 0 && (
    <>
      {failed.some((item) => item.reason === 'moderated') && (
        <p className="rounded-2xl border border-amber-200 bg-amber-50 px-3 py-2 text-xs leading-5 text-amber-800">{t('Bộ lọc nội dung đã chặn ảnh của:')}{' '}{failed.filter((item) => item.reason === 'moderated').map((item) => item.name).join(', ')}{t('. Lượt của các món này đã được hoàn lại. Thử ảnh chỉ có món đồ, không lộ người.')}</p>
      )}
      {failed.some((item) => item.reason === 'failed') && (
        <p className="rounded-2xl border border-amber-200 bg-amber-50 px-3 py-2 text-xs leading-5 text-amber-800">{t('Chưa tách được:')}{' '}{failed.filter((item) => item.reason === 'failed').map((item) => item.name).join(', ')}{t('. Lượt của các món này đã được hoàn lại. Thử chụp riêng món đó rồi dùng nút “Thêm” theo loại.')}</p>
      )}
    </>
  )

  // Portal ra body: render trong khung Tủ đồ thì header (sticky z-40) nằm đè lên lớp phủ.
  return createPortal(
    <div
      className="fixed inset-0 z-[100] flex items-end justify-center bg-black/60 p-0 backdrop-blur-md sm:items-center sm:p-6"
      role="presentation"
      onMouseDown={(event) => event.target === event.currentTarget && close()}
    >
      <section
        role="dialog"
        aria-modal="true"
        aria-labelledby="outfit-extract-title"
        className="flex max-h-[100dvh] w-full max-w-2xl flex-col overflow-hidden bg-white shadow-[0_30px_90px_rgba(23,33,29,0.28)] sm:max-h-[92dvh] sm:rounded-[32px]"
      >
        <header className="flex shrink-0 items-center justify-between gap-3 border-b border-black/[0.06] px-5 py-4 sm:px-7">
          <h2 id="outfit-extract-title" className="min-w-0 font-display text-xl font-bold leading-tight text-ink">{t('Thêm nhiều món từ 1 ảnh')}</h2>
          <button
            type="button"
            onClick={close}
            disabled={isSaving}
            className="grid size-10 shrink-0 place-items-center rounded-full border border-black/[0.06] text-ink/45 transition hover:bg-black/5 hover:text-ink disabled:opacity-30"
            aria-label={t('Đóng')}
          >
            <X size={18} />
          </button>
        </header>

        <div className="min-h-0 flex-1 space-y-4 overflow-y-auto p-5 sm:p-7">
          <input ref={inputRef} type="file" accept={ACCEPTED_TYPES.join(',')} className="sr-only" onChange={pickFile} />

          {!draftLoaded && (
            <div className="grid place-items-center py-16"><Loader2 size={22} className="animate-spin text-sage-800" /></div>
          )}

          {draftLoaded && saved && (
            <div className="space-y-3">
              <p className="flex items-center gap-2 text-sm font-bold text-ink">
                <CheckCircle2 size={18} className="text-sage-700" />
                {t('Đã thêm {0} món vào tủ đồ.', saved.length)}
              </p>
              <p className="text-xs text-ink/50">{t('Muốn sửa tên hoặc loại, bấm biểu tượng bút trên món đồ trong tủ.')}</p>
            </div>
          )}

          {draftLoaded && !saved && !result && (
            <>
              <button
                type="button"
                onClick={() => inputRef.current?.click()}
                disabled={isExtracting}
                className="relative grid w-full place-items-center overflow-hidden rounded-3xl border-2 border-dashed border-black/10 bg-[#faf9f6] transition hover:border-black/25 disabled:cursor-wait"
                style={{ minHeight: 280 }}
              >
                {previewUrl
                  ? <img src={previewUrl} alt={t('Ảnh đã chọn')} className="max-h-[420px] w-full object-contain" />
                  : (
                    <span className="flex flex-col items-center gap-2 px-6 py-10 text-center">
                      <ImagePlus size={30} className="text-sage-800" />
                      <span className="text-sm font-bold text-ink">{t('Chọn ảnh')}</span>
                    </span>
                  )}
                {isExtracting && (
                  <span className="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-white/80 px-6 text-center backdrop-blur-sm">
                    <Loader2 size={26} className="animate-spin text-sage-800" />
                    <span className="text-sm font-bold text-ink">{t('Đang tách đồ bằng AI…')}</span>
                    <span className="text-xs text-ink/55">{t('Có thể mất 1–2 phút. Có thể đóng cửa sổ hoặc tải lại trang, kết quả vẫn được giữ lại ở đây.')}</span>
                  </span>
                )}
              </button>
              <button
                type="button"
                onClick={() => void pastePhoto()}
                disabled={isExtracting || isPasting}
                className="inline-flex min-h-11 w-full items-center justify-center rounded-full border border-black/15 bg-white px-4 text-sm font-semibold text-ink transition hover:bg-black/[0.03] disabled:opacity-40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#111114]"
              >
                {isPasting ? <Loader2 size={16} className="animate-spin" /> : photoCopy.paste}
              </button>
            </>
          )}

          {draftLoaded && !saved && cards && (
            <div className="space-y-3">
              <p className="flex items-center gap-2 text-sm font-bold text-ink">
                <CheckCircle2 size={18} className="text-sage-700" />
                {cards.length === 0 ? t('Chưa tách được món nào.') : t('Đã tách {0} món. Chọn món muốn thêm vào tủ đồ.', cards.length)}
              </p>
              {cards.length > 0 && (
                <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3">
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
                      <img src={card.previewUrl} alt={card.name} className="aspect-square w-full rounded-xl bg-white object-contain" />
                      <input
                        value={card.name}
                        maxLength={80}
                        onChange={(event) => updateCard(card.id, { name: event.target.value })}
                        aria-label={t('Tên món đồ')}
                        className="mt-1.5 w-full rounded-lg border border-black/10 bg-white px-2 py-1 text-xs font-bold text-ink outline-none focus:border-sage-500"
                      />
                      <select
                        value={card.category}
                        onChange={(event) => updateCard(card.id, { category: event.target.value as GarmentCategory })}
                        aria-label={t('Phân loại tủ đồ')}
                        className="mt-1 w-full rounded-lg border border-black/10 bg-white px-1.5 py-1 text-[11px] text-ink/70 outline-none focus:border-sage-500"
                      >
                        {(Object.keys(garmentCategoryLabels) as GarmentCategory[]).map((value) => (
                          <option key={value} value={value}>{garmentCategoryLabels[value]}</option>
                        ))}
                      </select>
                    </li>
                  ))}
                </ul>
              )}
              {failedNotice}
            </div>
          )}

          {error && <p className="rounded-2xl border border-red-200 bg-red-50 px-3 py-2 text-xs leading-5 text-red-700" role="alert">{error}</p>}
          {draftLoaded && !saved && !result && maxItems > 1 && (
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
          {draftLoaded && !saved && !result && !notInPlan && <ExtractCreditsLine credits={credits} />}
          {draftLoaded && !saved && !result && notInPlan && (
            <p className="rounded-2xl border border-amber-200 bg-amber-50 px-3 py-2 text-xs leading-5 text-amber-800">{t('Gói Free chưa có thêm nhiều món từ 1 ảnh. Dùng nút “Thêm” theo loại để thêm từng món, hoặc nâng lên gói Plus.')}</p>
          )}
        </div>

        <footer className="flex shrink-0 flex-wrap justify-end gap-2 border-t border-black/[0.06] px-5 py-4 sm:px-7">
          {saved ? (
            <>
              <button type="button" onClick={startOver} className="min-h-[44px] rounded-full border border-black/15 px-5 text-sm font-semibold text-ink transition hover:bg-black/[0.03]">{t('Tách ảnh khác')}</button>
              <button type="button" onClick={close} className="min-h-[44px] rounded-full bg-[#111114] px-6 text-sm font-bold text-white transition hover:bg-black">{t('Xong')}</button>
            </>
          ) : result ? (
            <>
              <button type="button" onClick={startOver} disabled={isSaving} className="min-h-[44px] rounded-full border border-black/15 px-5 text-sm font-semibold text-ink transition hover:bg-black/[0.03] disabled:opacity-40">{t('Bỏ kết quả')}</button>
              <button
                type="button"
                onClick={() => void addToWardrobe()}
                disabled={isSaving || selected.length === 0}
                className="inline-flex min-h-[44px] items-center gap-1.5 rounded-full bg-[#111114] px-6 text-sm font-bold text-white transition hover:bg-black disabled:cursor-not-allowed disabled:opacity-40"
              >
                {isSaving && <Loader2 size={15} className="animate-spin" />}
                {t('Thêm {0} món vào tủ', selected.length)}
              </button>
            </>
          ) : (
            <>
              {file && (
                <button type="button" onClick={() => inputRef.current?.click()} disabled={isExtracting} className="inline-flex min-h-[44px] items-center gap-1.5 rounded-full border border-black/15 px-5 text-sm font-semibold text-ink transition hover:bg-black/[0.03] disabled:opacity-40">
                  <Upload size={15} />{' '}{t('Đổi ảnh')}</button>
              )}
              <button
                type="button"
                onClick={() => void extract()}
                disabled={!draftLoaded || !file || isExtracting || maxItems === 0 || noCredits}
                className="inline-flex min-h-[44px] items-center gap-1.5 rounded-full bg-[#111114] px-6 text-sm font-bold text-white transition hover:bg-black disabled:cursor-not-allowed disabled:opacity-40"
              >
                {isExtracting && <Loader2 size={15} className="animate-spin" />}
                {isExtracting ? t('Đang tách…') : t('Tách')}
              </button>
            </>
          )}
        </footer>
      </section>
    </div>,
    document.body,
  )
}
