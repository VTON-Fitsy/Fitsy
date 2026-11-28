import { useState, useEffect, useRef } from 'react'
import {
  Sparkles,
  ArrowRight,
  Sun,
  Moon,
} from 'lucide-react'
import type { AuthUser } from '../../types/auth'
import type { AppView } from '../../navigation'
import { BrandLogo } from '../../shared/components/BrandMark'
import { FeatureDeck } from './FeatureDeck'
import { RunwayShowcase } from './RunwayShowcase'
import { GiantWordmark, MeshCta } from './LandingClosing'
import { Magnetic, ScrollProgress, WordRise } from './LandingMotion'

type LandingPageProps = {
  onOpenAuth: (mode?: 'login' | 'register') => void
  currentUser?: AuthUser | null
  onGoToApp?: (view?: AppView) => void
}

function BlindsToggle({ night, onToggle }: { night: boolean; onToggle: () => void }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={night}
      aria-label={night ? 'Tắt chế độ tối' : 'Bật chế độ tối'}
      title={night ? 'Chuyển sang giao diện sáng' : 'Chuyển sang giao diện tối'}
      onClick={onToggle}
      className={`relative h-8 w-[68px] sm:h-9 sm:w-[76px] shrink-0 overflow-hidden rounded-full border shadow-[inset_0_2px_5px_rgba(0,0,0,0.12),0_2px_8px_rgba(0,0,0,0.08)] transition-colors duration-500 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#8C6239] focus-visible:ring-offset-2 ${
        night
          ? 'border-white/15 bg-[#5B4F45]'
          : 'border-black/10 bg-gradient-to-b from-[#EAE2D6] via-[#F6F1E9] to-[#FBF7F0]'
      }`}
    >
      {/* Khung cửa sổ mờ phía sau khi mở rèm */}
      <span
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 grid grid-cols-3 transition-opacity duration-500"
        style={{ opacity: night ? 0.15 : 0.6 }}
      >
        <span className="border-r border-black/[0.08]" />
        <span className="border-r border-black/[0.08]" />
        <span />
      </span>

      {/* Rèm sáo kéo xuống khi chuyển sang chế độ tối */}
      <span
        aria-hidden="true"
        className="absolute inset-x-0 top-0 h-full origin-top bg-[#C5BBA8] transition-transform duration-[650ms] ease-[cubic-bezier(0.22,1,0.36,1)]"
        style={{
          transform: `scaleY(${night ? 1 : 0})`,
          backgroundImage: 'repeating-linear-gradient(to bottom, rgba(0,0,0,0.14) 0 1.5px, transparent 1.5px 5px)',
        }}
      />

      {/* Núm trượt tròn */}
      <span
        aria-hidden="true"
        className="absolute top-[3px] flex size-[24px] sm:size-[28px] items-center justify-center rounded-full bg-[#FAF8F4] shadow-[0_2px_6px_rgba(0,0,0,0.22)] ring-1 ring-black/[0.06] transition-transform duration-500 ease-[cubic-bezier(0.34,1.56,0.64,1)]"
        style={{
          left: 3,
          transform: `translateX(${night ? 38 : 0}px)`,
        }}
      >
        {night ? (
          <Moon size={13} className="text-[#5B4EC7]" />
        ) : (
          <Sun size={13} className="text-[#D99B26]" />
        )}
      </span>
    </button>
  )
}

const SNAP_SECTIONS = [
  { id: 'hero-section', label: 'Giới thiệu' },
  { id: 'try-on-demo', label: 'Sàn diễn' },
  { id: 'how-it-works', label: 'Tính năng' },
  { id: 'closing-section', label: 'Bắt đầu' },
  { id: 'page-footer', label: 'Cuối trang' },
] as const

