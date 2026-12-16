import { useCallback, useEffect, useRef, useState, type PointerEvent } from 'react'
import { ChevronLeft, ChevronRight, Pause, Play } from 'lucide-react'
import { useAdaptiveLayout } from '../../shared/hooks/useAdaptiveLayout'
import type { LandingCopy, LandingLanguage } from './landing-copy'
import { runwayNames } from './runway-copy'

/**
 * Section "Sàn diễn" theo bố cục lookbook Odaline:
 * - Sidebar trái: danh sách món của cả bộ sưu tập, tự trượt tới các món của bộ đang chọn.
 * - Sân khấu: người mẫu xếp hàng chéo lùi về bên phải (xa hơn = nhỏ hơn, cao hơn, mờ hơn).
 *   Chuyển bộ: người đứng đầu phình to, trôi sang trái và tan đi; cả hàng tiến lên một bậc.
 * - Góc phải: tên bộ hiện từng chữ, "LOOK 0x" lăn số kiểu đồng hồ, thanh tiến độ tự chạy.
 *
 * Ảnh (đã tách nền, WebP trong suốt) nằm ở `public/showcase/runway/`: `look-XX.webp` là người mẫu,
 * `items/XX-<món>.webp` là ảnh sản phẩm từng món hiện ở sidebar.
 */

export type RunwayItem = { name: string; src: string; slug: string }
export type RunwayLook = { title: string; image: string; items: RunwayItem[] }

const pad2 = (n: number) => String(n).padStart(2, '0')
const look = (n: number) => `/showcase/runway/look-${pad2(n)}.webp`
const items = (n: number, list: [slug: string, name: string][]): RunwayItem[] =>
  list.map(([slug, name]) => ({ name, slug, src:`/showcase/runway/items/${pad2(n)}-${slug}.webp` }))

export const RUNWAY_LOOKS: RunwayLook[] = [
  {
    title: 'Sơ mi khoác xanh rêu',
    image: look(1),
    items: items(1, [['overshirt', 'Áo sơ mi khoác xanh rêu'], ['sweatshirt', 'Áo nỉ xám'], ['chinos', 'Quần kaki xanh navy'], ['backpack', 'Balo vải xanh rêu'], ['cap', 'Mũ lưỡi trai navy'], ['sneakers', 'Giày vải kem']]),
  },
  {
    title: 'Gió nhẹ & jeans xanh',
    image: look(2),
    items: items(2, [['windbreaker', 'Áo gió có mũ màu be'], ['henley', 'Áo henley vải tổ ong'], ['jeans', 'Quần jeans xanh'], ['beltbag', 'Túi đeo hông đen'], ['sunglasses', 'Kính râm đen'], ['sneakers', 'Giày sneaker xám']]),
  },
  {
    title: 'Sơ mi kẻ & short linen',
    image: look(3),
    items: items(3, [['hat', 'Mũ cói rộng vành'], ['shirt', 'Sơ mi kẻ sọc xanh'], ['shorts', 'Quần short linen trắng'], ['sandals', 'Dép quai chéo da nâu'], ['earrings', 'Khuyên tai vòng vàng']]),
  },
  {
    title: 'Khoác hồng & váy tầng',
    image: look(4),
    items: items(4, [['cap', 'Mũ nồi be'], ['jacket', 'Áo khoác hồng lót caro'], ['dress', 'Váy thun trắng xếp tầng'], ['socks', 'Tất ren kem'], ['boots', 'Bốt da lộn khóa cài'], ['earrings', 'Khuyên tai vòng bạc']]),
  },
  {
    title: 'Blazer đen & váy len',
    image: look(5),
    items: items(5, [['blazer', 'Áo blazer đen hai hàng khuy'], ['dress', 'Váy len cổ lọ màu kem'], ['bag', 'Túi đeo vai đen'], ['sneakers', 'Giày sneaker đế dày kem']]),
  },
  {
    title: 'Áo phao & quần caro',
    image: look(6),
    items: items(6, [['puffer', 'Áo phao trần trám xanh lá'], ['gloves', 'Găng tay hở ngón xám'], ['trousers', 'Quần caro đen trắng'], ['boots', 'Bốt chelsea đen']]),
  },
  {
    title: 'Linen mùa hè',
    image: look(7),
    items: items(7, [['shirt', 'Sơ mi linen cổ bẻ xanh xám'], ['tank', 'Áo ba lỗ trắng'], ['shorts', 'Quần short linen dây rút'], ['belt', 'Thắt lưng da tết'], ['bracelet', 'Vòng tay da tết'], ['espadrilles', 'Giày lười da lộn'], ['sunglasses', 'Kính râm đồi mồi']]),
  },
  {
    title: 'Len bạc hà & váy voan',
    image: look(8),
    items: items(8, [['knit', 'Áo len dệt lỗ bạc hà'], ['skirt', 'Chân váy voan tầng xanh cổ vịt'], ['slingbacks', 'Giày slingback kem']]),
  },
  {
    title: 'Polo len kem',
    image: look(9),
    items: items(9, [['polo', 'Áo polo len gân màu kem'], ['trousers', 'Quần âu xếp ly màu be'], ['sneakers', 'Giày sneaker da trắng'], ['sunglasses', 'Kính râm đen']]),
  },
  {
    title: 'Trench ngắn & sơ mi tím',
    image: look(10),
    items: items(10, [['trench', 'Áo trench ngắn màu be'], ['blouse', 'Áo sơ mi tím nhạt'], ['trousers', 'Quần âu lửng màu kem'], ['bag', 'Túi đeo vai da nâu'], ['slingbacks', 'Giày slingback mũi nhọn nâu'], ['scarf', 'Khăn lụa họa tiết hoa']]),
  },
]

