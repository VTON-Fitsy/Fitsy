import { Camera, CheckCircle2, Download, Eye, Maximize2, RefreshCw, X } from 'lucide-react'
import { useCallback, useRef, useState } from 'react'
import { useFittingRoomStore } from '../../store/useFittingRoomStore'
import { type AngleGenerationState, type Garment, type TryOnAngle } from '../../types/fitting-room'
import { ImageLightbox } from '../../shared/components/ImageLightbox'
import { thumbnailUrl } from '../../services/image-url'
import { sampleLookImagePath } from '../../shared/sample-closet/catalog'
import { DotMatrixRingLoader } from './DotMatrixRingLoader'
import { t } from '../../i18n'

const angles: Array<{ key: TryOnAngle; label: string; number: string; subLabel: string }> = [
  { key: 'front', label: t('GÓC TRƯỚC'), number: '01', subLabel: 'FRONT VIEW' },
  { key: 'back', label: t('GÓC SAU'), number: '02', subLabel: 'BACK VIEW' },
]

type ResultStageProps = {
  states: Record<TryOnAngle, AngleGenerationState>
  onRegenerate: (angle: TryOnAngle) => Promise<void>
  onSelectImage: () => void
  /** Lý do chưa tạo được ảnh (thiếu ảnh, chưa đồng ý, chưa chọn đồ, hết lượt); null là tạo được (T14). */
  blockedReason?: string | null
  /** Mở Bộ đồ của tôi (bộ vừa tạo đã được lưu ở đó, hoặc để xoá bớt khi đầy). */
  onOpenOutfits?: () => void
}

function GenerationPlaceholder({ label }: { label: string }) {
  return <DotMatrixRingLoader label={label} />
}

