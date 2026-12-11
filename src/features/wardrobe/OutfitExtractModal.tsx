import { CheckCircle2, ImagePlus, Loader2, Minus, Plus, Upload, X } from 'lucide-react'
import { useEffect, useRef, useState, type ChangeEvent } from 'react'
import { createPortal } from 'react-dom'
import { garmentApi } from '../../services/garment-api'
import { thumbnailProps } from '../../services/image-url'
import { useObjectUrl } from '../../shared/hooks/useObjectUrl'
import { useFittingRoomStore } from '../../store/useFittingRoomStore'
import { garmentCategoryLabels, type Garment } from '../../types/fitting-room'
import { appLanguage, t } from '../../i18n'
import { intakeCopy } from '../../shared/wardrobe/intake-copy'
import { ExtractCreditsLine, useExtractCredits } from './upload-garment/useExtractCredits'

type OutfitExtractModalProps = {
  onClose: () => void
  /** Số món tối đa còn lưu được trong tủ theo gói. */
  remainingSlots: number
  /** Số món tối đa AI tách từ một ảnh theo gói (Plus 5, Pro 10, Max 20); 0 = gói không có. */
  planLimit: number
}

type ExtractResult = {
  garments: Garment[]
  failed: Array<{ name: string; reason: 'moderated' | 'failed' | 'not_detected' }>
}

const ACCEPTED_TYPES = ['image/jpeg', 'image/png', 'image/webp']

/**
 * Thêm nhiều món từ 1 ảnh: ảnh bộ đang mặc, đồ trải phẳng hay cả tủ đồ; AI nhận ra từng món (áo, quần, giày, phụ kiện…),
 * tạo ảnh sản phẩm và lưu thẳng vào tủ. Khác hộp "Thêm món đồ" (chỉ tách 1 món theo loại).
 */