const AUTOPLAY_MS = 3400
const MOVE_MS = 1050
/** Kéo một đoạn bằng chừng này (tỉ lệ bề ngang sân khấu) thì hàng tiến/lùi đúng một bộ. */
const DRAG_STEP = 0.26
const EASE = 'cubic-bezier(0.65, 0, 0.35, 1)'

/** Vị trí từng bậc trong hàng: tâm X (tỉ lệ bề ngang), đáy (tỉ lệ chiều cao), tỉ lệ thu nhỏ, độ mờ. */
const SLOTS = [
  { x: 0.27, bottom: 0.04, scale: 1, blur: 0, opacity: 1 },
  { x: 0.52, bottom: 0.1, scale: 0.7, blur: 0, opacity: 1 },
  { x: 0.65, bottom: 0.14, scale: 0.58, blur: 1.5, opacity: 0.92 },
  { x: 0.76, bottom: 0.17, scale: 0.5, blur: 3.5, opacity: 0.7 },
  { x: 0.85, bottom: 0.19, scale: 0.44, blur: 6, opacity: 0.5 },
  { x: 0.93, bottom: 0.21, scale: 0.4, blur: 8, opacity: 0.3 },
]
/** Bậc "rời sân khấu": to hơn, lệch trái và tan đi (không làm mờ). */
const EXIT = { x: 0.06, bottom: -0.02, scale: 1.22, blur: 0, opacity: 0 }

type Slot = (typeof SLOTS)[number]
const HIDDEN_BACK: Slot = { ...SLOTS[SLOTS.length - 1], opacity: 0 }
const mod = (n: number, m: number) => ((n % m) + m) % m
const lerp = (a: number, b: number, t: number) => a + (b - a) * t
const mixSlot = (a: Slot, b: Slot, t: number): Slot => ({
  x: lerp(a.x, b.x, t),
  bottom: lerp(a.bottom, b.bottom, t),
  scale: lerp(a.scale, b.scale, t),
  blur: lerp(a.blur, b.blur, t),
  opacity: lerp(a.opacity, b.opacity, t),
})
/** Vị trí ở bậc lẻ d (khi đang kéo): -1 = EXIT, 0 = đứng đầu, 1 = bậc kế... nội suy giữa hai bậc liền nhau. */
function slotAt(d: number): Slot {
  if (d < 0) return mixSlot(EXIT, SLOTS[0], d + 1)
  const i = Math.floor(d)
  const at = (n: number) => (n < SLOTS.length ? SLOTS[n] : HIDDEN_BACK)
  return mixSlot(at(i), at(i + 1), d - i)
}