export function ResultStage({ states, onRegenerate, onSelectImage, blockedReason = null, onOpenOutfits }: ResultStageProps) {
  // Dải món đã chọn: lăn chuột dọc thì cuộn ngang (chuột thường không có cuộn ngang), hết chỗ cuộn thì để trang cuộn.
  const wheelCleanup = useRef<(() => void) | null>(null)
  const horizontalWheelRef = useCallback((node: HTMLDivElement | null) => {
    wheelCleanup.current?.()
    wheelCleanup.current = null
    if (!node) return
    const onWheel = (event: WheelEvent) => {
      if (Math.abs(event.deltaY) <= Math.abs(event.deltaX)) return
      const max = node.scrollWidth - node.clientWidth
      if (max <= 0) return
      const next = Math.min(max, Math.max(0, node.scrollLeft + event.deltaY))
      if (next === node.scrollLeft) return
      event.preventDefault()
      node.scrollLeft = next
    }
    // Giữ chuột rồi rê để kéo ngang; kéo quá vài px thì bỏ cú bấm (không vô tình bỏ món).
    let drag: { x: number; left: number; moved: boolean } | null = null
    const onDown = (event: PointerEvent) => {
      if (event.pointerType !== 'mouse' || event.button !== 0 || node.scrollWidth <= node.clientWidth) return
      drag = { x: event.clientX, left: node.scrollLeft, moved: false }
    }
    const onMove = (event: PointerEvent) => {
      if (!drag) return
      const dx = event.clientX - drag.x
      if (!drag.moved && Math.abs(dx) < 4) return
      if (!drag.moved) {
        drag.moved = true
        node.setPointerCapture(event.pointerId)
        node.style.cursor = 'grabbing'
        node.style.userSelect = 'none'
      }
      node.scrollLeft = drag.left - dx
    }
    const onUp = (event: PointerEvent) => {
      if (!drag) return
      if (drag.moved) {
        if (node.hasPointerCapture(event.pointerId)) node.releasePointerCapture(event.pointerId)
        node.style.cursor = ''
        node.style.userSelect = ''
        const swallow = (click: MouseEvent) => { click.stopPropagation(); click.preventDefault() }
        node.addEventListener('click', swallow, { capture: true, once: true })
        setTimeout(() => node.removeEventListener('click', swallow, { capture: true }), 0)
      }
      drag = null
    }
    const onDragStart = (event: DragEvent) => event.preventDefault()
    node.addEventListener('wheel', onWheel, { passive: false })
    node.addEventListener('pointerdown', onDown)
    node.addEventListener('pointermove', onMove)
    node.addEventListener('pointerup', onUp)
    node.addEventListener('pointercancel', onUp)
    node.addEventListener('dragstart', onDragStart)
    wheelCleanup.current = () => {
      node.removeEventListener('wheel', onWheel)
      node.removeEventListener('pointerdown', onDown)
      node.removeEventListener('pointermove', onMove)
      node.removeEventListener('pointerup', onUp)
      node.removeEventListener('pointercancel', onUp)
      node.removeEventListener('dragstart', onDragStart)
    }
  }, [])
  const blocked = Boolean(blockedReason)
  // So sánh trước/sau: góc nào đang bật thì hiện ảnh gốc thay cho kết quả.
  const [showOriginal, setShowOriginal] = useState<TryOnAngle | null>(null)
  const personImage = useFittingRoomStore((state) => state.personImage)
  const [lightboxImage, setLightboxImage] = useState<{ src: string; alt: string } | null>(null)
  const garments = useFittingRoomStore((state) => state.garments)
  const outfit = useFittingRoomStore((state) => state.outfit)
  const selectGarment = useFittingRoomStore((state) => state.selectGarment)
  const kocTray = useFittingRoomStore((state) => state.kocTray)
  const kocSelected = useFittingRoomStore((state) => state.kocSelected)
  const selectionLimit = useFittingRoomStore((state) => state.selectionLimit)
  const toggleKocItem = useFittingRoomStore((state) => state.toggleKocItem)
  const selectedIds = [
    outfit.tops,
    outfit.outerwear,
    outfit.bottoms,
    outfit.onepiece,
    outfit.shoes,
    ...outfit.accessories,
  ].filter((id): id is string => Boolean(id))
  const selected = selectedIds
    .map((id) => garments.find((garment) => garment.id === id))
    .filter((garment): garment is Garment => garment !== undefined)
  const kocItems = kocTray ? kocTray.items.filter((item) => kocSelected.includes(item.position)) : []
  const sampleLook = useFittingRoomStore((state) => state.sampleLook)
  const setSampleLook = useFittingRoomStore((state) => state.setSampleLook)
  const selectedTotal = selected.length + kocItems.length + (sampleLook ? 1 : 0)

  return (
    <section className="flex min-h-[560px] flex-col overflow-x-hidden overflow-y-auto rounded-[32px] border border-black/[0.06] bg-[#eae7de]/70 shadow-[0_20px_50px_rgba(23,33,29,0.06)] backdrop-blur-md dark:border-white/10 dark:bg-panel/95 lg:h-full lg:min-h-0">
      <div className="flex flex-col gap-2 border-b border-black/[0.05] px-6 pb-3.5 pt-5 dark:border-white/10 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="font-display text-base font-bold text-ink">{t('Kết quả thử đồ')}</h2>
          <p className="mt-0.5 text-[11px] text-ink/45">{t('Góc trước và góc sau')}</p>
        </div>
      </div>

      <div className="flex-1 p-4 sm:p-5">
        <div className="grid min-h-[460px] grid-cols-1 gap-4 rounded-[28px] border border-white/80 bg-white/40 p-3 dark:border-white/10 dark:bg-[#141716]/85 sm:grid-cols-2 sm:gap-4 sm:p-4 lg:min-h-[540px]">
          {angles.map((angle) => {
            // Góc sau chỉ hiện kết quả/lỗi của chính nó khi góc trước đã xong; trước đó chỉ "Chờ tạo góc trước".
            const waitingForFront = angle.key === 'back' && states.front.status !== 'success'
            const state: AngleGenerationState = waitingForFront && states.back.status !== 'success'
              ? { status: 'idle', result: null, error: null }
              : states[angle.key]
            return (
              <div
                key={angle.key}
                className="group relative grid min-h-[260px] place-items-center overflow-hidden rounded-[24px] border border-white/85 bg-gradient-to-b from-white/80 to-[#f3f0ea]/70 shadow-xs dark:border-white/10 dark:from-[#1d2220] dark:to-[#161a18] lg:min-h-0"
              >
                <span className="viewfinder-corner-tl" />
                <span className="viewfinder-corner-tr" />
                <span className="viewfinder-corner-bl" />
                <span className="viewfinder-corner-br" />

                <div className="absolute left-3.5 top-3.5 z-10 flex items-center gap-1.5 rounded-full border border-black/[0.07] bg-white/85 px-3 py-1 shadow-xs backdrop-blur-md dark:border-white/10 dark:bg-[#232826]/90">
                  <span className="font-mono text-[9px] font-bold text-ink/40">{angle.number}</span>
                  <span className="h-2.5 w-px bg-black/[0.1] dark:bg-white/15" />
                  <span className="text-[9.5px] font-bold tracking-[0.14em] text-ink/75">{angle.label}</span>
                </div>

                {state.status === 'success' && state.result ? (
                  <>
                    <img
                      src={showOriginal === angle.key && personImage ? personImage.imageUrl : state.result.imageUrl}
                      alt={showOriginal === angle.key ? t('Ảnh gốc của bạn') : t('Kết quả {0}', angle.label.toLowerCase())}
                      onClick={() => setLightboxImage({ src: state.result!.imageUrl, alt: t('Kết quả {0}', angle.label) })}
                      className="h-full min-h-0 w-full cursor-zoom-in object-contain transition-transform duration-500 group-hover:scale-[1.015]"
                    />

                    {angle.key === 'front' && (
                      <button
                        type="button"
                        onClick={onOpenOutfits}
                        disabled={!onOpenOutfits}
                        className="absolute right-3.5 top-3.5 z-10 inline-flex min-h-[32px] items-center gap-1.5 rounded-full bg-emerald-700 px-3 py-1 text-xs font-bold text-white shadow-sm transition hover:bg-emerald-800 disabled:cursor-default"
                        title={t('Mở Bộ đồ của tôi')}
                      >
                        <CheckCircle2 size={13} aria-hidden="true" />{t('Đã lưu vào Bộ đồ')}
                      </button>
                    )}

                    <div className="absolute bottom-3 inset-x-3.5 z-10 flex items-center justify-between gap-2">
                      <span className="hidden sm:inline-flex items-center gap-1 rounded-full border border-black/[0.08] bg-black/55 px-2.5 py-1 font-mono text-[9px] font-bold text-white shadow-xs backdrop-blur-md">
                        {t('ẢNH DỌC')}
                      </span>

                      <div className="flex flex-wrap items-center justify-end gap-2 ml-auto">
                        {personImage && (
                          <button
                            type="button"
                            aria-pressed={showOriginal === angle.key}
                            onClick={() => setShowOriginal((current) => (current === angle.key ? null : angle.key))}
                            className="flex min-h-[32px] items-center gap-1.5 rounded-full border border-black/[0.08] bg-white/95 px-3 py-1.5 text-xs font-bold text-ink shadow-sm backdrop-blur-md transition hover:bg-white hover:shadow-md"
                          >
                            <Eye size={12} aria-hidden="true" />{showOriginal === angle.key ? t('Xem kết quả') : t('So với ảnh gốc')}</button>
                        )}
                        <a
                          href={state.result.imageUrl}
                          download
                          target="_blank"
                          rel="noreferrer"
                          className="flex min-h-[32px] items-center gap-1.5 rounded-full border border-black/[0.08] bg-white/95 px-3 py-1.5 text-xs font-bold text-ink shadow-sm backdrop-blur-md transition hover:bg-white hover:shadow-md"
                        >
                          <Download size={12} aria-hidden="true" />{t('Tải về')}</a>
                        <button
                          type="button"
                          onClick={() => setLightboxImage({ src: state.result!.imageUrl, alt: t('Kết quả {0}', angle.label) })}
                          className="flex items-center gap-1.5 rounded-full border border-black/[0.08] bg-white/95 px-3 py-1.5 text-[10px] font-bold text-ink shadow-sm backdrop-blur-md transition hover:bg-white hover:shadow-md"
                          title={t('Phóng to ảnh')}
                        >
                          <Maximize2 size={12} />{' '}{t('Phóng to')}</button>
                        <button
                          type="button"
                          onClick={() => void onRegenerate(angle.key)}
                          disabled={blocked}
                          className="flex items-center gap-1.5 rounded-full border border-black/[0.08] bg-white/95 px-3 py-1.5 text-[10px] font-bold text-ink shadow-sm backdrop-blur-md transition hover:bg-white hover:shadow-md disabled:cursor-not-allowed disabled:opacity-45"
                          title={blockedReason ?? t('Tạo lại góc này (trừ 1 lượt tạo ảnh)')}
                        >
                          <RefreshCw size={11} />{' '}{t('Tạo lại')}</button>
                      </div>
                    </div>
                  </>
                ) : state.status === 'loading' ? (
                  <GenerationPlaceholder label={angle.label} />
                ) : state.status === 'error' ? (
                  <div className="max-w-xs px-5 text-center">
                    <div className="mx-auto mb-2.5 grid size-10 place-items-center rounded-2xl bg-red-100 text-red-600">
                      <RefreshCw size={16} />
                    </div>
                    <p className="text-xs leading-5 text-red-700 font-medium">{state.error}</p>
                    {state.limitReached ? (
                      onOpenOutfits && (
                        <button
                          type="button"
                          onClick={onOpenOutfits}
                          className="mt-3 inline-flex min-h-[36px] items-center gap-1.5 rounded-full bg-[#16171b] px-4 py-1.5 text-xs font-bold text-white shadow-xs transition hover:bg-black"
                        >{t('Mở Bộ đồ của tôi')}</button>
                      )
                    ) : (
                    <button
                      type="button"
                      onClick={() => void onRegenerate(angle.key)}
                      disabled={blocked}
                      title={blockedReason ?? undefined}
                      className="mt-3 inline-flex items-center gap-1.5 rounded-full border border-red-200 bg-white px-4 py-1.5 text-xs font-bold text-red-700 shadow-xs transition hover:bg-red-50 disabled:cursor-not-allowed disabled:opacity-45"
                    >
                      <RefreshCw size={12} />{' '}{t('Thử lại')}</button>
                    )}
                  </div>
                ) : (
                  <div className="text-center px-6">
                    <button
                      type="button"
                      onClick={onSelectImage}
                      className="mx-auto mb-3 grid size-14 place-items-center rounded-3xl border border-black/[0.07] bg-white/60 text-ink/25 shadow-xs backdrop-blur-xs transition hover:border-sage-300 hover:bg-white hover:text-sage-700 hover:shadow-sm dark:border-white/10 dark:bg-white/[0.06] dark:text-ink/45 dark:hover:border-white/20 dark:hover:bg-white/10 dark:hover:text-ink"
                      aria-label={t('Chọn ảnh toàn thân cho {0}', angle.label.toLowerCase())}
                      title={t('Chọn ảnh toàn thân')}
                    >
                      <Camera size={24} strokeWidth={1.5} />
                    </button>
                    {angle.key === 'back' && states.front.status === 'success' ? (
                      <div className="space-y-2">
                        <p className="text-xs font-bold text-ink/70">{t('Ảnh góc sau chưa tạo')}</p>
                        <p className="text-[11px] leading-4 text-ink/40 max-w-[200px] mx-auto">{t('Tạo góc sau để hoàn thiện lookbook thời trang 2 góc nhìn')}</p>
                        <button
                          type="button"
                          onClick={() => void onRegenerate('back')}
                          disabled={blocked}
                          className="inline-flex items-center gap-2 rounded-full bg-[#16171b] px-4 py-2 text-xs font-bold text-white shadow-md transition hover:bg-black hover:scale-105 disabled:cursor-not-allowed disabled:opacity-45 disabled:hover:scale-100"
                        >{t('Tạo góc sau')}</button>
                        <p className="text-[10px] text-ink/40">{blockedReason ?? t('Trừ 1 lượt tạo ảnh')}</p>
                      </div>
                    ) : (
                      <div>
                        <p className="text-xs font-bold text-ink/40 tracking-wide uppercase">
                          {angle.key === 'back' ? t('Chờ tạo góc trước') : t('Sẵn sàng tạo ảnh')}
                        </p>
                        <p className="mt-1 text-[11px] text-ink/30">{t('Ảnh studio sẽ xuất hiện tại đây')}</p>
                      </div>
                    )}
                  </div>
                )}
              </div>
            )
          })}
        </div>
      </div>

      <div className="shrink-0 border-t border-black/[0.05] bg-white/40 px-6 py-3.5 backdrop-blur-sm dark:border-white/10 dark:bg-[#171b1a]/85">
        <div className="mb-2 flex items-center justify-between">
          <p className="text-[11px] font-bold text-ink/55">{t('Bộ đồ đã chọn ·')}{' '}{selectedTotal}/{selectionLimit}{' '}{t('món')}</p>
          <span className="text-[10px] font-medium text-ink/40">{t('Theo thứ tự phối')}</span>
        </div>
        {selectedTotal ? (
          <div ref={horizontalWheelRef} className="flex cursor-grab gap-2.5 overflow-x-auto pb-1.5 scrollbar-thin-x">
            {selected.map((garment, idx) => (
              <div
                key={garment.id}
                className="flex shrink-0 items-center gap-2.5 rounded-2xl border border-black/[0.06] bg-white/85 p-1.5 pr-3 text-xs font-bold text-ink shadow-2xs backdrop-blur-sm transition-transform hover:-translate-y-0.5 dark:border-white/10 dark:bg-white/[0.06]"
              >
                <div className="relative size-9 overflow-hidden rounded-xl bg-[#f4f2ec] p-0.5 dark:bg-white/[0.08]">
                  <img src={thumbnailUrl(garment.frontProcessedUrl, 160)} alt="" loading="lazy" decoding="async" className="size-full object-contain" />
                  <span className="absolute bottom-0 right-0 rounded-tl-md bg-black/60 px-1 font-mono text-[7.5px] font-bold text-white">
                    {idx + 1}
                  </span>
                </div>
                <div className="min-w-0">
                  <p className="truncate max-w-32 text-[11px] font-bold text-ink">{garment.name}</p>
                </div>
                <button
                  type="button"
                  onClick={() => selectGarment(garment.category, garment.id)}
                  className="grid size-6 place-items-center rounded-full text-ink/35 transition hover:bg-red-50 hover:text-red-600"
                  aria-label={t('Bỏ {0} khỏi bộ đồ', garment.name)}
                  title={t('Bỏ món này')}
                >
                  <X size={12} />
                </button>
              </div>
            ))}
            {kocItems.map((item, idx) => (
              <div
                key={`koc-${item.position}`}
                className="flex shrink-0 items-center gap-2.5 rounded-2xl border border-amber-200 bg-white/85 p-1.5 pr-3 text-xs font-bold text-ink shadow-2xs backdrop-blur-sm transition-transform hover:-translate-y-0.5 dark:border-amber-400/25 dark:bg-white/[0.06]"
              >
                <div className="relative size-9 overflow-hidden rounded-xl bg-[#f4f2ec] p-0.5 dark:bg-white/[0.08]">
                  <img src={item.product.imageUrl} alt="" loading="lazy" decoding="async" referrerPolicy="no-referrer" className="size-full object-contain" />
                  <span className="absolute bottom-0 right-0 rounded-tl-md bg-black/60 px-1 font-mono text-[7.5px] font-bold text-white">
                    {selected.length + idx + 1}
                  </span>
                </div>
                <div className="min-w-0">
                  <p className="truncate max-w-32 text-[11px] font-bold text-ink">{item.label}</p>
                  <p className="text-[9px] font-bold text-amber-800">{t('Từ bài KOC')}</p>
                </div>
                <button
                  type="button"
                  onClick={() => toggleKocItem(item.position)}
                  className="grid size-6 place-items-center rounded-full text-ink/35 transition hover:bg-red-50 hover:text-red-600"
                  aria-label={t('Bỏ {0} khỏi bộ đồ', item.label)}
                  title={t('Bỏ món này')}
                >
                  <X size={12} />
                </button>
              </div>
            ))}
            {sampleLook && (
              <div className="flex shrink-0 items-center gap-2.5 rounded-2xl border border-sage-300 bg-white/85 p-1.5 pr-3 text-xs font-bold text-ink shadow-2xs backdrop-blur-sm dark:border-white/15 dark:bg-white/[0.06]">
                <div className="size-9 overflow-hidden rounded-xl bg-[#f4f2ec] p-0.5 dark:bg-white/[0.08]">
                  <img src={sampleLookImagePath(sampleLook)} alt="" loading="lazy" decoding="async" className="size-full object-contain" />
                </div>
                <div className="min-w-0">
                  <p className="truncate max-w-32 text-[11px] font-bold text-ink">{t('Bộ phối sẵn')}</p>
                  <p className="text-[9px] font-bold text-ink/50">{t('Từ Tủ đồ mẫu')}</p>
                </div>
                <button
                  type="button"
                  onClick={() => setSampleLook(null)}
                  className="grid size-6 place-items-center rounded-full text-ink/35 transition hover:bg-red-50 hover:text-red-600"
                  aria-label={t('Bỏ {0} khỏi bộ đồ', t('Bộ phối sẵn'))}
                  title={t('Bỏ món này')}
                >
                  <X size={12} />
                </button>
              </div>
            )}
          </div>
        ) : (
          <p className="text-xs text-ink/40 py-1">{t('Chưa có món nào được chọn. Hãy chuẩn bị đồ trong tủ đồ.')}</p>
        )}
      </div>

      {lightboxImage && (
        <ImageLightbox
          open={Boolean(lightboxImage)}
          src={lightboxImage.src}
          alt={lightboxImage.alt}
          onClose={() => setLightboxImage(null)}
        />
      )}
    </section>
  )
}