export function OutfitExtractModal({ onClose, remainingSlots, planLimit }: OutfitExtractModalProps) {
  const addGarment = useFittingRoomStore((state) => state.addGarment)
  const [file, setFile] = useState<File | null>(null)
  const [isExtracting, setIsExtracting] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [result, setResult] = useState<ExtractResult | null>(null)
  const previewUrl = useObjectUrl(file)
  const inputRef = useRef<HTMLInputElement>(null)
  const maxItems = Math.max(0, Math.min(planLimit, remainingSlots))
  const notInPlan = planLimit <= 0
  // Số món muốn tách; null = mặc định lấy hết hạn mức. AI chỉ nhận diện và tạo chừng ấy món nổi bật nhất.
  const [chosenCount, setChosenCount] = useState<number | null>(null)
  // Chữ đang gõ trong ô số (cho phép xoá trống tạm thời); rời ô thì về số hợp lệ.
  const [countDraft, setCountDraft] = useState<string | null>(null)
  const count = Math.max(1, Math.min(chosenCount ?? maxItems, maxItems))

  const close = () => {
    if (!isExtracting) onClose()
  }

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !isExtracting) onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [isExtracting, onClose])

  const photoCopy = intakeCopy[appLanguage()]
  const { credits, noCredits, refresh: refreshCredits } = useExtractCredits()
  const [isPasting, setIsPasting] = useState(false)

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
    setResult(null)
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
      if (isExtracting || result) return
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
    setIsExtracting(true)
    setError(null)
    try {
      const response = await garmentApi.aiExtract(file, 'tops', { persist: true, maxItems: count })
      const saved = response.garments ?? []
      garmentApi.clearCache()
      saved.forEach(addGarment)
      setResult({ garments: saved, failed: response.failed ?? [] })
      refreshCredits()
    } catch (extractError) {
      setError(extractError instanceof Error ? extractError.message : t('Không thể tách đồ từ ảnh này.'))
    } finally {
      setIsExtracting(false)
    }
  }

  const startOver = () => {
    setFile(null)
    setResult(null)
    setError(null)
  }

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
          <div className="flex min-w-0 items-center gap-3">
            <div className="min-w-0">
              <h2 id="outfit-extract-title" className="font-display text-xl font-bold leading-tight text-ink">{t('Thêm nhiều món từ 1 ảnh')}</h2>
            </div>
          </div>
          <button
            type="button"
            onClick={close}
            disabled={isExtracting}
            className="grid size-10 shrink-0 place-items-center rounded-full border border-black/[0.06] text-ink/45 transition hover:bg-black/5 hover:text-ink disabled:opacity-30"
            aria-label={t('Đóng')}
          >
            <X size={18} />
          </button>
        </header>

        <div className="min-h-0 flex-1 space-y-4 overflow-y-auto p-5 sm:p-7">
          <input ref={inputRef} type="file" accept={ACCEPTED_TYPES.join(',')} className="sr-only" onChange={pickFile} />

          {!result && (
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
                <span className="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-white/80 backdrop-blur-sm">
                  <Loader2 size={26} className="animate-spin text-sage-800" />
                  <span className="text-sm font-bold text-ink">{t('Đang tách đồ bằng AI…')}</span>
                  <span className="text-xs text-ink/55">{t('Có thể mất 1–2 phút, đừng đóng cửa sổ này.')}</span>
                </span>
              )}
            </button>
          )}

          {!result && (
            <button
              type="button"
              onClick={() => void pastePhoto()}
              disabled={isExtracting || isPasting}
              className="inline-flex min-h-11 w-full items-center justify-center rounded-full border border-black/15 bg-white px-4 text-sm font-semibold text-ink transition hover:bg-black/[0.03] disabled:opacity-40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#111114]"
            >
              {isPasting ? <Loader2 size={16} className="animate-spin" /> : photoCopy.paste}
            </button>
          )}

          {result && (
            <div className="space-y-3">
              <p className="flex items-center gap-2 text-sm font-bold text-ink">
                <CheckCircle2 size={18} className="text-sage-700" />
                {result.garments.length === 0 ? t('Chưa thêm được món nào.') : t('Đã thêm {0} món vào tủ đồ.', result.garments.length)}
              </p>
              {result.garments.length > 0 && (
                <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                  {result.garments.map((garment) => (
                    <li key={garment.id} className="rounded-2xl border border-black/[0.06] bg-[#faf9f6] p-2">
                      <img
                        {...thumbnailProps(garment.frontProcessedUrl || garment.frontOriginalUrl)}
                        alt={garment.name}
                        className="aspect-square w-full rounded-xl bg-white object-contain"
                      />
                      <p className="mt-1.5 truncate text-xs font-bold text-ink">{garment.name}</p>
                      <p className="text-[11px] text-ink/50">{garmentCategoryLabels[garment.category]}</p>
                    </li>
                  ))}
                </ul>
              )}
              {result.failed.some((item) => item.reason === 'not_detected') ? (
                <p className="rounded-2xl border border-amber-200 bg-amber-50 px-3 py-2 text-xs leading-5 text-amber-800">{t('AI chưa nhận ra món đồ nào trong ảnh, lượt đã được hoàn lại. Thử ảnh rõ hơn, thấy hết bộ đồ, hoặc dùng nút “Thêm” theo loại.')}</p>
              ) : result.failed.length > 0 && (
                <>
                  {result.failed.some((item) => item.reason === 'moderated') && (
                    <p className="rounded-2xl border border-amber-200 bg-amber-50 px-3 py-2 text-xs leading-5 text-amber-800">{t('Bộ lọc nội dung đã chặn ảnh của:')}{' '}{result.failed.filter((item) => item.reason === 'moderated').map((item) => item.name).join(', ')}{t('. Lượt của các món này đã được hoàn lại. Thử ảnh chỉ có món đồ, không lộ người.')}</p>
                  )}
                  {result.failed.some((item) => item.reason === 'failed') && (
                    <p className="rounded-2xl border border-amber-200 bg-amber-50 px-3 py-2 text-xs leading-5 text-amber-800">{t('Chưa tách được:')}{' '}{result.failed.filter((item) => item.reason === 'failed').map((item) => item.name).join(', ')}{t('. Lượt của các món này đã được hoàn lại. Thử chụp riêng món đó rồi dùng nút “Thêm” theo loại.')}</p>
                  )}
                </>
              )}
              <p className="text-xs text-ink/50">{t('Muốn sửa tên hoặc loại, bấm biểu tượng bút trên món đồ trong tủ.')}</p>
            </div>
          )}

          {error && <p className="rounded-2xl border border-red-200 bg-red-50 px-3 py-2 text-xs leading-5 text-red-700" role="alert">{error}</p>}
          {!result && maxItems > 1 && (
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
          {!result && !notInPlan && <ExtractCreditsLine credits={credits} />}
          {!result && notInPlan && (
            <p className="rounded-2xl border border-amber-200 bg-amber-50 px-3 py-2 text-xs leading-5 text-amber-800">{t('Gói Free chưa có thêm nhiều món từ 1 ảnh. Dùng nút “Thêm” theo loại để thêm từng món, hoặc nâng lên gói Plus.')}</p>
          )}
        </div>

        <footer className="flex shrink-0 flex-wrap justify-end gap-2 border-t border-black/[0.06] px-5 py-4 sm:px-7">
          {result ? (
            <>
              <button type="button" onClick={startOver} className="min-h-[44px] rounded-full border border-black/15 px-5 text-sm font-semibold text-ink transition hover:bg-black/[0.03]">{t('Tách ảnh khác')}</button>
              <button type="button" onClick={onClose} className="min-h-[44px] rounded-full bg-[#111114] px-6 text-sm font-bold text-white transition hover:bg-black">
                {t('Xong')}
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
                disabled={!file || isExtracting || maxItems === 0 || noCredits}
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
