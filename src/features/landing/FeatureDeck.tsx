import type { LandingCopy } from './landing-copy'
import { useAdaptiveLayout } from '../../shared/hooks/useAdaptiveLayout'
import { useEffect, useRef, useState, type CSSProperties, type PointerEvent } from 'react'
import { Bookmark, Camera, ChevronLeft, ChevronRight, CloudSun, Heart, Layers, Palette, Shirt } from 'lucide-react'

type GalleryCard = {
  id: string
  icon: typeof Camera
  gradient: string
}

const CARDS: GalleryCard[] = [
  { id: '01', icon: Camera, gradient: 'linear-gradient(170deg, #9B93E8 0%, #5248B8 52%, #1C1742 100%)' },
  { id: '02', icon: CloudSun, gradient: 'linear-gradient(170deg, #B5E0CE 0%, #4E8F7B 54%, #132923 100%)' },
  { id: '03', icon: Palette, gradient: 'linear-gradient(170deg, #E3A78E 0%, #B35638 54%, #3B170D 100%)' },
  { id: '04', icon: Shirt, gradient: 'linear-gradient(170deg, #D5DAE2 0%, #7F8794 54%, #202329 100%)' },
  { id: '05', icon: Layers, gradient: 'linear-gradient(170deg, #E8CE82 0%, #B88B2B 54%, #382707 100%)' },
  { id: '06', icon: Heart, gradient: 'linear-gradient(170deg, #AFC8E8 0%, #4F78B0 54%, #15243B 100%)' },
  { id: '07', icon: Bookmark, gradient: 'linear-gradient(170deg, #DFBC8E 0%, #9E633A 54%, #331B0E 100%)' },
]

const TOTAL = CARDS.length
const LAST = TOTAL - 1
/** Thẻ hiện ở giữa khi mới mở: "Thử đồ bằng AI" (bước 4). */
const START_INDEX = 3
const SERIF = 'Cambria, "Times New Roman", "Noto Serif", serif'
/** Số thẻ trượt qua một khoảng kéo bằng chừng này (tỉ lệ bề ngang thẻ). */
const DRAG_STEP = 0.55

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value))
const pad = (n: number) => String(n).padStart(2, '0')

/**
 * Tư thế của một thẻ theo khoảng cách có dấu `d` tới thẻ đang chọn (số thực, d = 0 là thẻ ở giữa).
 * Kiểu xấp bài xoè quạt: bên trái là các thẻ đã xem, xoè rộng và hạ thấp dần; bên phải là các thẻ sắp tới, xếp sát phía sau.
 */
function pose(d: number, w: number, h: number) {
  const abs = Math.abs(d)
  const first = Math.min(abs, 1)
  const rest = Math.max(0, abs - 1)
  const side = d < 0 ? -1 : 1
  const x = d < 0
    ? -w * (0.52 * first + 0.25 * rest)
    : w * (0.58 * first + 0.12 * rest)
  const y = d < 0
    ? h * (0.11 * first + 0.07 * rest)
    : h * (0.1 * first + 0.045 * rest)
  const rotate = side * (3.2 * first + 2.2 * rest)
  const scale = 1 - 0.035 * first - 0.03 * rest
  const opacity = abs > 3 ? Math.max(0, 1 - (abs - 3) * 1.2) : 1 - 0.1 * Math.min(abs, 3)
  return { x, y, rotate, scale, opacity }
}