/** Một chữ số lăn dọc tới giá trị mới (cột 0-9 trượt trong khung cao 1em). */
function RollingDigit({ value, reduce }: { value: number; reduce: boolean }) {
  return (
    <span className="relative inline-block h-[1em] overflow-hidden align-top leading-none" aria-hidden="true">
      <span
        className="flex flex-col"
        style={{
          transform: `translateY(-${value}em)`,
          transition: reduce ? 'none' : `transform 700ms ${EASE}`,
        }}
      >
        {Array.from({ length: 10 }, (_, digit) => (
          <span key={digit} className="block h-[1em] leading-none">{digit}</span>
        ))}
      </span>
    </span>
  )
}

/** Tách theo chữ hiển thị (giữ dấu tiếng Việt dính với chữ cái), không theo code point. */
function splitGraphemes(text: string): string[] {
  const normalized = text.normalize('NFC')
  const Segmenter = (Intl as unknown as { Segmenter?: new (locale: string, options: { granularity: 'grapheme' }) => { segment: (input: string) => Iterable<{ segment: string }> } }).Segmenter
  if (Segmenter) return Array.from(new Segmenter('vi', { granularity: 'grapheme' }).segment(normalized), (part) => part.segment)
  return Array.from(normalized)
}

/** Tên bộ hiện dần từng chữ (mờ → rõ, trồi nhẹ), chạy lại mỗi lần đổi bộ. */
function LetterReveal({ text, reduce }: { text: string; reduce: boolean }) {
  return (
    <span key={text} className="inline-block">
      {/* L7: trình đọc màn hình đọc cả tên một lần, không đọc từng chữ. */}
      <span className="sr-only">{text}</span>
      {splitGraphemes(text).map((char, index) => (
        <span
          key={index}
          aria-hidden="true"
          className={reduce ? 'inline-block' : 'runway-letter inline-block'}
          style={{ animationDelay: `${180 + index * 38}ms` }}
        >
          {char === ' ' ? ' ' : char}
        </span>
      ))}
    </span>
  )
}

