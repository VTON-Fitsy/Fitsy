import type { LandingCopy } from './landing-copy'
import { Reveal } from './Reveal'

type ClosingProps = {
  copy: LandingCopy
  night?: boolean
  /** L8: nút hành động cuối trang (thử ngay / vào app). */
  onAction?: () => void
}

/**
 * Khối kết thúc trang: ảnh tủ đồ kính trải kín bề ngang làm nền (hơi mờ, hoà vào nền trang nhờ multiply,
 * bốn mép mờ dần nên không có khung) và chữ ở phía trước. Ảnh nằm trong `public/showcase/`.
 */
const EDGE_FADE = 'linear-gradient(to right, transparent 0%, #000 4%, #000 96%, transparent 100%), linear-gradient(to bottom, transparent 0%, #000 2%, #000 98%, transparent 100%)'

export function MeshCta({ copy, night = false, onAction }: ClosingProps) {
  return (
    <section className={`relative isolate flex min-h-[26rem] flex-col items-center justify-center overflow-hidden bg-transparent px-6 py-24 text-center transition-colors duration-700 sm:min-h-[calc(100dvh-62px)] ${night ? 'text-[#F5F5F5]' : 'text-[#241F1B]'}`}>
      <div aria-hidden="true" className="pointer-events-none absolute inset-0 -z-10">
        <img
          src="/showcase/closing-wardrobe.webp"
          alt=""
          loading="lazy"
          draggable={false}
          className={`absolute left-1/2 top-1/2 h-[74%] w-auto max-w-none -translate-x-1/2 -translate-y-1/2 sm:h-[80%] ${night ? 'opacity-70 mix-blend-screen [filter:invert(1)_hue-rotate(180deg)_blur(1.5px)]' : 'opacity-95 mix-blend-multiply blur-[1.5px]'}`}
          style={{ WebkitMaskImage: EDGE_FADE, maskImage: EDGE_FADE, WebkitMaskComposite: 'source-in', maskComposite: 'intersect' }}
        />
        <div className={`absolute inset-0 ${night ? 'bg-[radial-gradient(ellipse_at_center,rgba(0,0,0,0.78)_0%,rgba(0,0,0,0.45)_30%,rgba(0,0,0,0)_62%)]' : 'bg-[radial-gradient(ellipse_at_center,rgba(243,238,231,0.82)_0%,rgba(243,238,231,0.5)_30%,rgba(243,238,231,0)_62%)]'}`} />
      </div>

      <Reveal y={24} duration={700}>
        <h2
          className="mx-auto max-w-3xl whitespace-pre-line font-display text-[1.75rem] font-bold leading-[1.24] tracking-[-0.01em] sm:text-[2.65rem] lg:text-[3.1rem]"
        >
          {copy.closing}
        </h2>
        <p className={`mx-auto mt-4 max-w-md text-[13px] leading-relaxed sm:text-[15px] ${night ? 'text-[#F5F5F5]/90' : 'text-[#241F1B]/85'}`}>
          {copy.closingDetail}
        </p>
        {onAction && (
          <button
            type="button"
            onClick={onAction}
            className={`mt-7 inline-flex min-h-[44px] items-center rounded-full px-7 py-3 text-xs font-bold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#D4A86A] ${night ? 'bg-[#F5F5F5] text-[#241F1B] hover:bg-white' : 'bg-[#241F1B] text-[#FAF8F4] hover:bg-[#171310]'}`}
          >{copy.tryNow}</button>
        )}
      </Reveal>
    </section>
  )
}

const LETTERS = ['F', 'I', 'T', 'S', 'Y']

/**
 * Chữ FITSY khổng lồ, mờ dần xuống đáy trang.
 * Mỗi chữ nhích lên một chút khi rê chuột qua.
 */
export function GiantWordmark({ night = false }: { night?: boolean }) {
  return (
    <div aria-hidden="true" className="relative mx-auto h-[7.5rem] max-w-[88rem] select-none overflow-hidden sm:h-[13rem] lg:h-[17rem]">
      <div
        className={`flex items-start justify-center font-display font-extrabold leading-[0.85] tracking-tighter ${
          night ? 'text-[#F5F5F5]/[0.08]' : 'text-[#241F1B]/[0.08]'
        }`}
        style={{
          fontSize: 'clamp(6rem, 27vw, 24rem)',
          WebkitMaskImage: 'linear-gradient(to bottom, #000 35%, transparent 95%)',
          maskImage: 'linear-gradient(to bottom, #000 35%, transparent 95%)',
        }}
      >
        {LETTERS.map((letter, index) => (
          <span
            key={letter + index}
            className={`relative inline-block transition-[transform,color] duration-500 ease-[cubic-bezier(0.22,1,0.36,1)] hover:-translate-y-2 motion-reduce:!transition-none ${
              night ? 'hover:text-[#D4A86A]/25' : 'hover:text-[#8C6239]/25'
            }`}
          >
            {letter}
          </span>
        ))}
      </div>
    </div>
  )
}
