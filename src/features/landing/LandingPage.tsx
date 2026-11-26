import { useState, useEffect, useRef } from 'react'
import {
  Sparkles,
  ArrowRight,
  Sun,
  Layers,
  Heart,
  Image as ImageIcon,
  Sliders,
} from 'lucide-react'
import type { AuthUser } from '../../types/auth'
import type { AppView } from '../../navigation'
import { BrandLogo } from '../../shared/components/BrandMark'
import { HowItWorksSteps } from './HowItWorksSteps'
import { TryOnMuseumShowcase } from './TryOnMuseumShowcase'
import { Reveal } from './Reveal'

type LandingPageProps = {
  onOpenAuth: (mode?: 'login' | 'register') => void
  currentUser?: AuthUser | null
  onGoToApp?: (view?: AppView) => void
}

export function LandingPage({ onOpenAuth, currentUser, onGoToApp }: LandingPageProps) {
  const [isScrolled, setIsScrolled] = useState(false)
  const [activeSection, setActiveSection] = useState<'try-on-demo' | 'how-it-works' | 'features-section' | null>(null)
  const observerRef = useRef<IntersectionObserver | null>(null)

  // 1. Header scroll detection (>8px applies 1px shadow & blur)
  useEffect(() => {
    const handleScroll = () => {
      setIsScrolled(window.scrollY > 8)
    }

    handleScroll()
    window.addEventListener('scroll', handleScroll, { passive: true })
    return () => window.removeEventListener('scroll', handleScroll)
  }, [])

  // 2. Scroll-spy with IntersectionObserver for purple underline indicator
  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.IntersectionObserver === 'undefined') {
      return
    }

    const sectionIds = ['try-on-demo', 'how-it-works', 'features-section']
    const elements = sectionIds
      .map((id) => document.getElementById(id))
      .filter((el): el is HTMLElement => el !== null)

    if (elements.length === 0) return

    observerRef.current = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            setActiveSection(entry.target.id as 'try-on-demo' | 'how-it-works' | 'features-section')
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

  const scrollToSection = (id: string) => {
    const el = document.getElementById(id)
    if (el) {
      const headerOffset = 65
      const elementPosition = el.getBoundingClientRect().top
      const offsetPosition = elementPosition + window.pageYOffset - headerOffset
      window.scrollTo({
        top: offsetPosition,
        behavior: 'smooth',
      })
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
    <div className="min-h-screen w-full overflow-x-hidden bg-white text-ink selection:bg-[#6E4BF2] selection:text-white font-sans antialiased">
      {/* ====================================================================
          1. NAVIGATION BAR
          Sticky, >8px adds 1px shadow and increased background blur
          Active section is underlined in purple via scroll-spy
          ==================================================================== */}
      <header
        className={`sticky top-0 z-40 transition-all duration-300 ${
          isScrolled
            ? 'border-b border-black/[0.08] bg-white/95 backdrop-blur-2xl shadow-[0_1px_3px_rgba(0,0,0,0.06)]'
            : 'border-b border-black/[0.04] bg-white/80 backdrop-blur-md'
        }`}
      >
        <div className="mx-auto flex h-[50px] sm:h-[62px] max-w-7xl items-center justify-between px-4 sm:px-8 lg:px-12">
          {/* Brandmark */}
          <BrandLogo
            markClassName="size-8 sm:size-9 !bg-[#111114] [&_polygon]:!fill-white"
            wordmarkClassName="[&_.align-super]:!text-[#111114]"
          />

          {/* Center navigation with scroll-spy purple underline */}
          <nav className="hidden md:flex items-center gap-8 text-[12px] font-medium tracking-[0.14em] text-ink/75 uppercase">
            <button
              onClick={() => scrollToSection('try-on-demo')}
              className={`relative py-1.5 transition-colors duration-200 hover:text-[#6E4BF2] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#6E4BF2] rounded-sm ${
                activeSection === 'try-on-demo' ? 'text-[#6E4BF2] font-bold' : 'text-ink/75'
              }`}
            >
              <span>Thử Đồ</span>
              {activeSection === 'try-on-demo' && (
                <span className="absolute bottom-0 inset-x-0 h-0.5 bg-[#6E4BF2] rounded-full animate-fade-in" />
              )}
            </button>
            <button
              onClick={() => scrollToSection('how-it-works')}
              className={`relative py-1.5 transition-colors duration-200 hover:text-[#6E4BF2] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#6E4BF2] rounded-sm ${
                activeSection === 'how-it-works' ? 'text-[#6E4BF2] font-bold' : 'text-ink/75'
              }`}
            >
              <span>Cơ Chế Hoạt Động</span>
              {activeSection === 'how-it-works' && (
                <span className="absolute bottom-0 inset-x-0 h-0.5 bg-[#6E4BF2] rounded-full animate-fade-in" />
              )}
            </button>
            <button
              onClick={() => scrollToSection('features-section')}
              className={`relative py-1.5 transition-colors duration-200 hover:text-[#6E4BF2] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#6E4BF2] rounded-sm ${
                activeSection === 'features-section' ? 'text-[#6E4BF2] font-bold' : 'text-ink/75'
              }`}
            >
              <span>Tính Năng</span>
              {activeSection === 'features-section' && (
                <span className="absolute bottom-0 inset-x-0 h-0.5 bg-[#6E4BF2] rounded-full animate-fade-in" />
              )}
            </button>
          </nav>

          {/* Right CTA */}
          <div className="flex items-center gap-3">
            {currentUser ? (
              <div className="flex items-center gap-2 sm:gap-3">
                <span className="hidden sm:inline-block text-[12px] text-ink/70 font-medium">
                  {currentUser.displayName}
                </span>
                <button
                  onClick={() => onGoToApp?.('fitting')}
                  className="inline-flex items-center gap-1.5 rounded-full bg-[#111114] px-4 py-2 sm:px-5 text-[11px] font-bold tracking-wider text-white uppercase transition hover:bg-black hover:shadow-[0_4px_16px_rgba(110,75,242,0.25)] active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#6E4BF2]"
                >
                  <Sparkles size={11} className="text-[#6E4BF2]" />
                  <span>Vào phòng thử đồ</span>
                </button>
              </div>
            ) : (
              <>
                <button
                  onClick={() => onOpenAuth('login')}
                  className="text-xs font-semibold text-ink/75 transition hover:text-[#6E4BF2] px-2.5 py-1.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#6E4BF2] rounded min-h-[44px] flex items-center"
                >
                  Đăng nhập
                </button>
                <button
                  onClick={() => onOpenAuth('register')}
                  className="inline-flex items-center gap-1.5 rounded-full border border-black/20 bg-white px-3.5 py-1.5 sm:px-5 sm:py-2 text-xs font-bold text-ink transition hover:border-[#6E4BF2] hover:text-[#6E4BF2] hover:bg-[#F5F2FF]/40 active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#6E4BF2] min-h-[44px]"
                >
                  Trải nghiệm ngay
                </button>
              </>
            )}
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
        className="relative w-full overflow-hidden border-b border-black/[0.06] bg-gradient-to-b from-[#FAF8FF] via-white to-white text-ink selection:bg-[#6E4BF2] selection:text-white"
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

        <div className="relative mx-auto flex w-full max-w-7xl flex-col items-center justify-center px-4 sm:px-8 lg:px-12 py-8 sm:py-14 lg:py-20 min-h-[calc(100dvh-50px)] lg:min-h-[640px]">
          {/* Nhãn nhỏ, Tiêu đề lớn, Dòng phụ ngắn, Hai nút: căn giữa */}
          <div className="w-full max-w-3xl text-center flex flex-col items-center justify-center">
            {/* Nhãn nhỏ */}
            <div className="inline-flex items-center gap-2 rounded-full border border-[#6E4BF2]/20 bg-[#F5F2FF] px-3.5 py-1 text-[10px] sm:text-[11px] font-semibold text-[#5334C7] tracking-wider shadow-2xs">
              <span className="size-1.5 rounded-full bg-[#6E4BF2] motion-safe:animate-pulse" />
              <span>NỀN TẢNG THỜI TRANG THÔNG MINH THẾ HỆ MỚI</span>
            </div>

            {/* Tiêu đề lớn chuyển sắc đen-tím */}
            <h1
              className="mt-3 sm:mt-5 font-display text-[1.85rem] sm:text-[3.4rem] lg:text-[4.6rem] font-extrabold tracking-tight text-ink leading-[1.12]"
              style={{ textWrap: 'balance' }}
            >
              <span>Phòng Thử Đồ Ảo</span>{' '}
              <span className="block sm:inline bg-gradient-to-r from-[#111114] via-[#6E4BF2] to-[#6E4BF2] bg-clip-text text-transparent">
                &amp; Trợ Lý Phối Đồ
              </span>
            </h1>

            {/* Hai nút: Chính đen, Phụ viền */}
            <div className="mt-6 sm:mt-10 flex flex-wrap items-center justify-center gap-3">
              {currentUser ? (
                <>
                  <button
                    onClick={() => onGoToApp?.('fitting')}
                    className="group inline-flex items-center gap-2 rounded-full bg-[#111114] px-6 sm:px-8 py-3 sm:py-3.5 text-xs font-bold text-white transition hover:bg-black hover:shadow-[0_8px_20px_rgba(110,75,242,0.25)] active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#6E4BF2] min-h-[44px]"
                  >
                    <Sparkles size={14} className="text-[#6E4BF2]" />
                    <span>Vào phòng thử đồ</span>
                    <ArrowRight size={14} className="transition-transform group-hover:translate-x-0.5" />
                  </button>
                  <button
                    onClick={() => onGoToApp?.('feed')}
                    className="inline-flex items-center gap-2 rounded-full border border-black/20 bg-white px-5 sm:px-6 py-3 sm:py-3.5 text-xs font-semibold text-ink transition hover:border-[#6E4BF2] hover:text-[#6E4BF2] hover:bg-[#F5F2FF]/30 active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#6E4BF2] min-h-[44px]"
                  >
                    <span>Xem bảng tin</span>
                  </button>
                </>
              ) : (
                <>
                  <button
                    onClick={() => onOpenAuth('register')}
                    className="group inline-flex items-center gap-2 rounded-full bg-[#111114] px-6 sm:px-8 py-3 sm:py-3.5 text-xs font-bold text-white transition hover:bg-black hover:shadow-[0_8px_20px_rgba(110,75,242,0.25)] active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#6E4BF2] min-h-[44px]"
                  >
                    <Sparkles size={14} className="text-[#6E4BF2]" />
                    <span>Trải nghiệm ngay</span>
                    <ArrowRight size={14} className="transition-transform group-hover:translate-x-0.5" />
                  </button>
                  <button
                    onClick={() => onOpenAuth('login')}
                    className="inline-flex items-center gap-2 rounded-full border border-black/20 bg-white px-5 sm:px-6 py-3 sm:py-3.5 text-xs font-semibold text-ink transition hover:border-[#6E4BF2] hover:text-[#6E4BF2] hover:bg-[#F5F2FF]/30 active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#6E4BF2] min-h-[44px]"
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
          Auto-switches every 4s, progress indicator, keyboard navigation
          ==================================================================== */}
      <Reveal y={20} duration={600}>
        <TryOnMuseumShowcase onTryNow={handleTryNow} />
      </Reveal>

      {/* ====================================================================
          5. HOW IT WORKS
          Open by default (no accordion button), sequential reveal with purple line
          ==================================================================== */}
      <section
        id="how-it-works"
        className="border-b border-black/[0.06] bg-[#FBF9FF] py-14 sm:py-24 transition-all duration-300"
      >
        <div className="mx-auto max-w-7xl px-4 sm:px-8 lg:px-12">
          {/* Direct Section Header */}
          <Reveal y={20} duration={500}>
            <div className="mx-auto max-w-2xl text-center mb-10 sm:mb-14">
              <div className="inline-flex items-center gap-1.5 rounded-full border border-[#6E4BF2]/20 bg-[#F5F2FF] px-3.5 py-1 text-[11px] font-semibold text-[#5334C7] uppercase tracking-wider">
                <Layers size={12} className="text-[#6E4BF2]" />
                <span>01 — Quy Trình</span>
              </div>
              <h2 className="mt-3 font-display text-2xl sm:text-3xl font-bold text-ink">
                Cơ Chế Hoạt Động
              </h2>
              <p className="mx-auto mt-2 max-w-sm text-xs sm:text-sm text-ink/65">
                4 bước đơn giản để chọn trang phục mỗi ngày.
              </p>
            </div>
          </Reveal>

          {/* 4 Steps: Horizontal on desktop, vertical on mobile, connected by drawing line */}
          <HowItWorksSteps />
        </div>
      </section>

      {/* ====================================================================
          6. CORE CAPABILITIES
          Open by default, 4px hover lift, gentle icon bounce, max 8 words per card
          ==================================================================== */}
      <section
        id="features-section"
        className="border-b border-black/[0.06] bg-white py-14 sm:py-24 transition-all duration-300"
      >
        <div className="mx-auto max-w-7xl px-4 sm:px-8 lg:px-12">
          {/* Direct Section Header */}
          <Reveal y={20} duration={500}>
            <div className="mx-auto max-w-2xl text-center mb-10 sm:mb-14">
              <div className="inline-flex items-center gap-1.5 rounded-full border border-[#6E4BF2]/20 bg-[#F5F2FF] px-3.5 py-1 text-[11px] font-semibold text-[#5334C7] uppercase tracking-wider">
                <Sparkles size={12} className="text-[#6E4BF2]" />
                <span>02 — Tính Năng</span>
              </div>
              <h2 className="mt-3 font-display text-2xl sm:text-3xl font-bold text-ink">
                Tính Năng Cốt Lõi
              </h2>
              <p className="mx-auto mt-2 max-w-sm text-xs sm:text-sm text-ink/65">
                Công cụ quản lý và phối đồ toàn diện.
              </p>
            </div>
          </Reveal>

          {/* 4-column feature cards with staggered reveal */}
          <Reveal y={20} stagger={70}>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4 items-stretch">
              {/* Feature 1 */}
              <div className="group flex flex-col justify-between rounded-2xl border border-black/[0.08] bg-white p-5 transition-all duration-300 hover:-translate-y-1 hover:border-[#6E4BF2]/40 hover:shadow-md">
                <div>
                  <div className="flex size-9 items-center justify-center rounded-xl bg-[#F5F2FF] text-[#6E4BF2] transition-transform duration-300 group-hover:scale-110 group-hover:rotate-6">
                    <Sun size={18} />
                  </div>
                  <h3 className="mt-4 font-display text-sm font-bold text-ink">
                    Phối đồ thời tiết
                  </h3>
                  <p className="mt-1.5 text-xs text-ink/65 leading-relaxed">
                    Phối đồ hợp thời tiết ngoài trời.
                  </p>
                </div>
              </div>

              {/* Feature 2 */}
              <div className="group flex flex-col justify-between rounded-2xl border border-black/[0.08] bg-white p-5 transition-all duration-300 hover:-translate-y-1 hover:border-[#6E4BF2]/40 hover:shadow-md">
                <div>
                  <div className="flex size-9 items-center justify-center rounded-xl bg-[#F5F2FF] text-[#6E4BF2] transition-transform duration-300 group-hover:scale-110 group-hover:rotate-6">
                    <ImageIcon size={18} />
                  </div>
                  <h3 className="mt-4 font-display text-sm font-bold text-ink">
                    Tủ đồ con nhộng
                  </h3>
                  <p className="mt-1.5 text-xs text-ink/65 leading-relaxed">
                    Tối ưu trang phục sẵn có mỗi ngày.
                  </p>
                </div>
              </div>

              {/* Feature 3 */}
              <div className="group flex flex-col justify-between rounded-2xl border border-black/[0.08] bg-white p-5 transition-all duration-300 hover:-translate-y-1 hover:border-[#6E4BF2]/40 hover:shadow-md">
                <div>
                  <div className="flex size-9 items-center justify-center rounded-xl bg-[#F5F2FF] text-[#6E4BF2] transition-transform duration-300 group-hover:scale-110 group-hover:rotate-6">
                    <Heart size={18} />
                  </div>
                  <h3 className="mt-4 font-display text-sm font-bold text-ink">
                    Bình chọn phong cách
                  </h3>
                  <p className="mt-1.5 text-xs text-ink/65 leading-relaxed">
                    Hỏi ý kiến bạn bè nhanh chóng.
                  </p>
                </div>
              </div>

              {/* Feature 4 */}
              <div className="group flex flex-col justify-between rounded-2xl border border-black/[0.08] bg-white p-5 transition-all duration-300 hover:-translate-y-1 hover:border-[#6E4BF2]/40 hover:shadow-md">
                <div>
                  <div className="flex size-9 items-center justify-center rounded-xl bg-[#F5F2FF] text-[#6E4BF2] transition-transform duration-300 group-hover:scale-110 group-hover:rotate-6">
                    <Sliders size={18} />
                  </div>
                  <h3 className="mt-4 font-display text-sm font-bold text-ink">
                    Bộ sưu tập riêng
                  </h3>
                  <p className="mt-1.5 text-xs text-ink/65 leading-relaxed">
                    Lưu trữ các bản phối tâm đắc.
                  </p>
                </div>
              </div>
            </div>
          </Reveal>
        </div>
      </section>

      {/* ====================================================================
          7. CLOSING CTA
          Purple glow breathes slowly (scale & opacity)
          Main button scales 1.04 on hover with sliding arrow
          ==================================================================== */}
      <section className="relative overflow-hidden bg-[#111114] py-20 text-white sm:py-28">
        {/* Breathing purple glow */}
        <div className="pointer-events-none absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 size-[520px] rounded-full bg-[#6E4BF2]/25 blur-[110px] animate-cta-glow motion-reduce:!animate-none -z-0" />

        <div className="relative z-10 mx-auto max-w-3xl px-4 text-center sm:px-8">
          <Reveal y={20} duration={500}>
            <h2 className="font-display text-2xl font-bold tracking-tight text-white sm:text-4xl">
              Nâng tầm phong cách của bạn
            </h2>
            <p className="mx-auto mt-3 max-w-md text-xs sm:text-sm text-white/70">
              Tiết kiệm thời gian, tự tin mỗi ngày cùng Fitsy.
            </p>

            <div className="mt-8 flex flex-wrap items-center justify-center gap-3">
              {currentUser ? (
                <button
                  onClick={() => onGoToApp?.('fitting')}
                  className="group inline-flex items-center gap-2 rounded-full bg-white px-7 py-3 text-xs font-bold text-[#111114] transition-all duration-200 hover:scale-[1.04] active:scale-[0.98] hover:bg-stone-100 hover:shadow-[0_8px_24px_rgba(110,75,242,0.35)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#6E4BF2] min-h-[44px]"
                >
                  <Sparkles size={14} className="text-[#6E4BF2]" />
                  <span>Vào phòng thử đồ</span>
                  <ArrowRight size={14} className="transition-transform duration-200 group-hover:translate-x-1 text-[#111114]" />
                </button>
              ) : (
                <>
                  <button
                    onClick={() => onOpenAuth('register')}
                    className="group inline-flex items-center gap-2 rounded-full bg-white px-7 py-3 text-xs font-bold text-[#111114] transition-all duration-200 hover:scale-[1.04] active:scale-[0.98] hover:bg-stone-100 hover:shadow-[0_8px_24px_rgba(110,75,242,0.35)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#6E4BF2] min-h-[44px]"
                  >
                    <Sparkles size={14} className="text-[#6E4BF2]" />
                    <span>Trải nghiệm ngay</span>
                    <ArrowRight size={14} className="transition-transform duration-200 group-hover:translate-x-1 text-[#111114]" />
                  </button>
                  <button
                    onClick={() => onOpenAuth('login')}
                    className="rounded-full border border-white/25 bg-transparent px-6 py-3 text-xs font-semibold text-white/90 transition hover:bg-white/10 hover:border-white/50 active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#6E4BF2] min-h-[44px]"
                  >
                    Đăng nhập
                  </button>
                </>
              )}
            </div>
          </Reveal>
        </div>
      </section>

      {/* ====================================================================
          8. FOOTER
          ==================================================================== */}
      <footer className="border-t border-black/[0.07] bg-white py-10 sm:py-14">
        <div className="mx-auto flex max-w-7xl flex-col items-center justify-between gap-6 px-4 sm:flex-row sm:px-8 lg:px-12">
          <BrandLogo
            markClassName="size-7 !bg-[#111114] [&_polygon]:!fill-white"
            wordmarkClassName="[&_.align-super]:!text-[#111114]"
          />

          <div className="flex flex-wrap items-center justify-center gap-6 text-xs text-ink/65">
            <button
              onClick={() => scrollToSection('try-on-demo')}
              className="transition hover:text-[#6E4BF2] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#6E4BF2] rounded py-1"
            >
              Thử Đồ
            </button>
            <button
              onClick={() => scrollToSection('how-it-works')}
              className="transition hover:text-[#6E4BF2] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#6E4BF2] rounded py-1"
            >
              Cơ Chế Hoạt Động
            </button>
            <button
              onClick={() => scrollToSection('features-section')}
              className="transition hover:text-[#6E4BF2] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#6E4BF2] rounded py-1"
            >
              Tính Năng
            </button>
          </div>

          <p className="text-[11px] text-ink/40">
            © {new Date().getFullYear()} Fitsy.
          </p>
        </div>
      </footer>
    </div>
  )
}