export function RunwayShowcase({ onTryNow, copy, language, night = false, suspended = false }: {
  onTryNow?: (lookIndex?: number) => void
  copy: LandingCopy
  language: LandingLanguage
  night?: boolean
  /** L5: dừng tự chuyển khi có hộp thoại phủ lên trang. */
  suspended?: boolean
}) {
  const translated = language === 'vi' ? null : runwayNames[language]
  const looks = RUNWAY_LOOKS.map((look, index) => {
    const [title, names] = translated?.[index] ?? [look.title, []]
    return { ...look, title, items: look.items.map((item, position) => ({ ...item, name: names[position] ?? item.name })) }
  })
  const count = looks.length
  const { reducedMotion: reduce, finePointer } = useAdaptiveLayout()
  const [active, setActive] = useState(0)
  /** Bộ vừa rời sân khấu: đang chạy hiệu ứng "tan sang trái". */
  const [leaving, setLeaving] = useState<number | null>(null)
  /** Bộ đang tắt transition một nhịp để đặt vị trí khởi đầu (về cuối hàng hoặc từ EXIT đi vào). */
  const [snapping, setSnapping] = useState<number | null>(null)
  /** Bộ vừa được gọi lùi từ EXIT vào SLOTS[0]. */
  const [enteringFromExit, setEnteringFromExit] = useState<number | null>(null)
  const [paused, setPaused] = useState(false)
  const [interacting, setInteracting] = useState(false)
  const [stage, setStage] = useState({ w: 0, h: 0 })
  const [cursor, setCursor] = useState<{ x: number; y: number } | null>(null)
  const [cursorPressed, setCursorPressed] = useState(false)
  const stageRef = useRef<HTMLDivElement>(null)
  const activeRef = useRef(0)
  const timers = useRef<number[]>([])
  /**
   * Kéo chuột / vuốt ngang kiểu thẻ Tính năng: `drag` là độ lệch liên tục (đơn vị: số bộ) so với `active`,
   * cả hàng người mẫu trượt theo tay giữa các bậc; nhả ra thì có quán tính rồi bắt vào bộ gần nhất.
   * `null` = không kéo, hàng đứng đúng bậc và dùng hiệu ứng chuyển bộ thường.
   */
  const [drag, setDrag] = useState<number | null>(null)
  const [isDragging, setIsDragging] = useState(false)
  const dragStart = useRef<{ x: number; y: number } | null>(null)
  const dragTrack = useRef({ startPos: 0, lastX: 0, lastT: 0, vel: 0 })
  const dragPos = useRef(0)
  const settleRaf = useRef(0)
  const suppressClick = useRef(false)

  useEffect(() => {
    activeRef.current = active
  }, [active])

  useEffect(() => {
    const el = stageRef.current
    if (!el) return
    const update = () => setStage({ w: el.clientWidth, h: el.clientHeight })
    update()
    if (typeof ResizeObserver === 'undefined') return
    const observer = new ResizeObserver(update)
    observer.observe(el)
    return () => observer.disconnect()
  }, [])

  useEffect(() => () => {
    timers.current.forEach((id) => window.clearTimeout(id))
    cancelAnimationFrame(settleRaf.current)
  }, [])

  /** Bỏ trạng thái kéo dở (khi bấm nút / tự chuyển bộ chen vào lúc hàng đang bắt về). */
  const stopDrag = () => {
    cancelAnimationFrame(settleRaf.current)
    dragPos.current = 0
    setDrag(null)
  }

  const clearTimers = () => {
    timers.current.forEach((id) => window.clearTimeout(id))
    timers.current = []
  }

  const goTo = useCallback((targetIndex: number) => {
    const current = activeRef.current
    if (targetIndex === current) return
    stopDrag()
    clearTimers()
    activeRef.current = targetIndex
    setEnteringFromExit(null)
    setSnapping(null)
    setLeaving(reduce ? null : current)
    setActive(targetIndex)
    if (reduce) return

    timers.current.push(window.setTimeout(() => {
      setLeaving(null)
      setSnapping(current)
      timers.current.push(window.setTimeout(() => setSnapping(null), 50))
    }, MOVE_MS))
  }, [reduce])

  const next = useCallback(() => {
    goTo((activeRef.current + 1) % count)
  }, [count, goTo])

  const prev = useCallback(() => {
    const current = activeRef.current
    const target = (current - 1 + count) % count
    stopDrag()
    clearTimers()
    activeRef.current = target
    setLeaving(null)
    setSnapping(target)
    setEnteringFromExit(target)
    setActive(target)
    if (reduce) {
      setEnteringFromExit(null)
      setSnapping(null)
      return
    }

    requestAnimationFrame(() => {
      requestAnimationFrame(() => {
        setSnapping(null)
        setEnteringFromExit(null)
      })
    })
  }, [count, reduce])

  // Tự chuyển bộ liên tục theo nhịp video mẫu (chỉ dừng khi rê vào nút Thử bộ này).
  useEffect(() => {
    if (paused || suspended || interacting || drag !== null || reduce) return
    const id = window.setTimeout(next, AUTOPLAY_MS)
    return () => window.clearTimeout(id)
  }, [active, paused, suspended, interacting, drag, reduce, next])

  const baseH = stage.h * 0.9
  const baseW = baseH * 0.46

  // Sidebar: mỗi bộ chiếm một đoạn liên tiếp; trượt để món đầu của bộ đang chọn nằm trên cùng.
  const itemStarts = looks.reduce<number[]>((acc, look, index) => {
    acc.push(index === 0 ? 0 : acc[index - 1] + looks[index - 1].items.length)
    return acc
  }, [])
  const allItems = looks.flatMap((look, lookIndex) => look.items.map((entry) => ({ ...entry, lookIndex })))
  /** Bộ đang hiện chữ/sidebar: khi kéo thì theo bộ gần tâm nhất. */
  const shown = drag === null ? active : mod(active + Math.round(drag), count)
  const current = looks[shown]
  const lookNumber = shown + 1

  const onStagePointerMove = (event: PointerEvent<HTMLDivElement>) => {
    if (finePointer) {
      const rect = event.currentTarget.getBoundingClientRect()
      setCursor({ x: event.clientX - rect.left, y: event.clientY - rect.top })
    }
    const start = dragStart.current
    if (!start) return
    const stepPx = Math.max(1, stage.w * DRAG_STEP)
    const dx = event.clientX - start.x
    const dy = event.clientY - start.y
    const now = performance.now()
    if (!isDragging) {
      // Chỉ coi là kéo khi tay đi ngang rõ ràng, để vuốt dọc vẫn cuộn trang bình thường.
      if (Math.abs(dx) < 8 || Math.abs(dx) < Math.abs(dy)) return
      cancelAnimationFrame(settleRaf.current)
      clearTimers()
      setLeaving(null)
      setSnapping(null)
      setEnteringFromExit(null)
      dragTrack.current = { startPos: dragPos.current + dx / stepPx, lastX: event.clientX, lastT: now, vel: 0 }
      setIsDragging(true)
      event.currentTarget.setPointerCapture?.(event.pointerId)
    }
    const track = dragTrack.current
    const pos = track.startPos - dx / stepPx
    track.vel = -(event.clientX - track.lastX) / stepPx / Math.max(8, now - track.lastT)
    track.lastX = event.clientX
    track.lastT = now
    dragPos.current = pos
    setDrag(pos)
  }

  const onStagePointerDown = (event: PointerEvent<HTMLDivElement>) => {
    setCursorPressed(true)
    if (event.button !== 0 || (event.target as HTMLElement).closest('button')) return
    dragStart.current = { x: event.clientX, y: event.clientY }
  }

  const endDrag = (commit: boolean) => {
    setCursorPressed(false)
    dragStart.current = null
    if (!isDragging) return
    setIsDragging(false)
    // Trình duyệt bắn click ngay sau pointerup: chặn đúng cú click đó rồi gỡ cờ.
    suppressClick.current = true
    window.setTimeout(() => { suppressClick.current = false }, 0)

    // Quán tính nhẹ rồi bắt vào bộ gần nhất (như thẻ Tính năng).
    const pos = dragPos.current
    const steps = Math.round(commit ? pos + dragTrack.current.vel * 220 : pos)
    const nextActive = mod(activeRef.current + steps, count)
    activeRef.current = nextActive
    setActive(nextActive)
    dragPos.current = pos - steps
    if (reduce) { stopDrag(); return }
    setDrag(dragPos.current)
    const settle = () => {
      dragPos.current *= 0.84
      if (Math.abs(dragPos.current) < 0.003) { stopDrag(); return }
      setDrag(dragPos.current)
      settleRaf.current = requestAnimationFrame(settle)
    }
    settleRaf.current = requestAnimationFrame(settle)
  }

  /** Thanh tiến độ phân đoạn giống video gốc (dùng ở góc phải trên tablet/desktop, ở hàng nút dưới đáy trên điện thoại). */
  const renderProgress = (className: string) => (
    <div className={`items-center gap-0 sm:gap-1 ${className}`} role="tablist" aria-label={copy.chooseLook}>
      {looks.map((entry, idx) => {
        const isActive = idx === shown
        return (
          <button
            key={entry.image}
            type="button"
            role="tab"
            aria-selected={isActive}
            aria-label={`${copy.look} ${idx + 1} · ${entry.title}`}
            onClick={(event) => { event.stopPropagation(); goTo(idx) }}
            className="group flex min-h-[32px] min-w-[20px] items-center justify-center rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1C1A17]/40 sm:min-h-0 sm:min-w-0 sm:py-1.5"
          >
            <span className={`relative block h-[2px] overflow-hidden rounded-full transition-all duration-500 ${isActive ? 'w-5 bg-[#1C1A17]/20' : 'w-2 bg-[#1C1A17]/15 group-hover:bg-[#1C1A17]/35'}`}>
              {isActive && (
                <span
                  key={`${active}-${paused}`}
                  className="absolute inset-0 origin-left bg-[#1C1A17]"
                  style={{
                    transform: 'scaleX(0)',
                    animation: !reduce && !paused && !suspended && !interacting ? `runway-progress ${AUTOPLAY_MS}ms linear forwards` : 'none',
                  }}
                />
              )}
            </span>
          </button>
        )
      })}
    </div>
  )

  /** Nút trước/sau: màu cố định sáng vì sân khấu luôn sáng, không theo lớp đổi màu của chế độ tối. */
  const navButton = (direction: 'prev' | 'next') => (
    <button
      type="button"
      aria-label={direction === 'prev' ? copy.previous : copy.next}
      onClick={(event) => { event.stopPropagation(); if (direction === 'prev') prev(); else next() }}
      className="hidden size-11 shrink-0 items-center sm:flex justify-center rounded-full border border-[#1C1A17]/15 bg-[#FBF9F5]/85 text-[#1C1A17] shadow-[0_2px_8px_rgba(40,30,20,0.10)] backdrop-blur-md"
    >
      {direction === 'prev' ? <ChevronLeft size={15} /> : <ChevronRight size={15} />}
    </button>
  )

  return (
    <section id="try-on-demo" className="flex sm:min-h-[calc(100dvh-62px)] flex-col justify-center bg-transparent px-4 pb-24 pt-10 sm:px-6 sm:pb-28 sm:pt-12">
      <div className={`mx-auto w-full max-w-6xl overflow-hidden rounded-[1.25rem] border bg-[#F7F5F1] text-[#1C1A17] transition-colors duration-700 sm:rounded-[1.5rem] ${night ? 'border-white/10 shadow-[0_24px_64px_rgba(0,0,0,0.45)]' : 'border-black/[0.06] shadow-[0_24px_64px_rgba(30,24,16,0.10)]'}`}>
        <div className={`flex min-h-12 flex-wrap items-center justify-between gap-2 border-b px-4 text-sm font-semibold transition-colors duration-700 sm:px-6 ${night ? 'border-white/10 bg-[#1B1A18] text-[#F5F5F5]' : 'border-black/[0.08]'}`}>
          <h2>{copy.runway}</h2>
          {!reduce && <button
            type="button"
            className="inline-flex min-h-11 items-center gap-2 rounded px-2 text-xs"
            onClick={() => setPaused(value => !value)}
          >
            {paused ? <Play size={14} aria-hidden="true" /> : <Pause size={14} aria-hidden="true" />}
            {paused ? copy.play : copy.pause}
          </button>}
        </div>

        <div className="flex h-[420px] sm:h-[470px] lg:h-[520px]">
          {/* Sidebar món đồ */}
          <aside className="relative hidden w-[150px] shrink-0 overflow-hidden border-r border-black/[0.05] bg-[#FBFAF8] sm:block lg:w-[176px]" aria-label={`${copy.piecesIn} ${current.title}`}>
            <ul
              className="flex flex-col"
              style={{
                transform: `translateY(calc(-${itemStarts[shown]} * var(--runway-item-h)))`,
                transition: reduce ? 'none' : `transform ${MOVE_MS}ms ${EASE}`,
                ['--runway-item-h' as string]: '168px',
              }}
            >
              {allItems.map((entry, index) => {
                const inLook = entry.lookIndex === shown
                return (
                  <li
                    key={`${entry.lookIndex}-${index}`}
                    className="relative flex h-[168px] shrink-0 flex-col px-3 pb-2.5 pt-2 transition-all duration-700"
                    style={{
                      opacity: inLook ? 1 : 0.35,
                      transform: inLook ? 'scale(1)' : 'scale(0.95)',
                    }}
                    aria-hidden={!inLook}
                    role={inLook ? undefined : 'presentation'}
                  >
                    <div className="mx-auto flex h-[112px] w-full items-center justify-center px-2 py-2">
                      <img src={entry.src} alt="" loading="lazy" draggable={false} className="max-h-full max-w-full object-contain drop-shadow-[0_6px_10px_rgba(40,30,20,0.12)]" />
                    </div>
                    <div className="mt-auto flex items-end justify-between gap-2">
                      <p className="min-w-0 text-xs font-medium leading-snug">{entry.name}</p>
                    </div>
                  </li>
                )
              })}
            </ul>
          </aside>

          {/* Sân khấu */}
          <div
            ref={stageRef}
            role="group"
            aria-label={`${copy.runway} · ${current.title} · ${lookNumber}/${count}`}
            tabIndex={0}
            onClick={(event) => {
              if (suppressClick.current) { suppressClick.current = false; return }
              const rect = event.currentTarget.getBoundingClientRect()
              if (event.clientX - rect.left < rect.width * 0.18) {
                prev()
              } else {
                next()
              }
            }}
            onKeyDown={(event) => {
              if (event.target !== event.currentTarget) return
              if (event.key === 'ArrowRight' || event.key === ' ' || event.key === 'Enter') { event.preventDefault(); next() }
              if (event.key === 'ArrowLeft') { event.preventDefault(); prev() }
            }}
            onFocus={() => setInteracting(true)}
            onBlur={(event) => { if (!event.currentTarget.contains(event.relatedTarget)) setInteracting(false) }}
            onPointerDown={onStagePointerDown}
            onPointerUp={() => endDrag(true)}
            onPointerCancel={() => endDrag(false)}
            onPointerLeave={() => { setCursor(null); if (!isDragging) { setCursorPressed(false); dragStart.current = null } }}
            onPointerMove={onStagePointerMove}
            className={`relative flex-1 touch-pan-y select-none overflow-hidden outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-black/40 ${finePointer ? 'cursor-none' : 'cursor-pointer'}`}
            style={{ background: 'radial-gradient(120% 90% at 35% 80%, #F3EEE7 0%, #ECE6DD 55%, #E4DDD2 100%)' }}
          >
            {/* Sàn: vệt sáng mờ dưới chân hàng người mẫu */}
            <div aria-hidden="true" className="pointer-events-none absolute inset-x-0 bottom-0 h-[38%] bg-gradient-to-t from-[#E7E0D5] to-transparent" />

            {stage.w > 0 && looks.map((look, index) => {
              // Đang kéo: đặt theo bậc lẻ, không transition. Bình thường: đứng đúng bậc, có hiệu ứng chuyển bộ.
              const d = drag === null ? null : mod(index - active - drag + 1, count) - 1
              const slotIndex = d !== null ? Math.round(d)
                : index === leaving || index === enteringFromExit ? -1 : (index - active + count) % count
              const slot = d !== null ? slotAt(d)
                : slotIndex === -1 ? EXIT : SLOTS[Math.min(slotIndex, SLOTS.length - 1)]
              const hiddenBack = d === null && slotIndex >= SLOTS.length
              const x = stage.w * slot.x - baseW / 2
              const y = -stage.h * slot.bottom
              const animate = d === null && !reduce && snapping !== index
              const z = d === null ? (slotIndex === -1 ? 30 : 20 - slotIndex) : d < 0 ? 30 : 20 - Math.floor(d)
              return (
                <div
                  key={look.image}
                  aria-hidden={slotIndex !== 0}
                  className="pointer-events-none absolute bottom-0 left-0"
                  style={{
                    width: baseW,
                    height: baseH,
                    transformOrigin: '50% 100%',
                    transform: `translate3d(${x.toFixed(1)}px, ${y.toFixed(1)}px, 0) scale(${slot.scale})`,
                    filter: slot.blur ? `blur(${slot.blur}px)` : 'none',
                    opacity: hiddenBack ? 0 : slot.opacity,
                    zIndex: z,
                    transition: animate
                      ? `transform ${MOVE_MS}ms ${EASE}, filter ${MOVE_MS}ms ${EASE}, opacity ${slotIndex === -1 ? MOVE_MS * 0.8 : MOVE_MS}ms ${EASE}`
                      : 'none',
                    willChange: 'transform, filter, opacity',
                  }}
                >
                  {/* Bóng đổ dưới chân */}
                  <div className="absolute -bottom-1 left-1/2 h-5 w-[55%] -translate-x-1/2 rounded-[50%] bg-[#5A4632]/25 blur-lg" />
                  <img
                    src={look.image}
                    alt={slotIndex === 0 ? look.title : ''}
                    // P9: chỉ người mẫu đang đứng trước tải ngay; các lượt sau tải khi trình duyệt rảnh.
                    loading={slotIndex === 0 ? 'eager' : 'lazy'}
                    decoding="async"
                    draggable={false}
                    className="relative size-full object-contain object-bottom"
                  />
                </div>
              )
            })}

            {/* Chữ góc dưới phải. Điện thoại: nằm trên một nền mờ và đứng trên hàng nút để không chồng lên người mẫu. */}
            <div className="pointer-events-none absolute bottom-[60px] right-3 z-40 max-w-[calc(100%-24px)] rounded-xl bg-[#F7F5F1]/80 px-3 py-2 text-right shadow-[0_4px_16px_rgba(40,30,20,0.08)] backdrop-blur-md sm:bottom-8 sm:right-8 sm:max-w-none sm:rounded-none sm:bg-transparent sm:p-0 sm:shadow-none sm:backdrop-blur-none">
              <p className="text-[17px] italic leading-none sm:text-[22px]" >
                <LetterReveal text={current.title} reduce={reduce} />
              </p>
              <p className="mt-2 flex items-start justify-end font-display text-[22px] font-light leading-none tracking-[0.3em] sm:text-[38px]" aria-hidden="true">
                <span>{copy.look}&nbsp;</span>
                <RollingDigit value={Math.floor(lookNumber / 10)} reduce={reduce} />
                <RollingDigit value={lookNumber % 10} reduce={reduce} />
              </p>
              <div className="pointer-events-auto mt-2 flex flex-col items-end gap-2 sm:mt-3 sm:flex-row sm:items-center sm:justify-end sm:gap-4">
                <button
                  type="button"
                  onClick={(event) => { event.stopPropagation(); onTryNow?.(shown) }}
                  onPointerEnter={() => setInteracting(true)}
                  onPointerLeave={() => { if (!stageRef.current?.contains(document.activeElement)) setInteracting(false) }}
                  className="min-h-8 text-[9px] font-semibold uppercase tracking-[0.2em] underline underline-offset-4 hover:text-[#6E4BF2] focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-black sm:min-h-0"
                >
                  {copy.tryLook}
                </button>
                {renderProgress('hidden sm:flex')}
              </div>
            </div>

            {/* Nút trước/sau + vạch chỉ số. Điện thoại: chỉ vạch chỉ số ở giữa đáy, không có nút mũi tên (vuốt hoặc chạm để chuyển bộ).
                Tablet trở lên: vạch nằm ở góc phải, hai nút đứng cạnh nhau ở góc trái. Con trỏ chuột dùng vòng tròn theo chuột. */}
            <div className={`absolute inset-x-3 bottom-3 z-40 flex items-center gap-2 sm:inset-x-auto sm:bottom-5 sm:left-4 ${finePointer ? 'justify-end sm:hidden' : 'justify-center sm:justify-start'}`}>
              {!finePointer && navButton('prev')}
              {renderProgress('flex rounded-full bg-[#F7F5F1]/80 px-1 backdrop-blur-md sm:hidden')}
              {!finePointer && navButton('next')}
            </div>

            {/* Con trỏ tuỳ biến: vòng tròn biến hình pill khi bấm / chuyển bộ */}
            {finePointer && cursor && (
              <div
                aria-hidden="true"
                className={`pointer-events-none absolute left-0 top-0 z-50 flex items-center justify-center gap-0.5 rounded-full border border-black/60 text-black/70 transition-[width,height,background-color] duration-300 ${
                  cursorPressed || leaving !== null ? 'h-8 w-14 bg-white/25 backdrop-blur-[1px]' : 'size-9'
                }`}
                style={{
                  transform: `translate3d(${cursor.x - (cursorPressed || leaving !== null ? 28 : 18)}px, ${cursor.y - (cursorPressed || leaving !== null ? 16 : 18)}px, 0)`,
                }}
              >
                <ChevronLeft size={10} strokeWidth={2.5} />
                <ChevronRight size={10} strokeWidth={2.5} />
              </div>
            )}
          </div>
        </div>
      </div>
    </section>
  )
}