export function LandingPage({ onOpenAuth, currentUser, onGoToApp }: LandingPageProps) {
  const [isScrolled, setIsScrolled] = useState(false)
  const [isNightMode, setIsNightMode] = useState(false)
  const [activeSection, setActiveSection] = useState<'try-on-demo' | 'how-it-works' | null>(null)
  const [activePage, setActivePage] = useState(0)
  const observerRef = useRef<IntersectionObserver | null>(null)
  const snapLockRef = useRef(false)
  const activePageRef = useRef(0)
  const snapRafRef = useRef(0)

  const getHeaderOffset = () => (window.innerWidth >= 640 ? 62 : 50)

  const getPageTargetY = (idx: number) => {
    const id = SNAP_SECTIONS[idx]?.id
    if (!id || idx === 0) return 0
    if (idx === SNAP_SECTIONS.length - 1) {
      return Math.max(0, document.documentElement.scrollHeight - window.innerHeight)
    }
    const el = document.getElementById(id)
    if (!el) return 0
    // +1px đảm bảo mép dưới của section trước nằm hoàn toàn phía trên thanh header, không bị lọt vào khung hình
    return Math.max(0, Math.round(el.getBoundingClientRect().top + window.scrollY - getHeaderOffset()) + 1)
  }

  const smoothScrollTo = (targetY: number, duration = 680) => {
    cancelAnimationFrame(snapRafRef.current)
    const startY = window.scrollY
    const distance = targetY - startY
    if (Math.abs(distance) < 2) return
    const startTime = performance.now()
    const ease = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2)

    const tick = (now: number) => {
      const elapsed = now - startTime
      const progress = Math.min(1, elapsed / duration)
      window.scrollTo(0, startY + distance * ease(progress))
      if (progress < 1) {
        snapRafRef.current = requestAnimationFrame(tick)
      }
    }
    snapRafRef.current = requestAnimationFrame(tick)
  }

  // 1. Header scroll detection & sync activePage while scrolling
  useEffect(() => {
    const handleScroll = () => {
      setIsScrolled(window.scrollY > 8)
      if (!snapLockRef.current) {
        let bestIdx = 0
        let minDist = Infinity
        SNAP_SECTIONS.forEach((_, idx) => {
          const dist = Math.abs(getPageTargetY(idx) - window.scrollY)
          if (dist < minDist) {
            minDist = dist
            bestIdx = idx
          }
        })
        activePageRef.current = bestIdx
        setActivePage(bestIdx)
      }
    }

    handleScroll()
    window.addEventListener('scroll', handleScroll, { passive: true })
    return () => window.removeEventListener('scroll', handleScroll)
  }, [])

  // 2. Scroll-spy with IntersectionObserver for warm gold underline indicator
  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.IntersectionObserver === 'undefined') {
      return
    }

    const sectionIds = ['try-on-demo', 'how-it-works']
    const elements = sectionIds
      .map((id) => document.getElementById(id))
      .filter((el): el is HTMLElement => el !== null)

    if (elements.length === 0) return

    observerRef.current = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            setActiveSection(entry.target.id as 'try-on-demo' | 'how-it-works')
          }
        })
      },
      {
        rootMargin: '-20% 0px -55% 0px',
        threshold: 0.1,
      }
    )

    elements.forEach((el) => observerRef.current?.observe(el))

    return () => {
      observerRef.current?.disconnect()
    }
  }, [])

  // 3. Wheel section snap: lăn chuột sẽ chuyển mượt đúng 1 tab và khóa vào tab đó
  useEffect(() => {
    let unlockTimer = 0

    const onWheel = (e: WheelEvent) => {
      if (e.ctrlKey || Math.abs(e.deltaY) < 10) return

      e.preventDefault()
      if (snapLockRef.current) return

      // Tìm trang gần vị trí hiện tại nhất
      let currentIdx = activePageRef.current
      let minDist = Infinity
      SNAP_SECTIONS.forEach((_, idx) => {
        const dist = Math.abs(getPageTargetY(idx) - window.scrollY)
        if (dist < minDist) {
          minDist = dist
          currentIdx = idx
        }
      })

      const dir = e.deltaY > 0 ? 1 : -1
      const nextIdx = Math.max(0, Math.min(SNAP_SECTIONS.length - 1, currentIdx + dir))
      if (nextIdx === currentIdx) return

      snapLockRef.current = true
      activePageRef.current = nextIdx
      setActivePage(nextIdx)
      smoothScrollTo(getPageTargetY(nextIdx), 660)

      window.clearTimeout(unlockTimer)
      unlockTimer = window.setTimeout(() => {
        snapLockRef.current = false
      }, 780)
    }

    window.addEventListener('wheel', onWheel, { passive: false })
    return () => {
      window.removeEventListener('wheel', onWheel)
      window.clearTimeout(unlockTimer)
      cancelAnimationFrame(snapRafRef.current)
    }
  }, [])

  const snapToPage = (idx: number) => {
    const clamped = Math.max(0, Math.min(SNAP_SECTIONS.length - 1, idx))
    snapLockRef.current = true
    activePageRef.current = clamped
    setActivePage(clamped)
    smoothScrollTo(getPageTargetY(clamped), 660)
    window.setTimeout(() => {
      snapLockRef.current = false
    }, 740)
  }

  const scrollToSection = (id: string) => {
    const idx = SNAP_SECTIONS.findIndex((s) => s.id === id)
    if (idx !== -1) {
      snapToPage(idx)
      return
    }
    const el = document.getElementById(id)
    if (el) {
      const targetY = Math.max(0, el.getBoundingClientRect().top + window.scrollY - getHeaderOffset())
      smoothScrollTo(targetY, 660)
    }
  }

  const handleTryNow = () => {
    if (currentUser) {
      onGoToApp?.('fitting')
    } else {
      onOpenAuth('register')
    }
  }

  return (
    <div
      className={`relative min-h-screen w-full overflow-x-clip selection:bg-[#6E4BF2] selection:text-white font-sans antialiased transition-colors duration-700 ${
        isNightMode ? 'bg-[#2B221C] text-[#F3ECE3]' : 'bg-[#EFEAE2] text-[#241F1B]'
      }`}
      style={
        isNightMode
          ? { backgroundImage: 'radial-gradient(circle at 50% 20%, #44382E 0%, #2E251E 50%, #221C16 100%)' }
          : undefined
      }
    >
      {/* Ánh nắng qua cửa sổ giống video focus-blinds (mờ dần khi kéo rèm tối) */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 z-0 transition-opacity duration-700"
        style={{
          opacity: isNightMode ? 0 : 0.85,
          backgroundImage: 'repeating-linear-gradient(115deg, rgba(255,255,255,0.48) 0 80px, transparent 80px 210px)',
          maskImage: 'linear-gradient(to bottom right, #000, transparent 78%)',
          WebkitMaskImage: 'linear-gradient(to bottom right, #000, transparent 78%)',
        }}
      />
      <ScrollProgress />

      {/* Phân trang dọc cho từng tab bên phải */}
      <nav
        aria-label="Phân trang theo mục"
        className="fixed right-3 sm:right-5 top-1/2 z-40 hidden -translate-y-1/2 sm:flex flex-col items-end gap-2"
      >
        {SNAP_SECTIONS.map((sec, idx) => {
          const isActive = activePage === idx
          return (
            <button
              key={sec.id}
              type="button"
              onClick={() => snapToPage(idx)}
              aria-label={`Đi tới mục ${idx + 1}: ${sec.label}`}
              aria-current={isActive ? 'step' : undefined}
              className="group flex items-center gap-2 py-1 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#D4A86A] rounded-full"
            >
              <span
                className={`pointer-events-none rounded-full px-2 py-0.5 text-[10px] font-medium tracking-wide opacity-0 transition-opacity duration-200 group-hover:opacity-100 ${
                  isNightMode ? 'bg-[#332A22]/90 text-[#F3ECE3]' : 'bg-[#FAF8F4]/90 text-[#241F1B] shadow-xs'
                }`}
              >
                {sec.label}
              </span>
              <span
                className={`block rounded-full transition-all duration-300 ${
                  isActive
                    ? `h-6 w-1.5 ${isNightMode ? 'bg-[#D4A86A]' : 'bg-[#8C6239]'}`
                    : `size-1.5 ${isNightMode ? 'bg-white/30 group-hover:bg-white/65' : 'bg-black/25 group-hover:bg-black/55'}`
                }`}
              />
            </button>
          )
        })}
      </nav>
      {/* ====================================================================
          1. NAVIGATION BAR
          Sticky, >8px adds 1px shadow and increased background blur
          Active section is underlined in purple via scroll-spy
          ==================================================================== */}
      <header
        className={`sticky top-0 z-40 transition-all duration-500 ${
          isNightMode
            ? isScrolled
              ? 'border-b border-white/[0.1] bg-[#2B221C]/92 backdrop-blur-2xl shadow-[0_1px_3px_rgba(0,0,0,0.4)]'
              : 'border-b border-white/[0.06] bg-[#2B221C]/75 backdrop-blur-md'
            : isScrolled
              ? 'border-b border-black/[0.08] bg-[#EFEAE2]/92 backdrop-blur-2xl shadow-[0_1px_3px_rgba(0,0,0,0.06)]'
              : 'border-b border-black/[0.05] bg-[#EFEAE2]/75 backdrop-blur-md'
        }`}
      >
        <div className="mx-auto flex h-[50px] sm:h-[62px] max-w-7xl items-center justify-between px-4 sm:px-8 lg:px-12">
          {/* Brandmark */}
          <BrandLogo
            hideMark
            wordmarkClassName={`text-2xl ${
              isNightMode
                ? '!text-[#F3ECE3] [&_.align-super]:!text-[#E5484D]'
                : '!text-[#241F1B] [&_.align-super]:!text-[#E5484D]'
            }`}
          />

          {/* Center navigation with scroll-spy warm gold underline */}
          <nav className={`hidden md:flex items-center gap-8 text-[12px] font-medium tracking-[0.14em] uppercase ${isNightMode ? 'text-[#F3ECE3]/75' : 'text-[#241F1B]/75'}`}>
            <button
              onClick={() => scrollToSection('try-on-demo')}
              className={`relative py-1.5 transition-colors duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#D4A86A] rounded-sm ${
                isNightMode ? 'hover:text-[#D4A86A]' : 'hover:text-[#8C6239]'
              } ${
                activeSection === 'try-on-demo'
                  ? `font-bold ${isNightMode ? 'text-[#D4A86A]' : 'text-[#8C6239]'}`
                  : ''
              }`}
            >
              <span>Thử Đồ</span>
              {activeSection === 'try-on-demo' && (
                <span className={`absolute bottom-0 inset-x-0 h-0.5 rounded-full animate-fade-in ${isNightMode ? 'bg-[#D4A86A]' : 'bg-[#8C6239]'}`} />
              )}
            </button>
            <button
              onClick={() => scrollToSection('how-it-works')}
              className={`relative py-1.5 transition-colors duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#D4A86A] rounded-sm ${
                isNightMode ? 'hover:text-[#D4A86A]' : 'hover:text-[#8C6239]'
              } ${
                activeSection === 'how-it-works'
                  ? `font-bold ${isNightMode ? 'text-[#D4A86A]' : 'text-[#8C6239]'}`
                  : ''
              }`}
            >
              <span>Tính Năng</span>
              {activeSection === 'how-it-works' && (
                <span className={`absolute bottom-0 inset-x-0 h-0.5 rounded-full animate-fade-in ${isNightMode ? 'bg-[#D4A86A]' : 'bg-[#8C6239]'}`} />
              )}
            </button>
          </nav>

          {/* Right CTA + Blinds Toggle */}
          <div className="flex items-center gap-2.5 sm:gap-3">
            {currentUser ? (
              <div className="flex items-center gap-2 sm:gap-3">
                <span className={`hidden sm:inline-block text-[12px] font-medium ${isNightMode ? 'text-[#F3ECE3]/75' : 'text-[#241F1B]/70'}`}>
                  {currentUser.displayName}
                </span>
                <button
                  onClick={() => onGoToApp?.('fitting')}
                  className={`inline-flex items-center gap-1.5 rounded-full px-4 py-2 sm:px-5 text-[11px] font-bold tracking-wider uppercase transition hover:shadow-[0_4px_16px_rgba(140,98,57,0.28)] active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#D4A86A] ${
                    isNightMode
                      ? 'bg-[#F3ECE3] text-[#241F1B] hover:bg-white'
                      : 'bg-[#241F1B] text-[#FAF8F4] hover:bg-[#171310]'
                  }`}
                >
                  <Sparkles size={11} className={isNightMode ? 'text-[#8C6239]' : 'text-[#D4A86A]'} />
                  <span>Vào phòng thử đồ</span>
                </button>
              </div>
            ) : (
              <>
                <button
                  onClick={() => onOpenAuth('login')}
                  className={`text-xs font-semibold transition px-2.5 py-1.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#D4A86A] rounded min-h-[44px] flex items-center ${
                    isNightMode ? 'text-[#F3ECE3]/80 hover:text-[#D4A86A]' : 'text-[#241F1B]/75 hover:text-[#8C6239]'
                  }`}
                >
                  Đăng nhập
                </button>
                <button
                  onClick={() => onOpenAuth('register')}
                  className={`inline-flex items-center gap-1.5 rounded-full border px-3.5 py-1.5 sm:px-5 sm:py-2 text-xs font-bold transition active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#D4A86A] min-h-[44px] ${
                    isNightMode
                      ? 'border-white/20 bg-white/5 text-[#F3ECE3] hover:border-[#D4A86A] hover:text-[#D4A86A] hover:bg-white/10'
                      : 'border-[#241F1B]/20 bg-[#FAF8F4]/80 text-[#241F1B] hover:border-[#8C6239] hover:text-[#8C6239] hover:bg-[#FAF8F4]'
                  }`}
                >
                  Trải nghiệm ngay
                </button>
              </>
            )}
            <BlindsToggle night={isNightMode} onToggle={() => setIsNightMode((v) => !v)} />
          </div>
        </div>
      </header>

      {/* ====================================================================
          2. HERO SECTION
          Bố cục một cột căn giữa
          Nền có 2 quầng sáng tím #6E4BF2 và hồng #FF5A6E trôi chậm
          ==================================================================== */}
      <section
        id="hero-section"
        className={`relative w-full overflow-hidden bg-transparent transition-colors duration-700 selection:bg-[#6E4BF2] selection:text-white ${
          isNightMode
            ? 'text-[#F3ECE3]'
            : 'text-[#241F1B]'
        }`}
      >
        {/* Nền hero: 2 quầng sáng tím #6E4BF2 và hồng #FF5A6E mờ trôi chậm */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute left-[10%] top-[25%] -translate-x-1/2 -translate-y-1/2 size-[440px] sm:size-[580px] rounded-full bg-[#6E4BF2]/10 blur-[110px] animate-aurora-1 motion-reduce:!animate-none -z-0"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute right-[10%] top-[35%] translate-x-1/3 -translate-y-1/2 size-[380px] sm:size-[500px] rounded-full bg-[#FF5A6E]/[0.08] blur-[110px] animate-aurora-2 motion-reduce:!animate-none -z-0"
        />

        <div className="relative mx-auto flex w-full max-w-7xl flex-col items-center justify-center px-4 sm:px-8 lg:px-12 py-10 sm:py-16 lg:py-24 min-h-[100dvh]">
          {/* Nhãn nhỏ, Tiêu đề lớn, Dòng phụ ngắn, Hai nút: căn giữa */}
          <div className="w-full max-w-4xl text-center flex flex-col items-center justify-center">
            {/* Nhãn nhỏ */}
            <div className={`inline-flex items-center gap-2 rounded-full border px-3.5 py-1 text-[10px] sm:text-[11px] font-semibold tracking-wider shadow-2xs ${
              isNightMode
                ? 'border-[#D4A86A]/30 bg-[#332A22]/90 text-[#E6CFA8]'
                : 'border-[#8C6239]/25 bg-[#FAF8F4]/90 text-[#6E4D2D]'
            }`}>
              <span className={`size-1.5 rounded-full motion-safe:animate-pulse ${isNightMode ? 'bg-[#D4A86A]' : 'bg-[#8C6239]'}`} />
              <span>NỀN TẢNG THỜI TRANG THÔNG MINH THẾ HỆ MỚI</span>
            </div>

            {/* Tiêu đề lớn chuyển sắc ấm: tách 2 dòng cân đối, không rớt chữ "Ảo" */}
            <h1
              className={`mt-4 sm:mt-6 font-display text-[2rem] sm:text-[3.2rem] lg:text-[4rem] font-bold tracking-[-0.015em] leading-[1.2] ${
                isNightMode ? 'text-[#F3ECE3]' : 'text-[#241F1B]'
              }`}
              style={{ textWrap: 'balance' }}
            >
              <span className="block">
                <WordRise text="Phòng Thử Đồ Ảo" />
              </span>
              <span
                className={`word-rise block bg-clip-text text-transparent ${
                  isNightMode
                    ? 'bg-gradient-to-r from-[#F3ECE3] via-[#E6CFA8] to-[#C89D66]'
                    : 'bg-gradient-to-r from-[#241F1B] via-[#7A5634] to-[#B0834F]'
                }`}
                style={{ animationDelay: '320ms' }}
              >
                &amp; Trợ Lý Phối Đồ
              </span>
            </h1>

            {/* Hai nút: Chính đậm, Phụ viền */}
            <div className="mt-6 sm:mt-10 flex flex-wrap items-center justify-center gap-3">
              {currentUser ? (
                <>
                  <Magnetic>
                    <button
                      onClick={() => onGoToApp?.('fitting')}
                      className={`btn-shine btn-mobile-squish group relative inline-flex items-center gap-2 overflow-hidden rounded-full px-6 sm:px-8 py-3 sm:py-3.5 text-xs font-bold transition hover:shadow-[0_8px_20px_rgba(140,98,57,0.28)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#D4A86A] min-h-[44px] ${
                        isNightMode
                          ? 'btn-mobile-glow bg-[#F3ECE3] text-[#241F1B] hover:bg-white'
                          : 'bg-[#241F1B] text-[#FAF8F4] hover:bg-[#171310]'
                      }`}
                    >
                      <Sparkles size={14} className={isNightMode ? 'text-[#8C6239]' : 'text-[#D4A86A]'} />
                      <span>Vào phòng thử đồ</span>
                      <ArrowRight size={14} className="transition-transform group-hover:translate-x-0.5" />
                    </button>
                  </Magnetic>
                  <button
                    onClick={() => onGoToApp?.('feed')}
                    className={`btn-mobile-pill inline-flex items-center gap-2 rounded-full border px-5 sm:px-6 py-3 sm:py-3.5 text-xs font-semibold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#D4A86A] min-h-[44px] ${
                      isNightMode
                        ? 'border-white/20 bg-white/5 text-[#F3ECE3] hover:border-[#D4A86A] hover:text-[#D4A86A]'
                        : 'border-[#241F1B]/20 bg-[#FAF8F4]/85 text-[#241F1B] hover:border-[#8C6239] hover:text-[#8C6239]'
                    }`}
                  >
                    <span>Xem bảng tin</span>
                  </button>
                </>
              ) : (
                <>
                  <Magnetic>
                    <button
                      onClick={() => onOpenAuth('register')}
                      className={`btn-shine btn-mobile-squish group relative inline-flex items-center gap-2 overflow-hidden rounded-full px-6 sm:px-8 py-3 sm:py-3.5 text-xs font-bold transition hover:shadow-[0_8px_20px_rgba(140,98,57,0.28)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#D4A86A] min-h-[44px] ${
                        isNightMode
                          ? 'btn-mobile-glow bg-[#F3ECE3] text-[#241F1B] hover:bg-white'
                          : 'bg-[#241F1B] text-[#FAF8F4] hover:bg-[#171310]'
                      }`}
                    >
                      <Sparkles size={14} className={isNightMode ? 'text-[#8C6239]' : 'text-[#D4A86A]'} />
                      <span>Trải nghiệm ngay</span>
                      <ArrowRight size={14} className="transition-transform group-hover:translate-x-0.5" />
                    </button>
                  </Magnetic>
                  <button
                    onClick={() => onOpenAuth('login')}
                    className={`btn-mobile-pill inline-flex items-center gap-2 rounded-full border px-5 sm:px-6 py-3 sm:py-3.5 text-xs font-semibold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#D4A86A] min-h-[44px] ${
                      isNightMode
                        ? 'border-white/20 bg-white/5 text-[#F3ECE3] hover:border-[#D4A86A] hover:text-[#D4A86A]'
                        : 'border-[#241F1B]/20 bg-[#FAF8F4]/85 text-[#241F1B] hover:border-[#8C6239] hover:text-[#8C6239]'
                    }`}
                  >
                    <span>Đăng nhập</span>
                  </button>
                </>
              )}
            </div>
          </div>
        </div>
      </section>

      {/* ====================================================================
          4. INTERACTIVE TRY-ON SHOWCASE (Demo thử đồ duy nhất)
          Auto-switches every 3.4s, progress indicator, keyboard navigation
          ==================================================================== */}
      <RunwayShowcase onTryNow={handleTryNow} />

      {/* ====================================================================
          5. UNIFIED HOW IT WORKS & CORE FEATURES (Quote-Deck Showcard)
          ==================================================================== */}
      <FeatureDeck night={isNightMode} />

      {/* ====================================================================
          7. CLOSING CTA & FOOTER
          ==================================================================== */}
      <div id="closing-section">
        <MeshCta
          loggedIn={Boolean(currentUser)}
          onPrimary={() => (currentUser ? onGoToApp?.('fitting') : onOpenAuth('register'))}
          onSecondary={() => onOpenAuth('login')}
        />

        {/* ====================================================================
            8. FOOTER: link gạch chân + chữ FITSY khổng lồ mờ dần
            ==================================================================== */}
        <footer
          id="page-footer"
          className={`relative z-10 bg-transparent pt-14 sm:pt-20 transition-colors duration-700 ${isNightMode ? 'text-[#F3ECE3]' : 'text-[#241F1B]'}`}
        >
          <div className="mx-auto flex max-w-7xl flex-col items-center gap-8 px-4 sm:px-8">
            <BrandLogo
              hideMark
              wordmarkClassName={`text-2xl ${
                isNightMode
                  ? '!text-[#F3ECE3] [&_.align-super]:!text-[#E5484D]'
                  : '!text-[#241F1B] [&_.align-super]:!text-[#E5484D]'
              }`}
            />
            <nav className={`flex flex-wrap items-center justify-center gap-x-10 gap-y-3 text-sm ${isNightMode ? 'text-[#F3ECE3]/85' : 'text-[#241F1B]'}`}>
              {[
                ['Thử Đồ', 'try-on-demo'],
                ['Tính Năng', 'how-it-works'],
              ].map(([label, id]) => (
                <button
                  key={id}
                  onClick={() => scrollToSection(id)}
                  className={`underline underline-offset-4 transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#D4A86A] rounded py-1 ${
                    isNightMode
                      ? 'decoration-white/30 hover:decoration-[#D4A86A] hover:text-[#D4A86A]'
                      : 'decoration-black/30 hover:decoration-[#8C6239] hover:text-[#8C6239]'
                  }`}
                >
                  {label}
                </button>
              ))}
            </nav>
            <p className={`text-[11px] ${isNightMode ? 'text-[#F3ECE3]/45' : 'text-[#241F1B]/45'}`}>© {new Date().getFullYear()} Fitsy.</p>
          </div>
          <div className="mt-6 sm:mt-10">
            <GiantWordmark night={isNightMode} />
          </div>
        </footer>
      </div>
    </div>
  )
}