export function FeatureDeck({ night = false, copy }: { night?: boolean; copy: LandingCopy }) {
  const { compact, reducedMotion } = useAdaptiveLayout()
  const cards = CARDS.map((card, index) => ({ ...card, ...copy.cards[index] }))
  // Trên desktop, thẻ co theo chiều cao màn hình để tiêu đề, xấp thẻ và nút điều khiển luôn vừa một màn
  // (cao 827px thì thẻ đạt tối đa 450px).
  const [viewportHeight, setViewportHeight] = useState(() => (typeof window === 'undefined' ? 900 : window.innerHeight))
  useEffect(() => {
    const update = () => setViewportHeight(window.innerHeight)
    window.addEventListener('resize', update)
    return () => window.removeEventListener('resize', update)
  }, [])
  const h = compact ? 318 : clamp(viewportHeight - 378, 320, 450)
  const w = compact ? 212 : Math.round(h * (2 / 3))

  // `position` là vị trí liên tục (số thực) của thẻ đang ở giữa; kéo tay thì đi theo tay, thả ra thì trượt vào thẻ gần nhất.
  const [position, setPosition] = useState(START_INDEX)
  const [activeIndex, setActiveIndex] = useState(START_INDEX)
  const [dragging, setDragging] = useState(false)

  const positionRef = useRef(START_INDEX)
  const rafRef = useRef(0)
  const dragRef = useRef({ down: false, moved: false, startX: 0, startPosition: 0, lastX: 0, lastT: 0, vel: 0 })

  useEffect(() => () => cancelAnimationFrame(rafRef.current), [])

  const apply = (value: number) => {
    positionRef.current = value
    setPosition(value)
    setActiveIndex(clamp(Math.round(value), 0, LAST))
  }

  const animateTo = (target: number) => {
    cancelAnimationFrame(rafRef.current)
    const destination = clamp(Math.round(target), 0, LAST)
    if (reducedMotion) { apply(destination); return }
    const step = () => {
      const diff = destination - positionRef.current
      if (Math.abs(diff) < 0.003) { apply(destination); return }
      apply(positionRef.current + diff * 0.15)
      rafRef.current = requestAnimationFrame(step)
    }
    rafRef.current = requestAnimationFrame(step)
  }

  const moveBy = (delta: number) => animateTo(Math.round(positionRef.current) + delta)

  const onPointerDown = (event: PointerEvent<HTMLDivElement>) => {
    if (event.button !== 0 || (event.target as HTMLElement).closest('button')) return
    cancelAnimationFrame(rafRef.current)
    dragRef.current = { down: true, moved: false, startX: event.clientX, startPosition: positionRef.current, lastX: event.clientX, lastT: performance.now(), vel: 0 }
  }

  const onPointerMove = (event: PointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current
    if (!drag.down) return
    const dx = event.clientX - drag.startX
    if (!drag.moved) {
      if (Math.abs(dx) < 6) return
      drag.moved = true
      setDragging(true)
      // Chỉ bắt con trỏ khi đã thật sự kéo, để cú bấm thường vẫn tới được từng thẻ.
      event.currentTarget.setPointerCapture(event.pointerId)
    }
    const now = performance.now()
    const stepPx = w * DRAG_STEP
    drag.vel = -(event.clientX - drag.lastX) / stepPx / Math.max(8, now - drag.lastT)
    drag.lastX = event.clientX
    drag.lastT = now
    // Kéo quá hai đầu thì nặng tay dần (không dừng cứng).
    const raw = drag.startPosition - dx / stepPx
    const over = raw < 0 ? raw : raw > LAST ? raw - LAST : 0
    apply(over ? clamp(raw - over * 0.65, -0.4, LAST + 0.4) : raw)
  }

  const onPointerUp = (event: PointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current
    if (!drag.down) return
    drag.down = false
    if (!drag.moved) return
    setDragging(false)
    if (event.currentTarget.hasPointerCapture(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId)
    // Quán tính nhẹ rồi bắt vào thẻ gần nhất. Cờ `moved` giữ tới sau cú click do trình duyệt sinh ra.
    animateTo(positionRef.current + drag.vel * 220)
    window.setTimeout(() => { dragRef.current.moved = false }, 0)
  }

  const current = cards[activeIndex]
  const atStart = activeIndex === 0
  const atEnd = activeIndex === LAST
  const ink = night ? 'text-[#F5F5F5]' : 'text-[#241F1B]'
  const roundButton = `grid size-10 place-items-center rounded-full transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#D4A86A] disabled:cursor-default disabled:opacity-30 ${
    night ? 'bg-white/10 text-[#F5F5F5] enabled:hover:bg-white/20' : 'bg-black/[0.06] text-[#241F1B] enabled:hover:bg-black/10'
  }`

  return (
    <section
      id="how-it-works"
      aria-label={copy.features}
      className={`relative z-10 flex sm:min-h-[calc(100dvh-62px)] flex-col justify-center overflow-hidden bg-transparent py-16 sm:py-24 transition-colors duration-700 ${ink}`}
    >
      <div className="mx-auto w-full max-w-6xl px-4 text-center sm:px-6">
        <h2 className="mt-1.5 font-display text-xl font-bold tracking-tight sm:text-2xl">{copy.featureTitle}</h2>
      </div>

      {/* Xấp thẻ xoè quạt: kéo ngang, bấm vào thẻ bên cạnh, hoặc dùng phím mũi tên */}
      <div
        role="region"
        aria-roledescription="carousel"
        aria-label={copy.carousel}
        tabIndex={0}
        onKeyDown={(event) => {
          if (event.key === 'ArrowLeft') { event.preventDefault(); moveBy(-1) }
          if (event.key === 'ArrowRight') { event.preventDefault(); moveBy(1) }
        }}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
        className={`relative mx-auto mt-1 w-full max-w-5xl select-none touch-pan-y outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#D4A86A] ${dragging ? 'cursor-grabbing' : 'cursor-grab'}`}
        style={{ height: h + (compact ? 84 : 120) }}
      >
        {cards.map((card, index) => {
          const d = index - position
          const abs = Math.abs(d)
          const p = pose(d, w, h)
          const hidden = abs > 4
          const Icon = card.icon
          const style: CSSProperties = {
            width: w,
            height: h,
            left: '50%',
            top: compact ? 4 : 10,
            marginLeft: -w / 2,
            background: card.gradient,
            transformOrigin: '50% 100%',
            transform: `translate3d(${p.x.toFixed(1)}px, ${p.y.toFixed(1)}px, 0) rotate(${p.rotate.toFixed(2)}deg) scale(${p.scale.toFixed(3)})`,
            opacity: hidden ? 0 : p.opacity,
            zIndex: 100 - Math.round(abs * 10),
            pointerEvents: hidden ? 'none' : 'auto',
            willChange: reducedMotion ? undefined : 'transform, opacity',
          }
          return (
            <article
              key={card.id}
              aria-hidden={abs > 0.5 || undefined}
              onClick={() => {
                if (dragRef.current.moved || abs < 0.25) return
                animateTo(index)
              }}
              className={`group absolute flex flex-col justify-between overflow-hidden rounded-[22px] p-4 shadow-[0_22px_44px_rgba(24,18,12,0.2),0_2px_6px_rgba(24,18,12,0.12)] ring-1 ring-black/10 sm:p-5 ${abs > 0.25 ? 'cursor-pointer' : ''}`}
              style={style}
            >
              <div className="flex items-start justify-between gap-2 text-white/85 transition-opacity duration-300" style={{ opacity: Math.max(0, 1 - abs * 1.6) }}>
                <span className="text-[11px] font-medium">{card.tag}</span>
                <span className="font-mono text-[10px] tracking-wide text-white/70">no. {card.id}</span>
              </div>

              <div className="flex flex-1 items-center justify-center">
                <div className="flex size-16 items-center justify-center rounded-2xl border border-white/20 bg-white/15 text-white shadow-inner transition-transform duration-300 group-hover:scale-105 sm:size-20">
                  <Icon size={32} strokeWidth={1.75} />
                </div>
              </div>

              {/* L6: chữ của thẻ phía sau mờ dần để không chồng lên chữ thẻ đang xem. */}
              <div className="text-left transition-opacity duration-300" style={{ opacity: Math.max(0, 1 - abs * 1.6) }}>
                <h3 className="font-display text-lg font-bold leading-tight tracking-tight text-white sm:text-xl">{card.title}</h3>
                <p className="mt-1.5 line-clamp-3 text-xs italic leading-relaxed text-white/80 sm:text-[13px]" style={{ fontFamily: SERIF }}>{card.desc}</p>
              </div>
            </article>
          )
        })}
      </div>

      {/* Điều khiển dưới xấp thẻ: ‹ tên mục + số thứ tự › */}
      <div className="mx-auto mt-1 flex w-full max-w-sm items-center justify-between gap-4 px-4">
        <button type="button" aria-label={copy.previousFeature} disabled={atStart} onClick={() => moveBy(-1)} className={roundButton}><ChevronLeft size={18} /></button>
        <div className="min-w-0 text-center" aria-live="polite">
          <p key={current.id} className="deck-label truncate font-display text-base font-medium">{current.title}</p>
          <p className={`mt-0.5 font-mono text-[11px] tracking-[0.18em] ${night ? 'text-[#F5F5F5]/50' : 'text-[#241F1B]/45'}`}>{pad(activeIndex + 1)} / {pad(TOTAL)}</p>
        </div>
        <button type="button" aria-label={copy.nextFeature} disabled={atEnd} onClick={() => moveBy(1)} className={roundButton}><ChevronRight size={18} /></button>
      </div>
    </section>
  )
}
