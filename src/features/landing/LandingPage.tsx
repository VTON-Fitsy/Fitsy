import { useState, useEffect } from 'react'
import {
  ArrowRight,
  Lock,
  Sun,
  Moon,
} from 'lucide-react'
import type { ReactNode } from 'react'
import type { AuthUser } from '../../types/auth'
import type { AppView } from '../../navigation'
import { BrandLogo } from '../../shared/components/BrandMark'
import { FeatureDeck } from './FeatureDeck'
import { RunwayShowcase } from './RunwayShowcase'
import { savePendingLook } from './pending-look'
import { GiantWordmark, MeshCta } from './LandingClosing'
import { Magnetic, ScrollProgress, WordRise } from './LandingMotion'
import { useAdaptiveLayout } from '../../shared/hooks/useAdaptiveLayout'
import { useLandingLanguage } from './useLandingLanguage'
import { landingLanguages, type LandingCopy, type LandingLanguage } from './landing-copy'
import { privacyUrl, supportEmail, termsUrl } from '../../lib/support-links'
import { SupportDialog } from '../support/SupportDialog'
import './landing-theme.css'
import { initialDarkMode, saveDarkMode } from '../../lib/theme'

type LandingPageProps = {
  onOpenAuth: (mode?: 'login' | 'register') => void
  currentUser?: AuthUser | null
  onGoToApp?: (view?: AppView) => void
}

import { BlindsToggle } from '../../shared/components/BlindsToggle'

const sections = [
  { id: 'hero-section', label: 'overview' },
  { id: 'try-on-demo', label: 'runway' },
  { id: 'how-it-works', label: 'features' },
  { id: 'closing-section', label: 'start' },
  { id: 'page-footer', label: 'footer' },
] as const

export function LandingPage({ onOpenAuth, currentUser, onGoToApp }: LandingPageProps) {
  const [isScrolled, setIsScrolled] = useState(false)
  const [isNightMode, setIsNightMode] = useState(initialDarkMode)
  const [supportOpen, setSupportOpen] = useState(false)
  const [activePage, setActivePage] = useState(0)
  const { language, copy, setLanguage } = useLandingLanguage()
  const { reducedMotion } = useAdaptiveLayout()

  useEffect(() => {
    function syncScroll() {
      setIsScrolled(window.scrollY > 8)
      const anchor = window.innerHeight * 0.35
      let index = 0
      sections.forEach(({ id }, candidate) => {
        if ((document.getElementById(id)?.getBoundingClientRect().top ?? Infinity) <= anchor) index = candidate
      })
      setActivePage(index)
    }

    syncScroll()
    window.addEventListener('scroll', syncScroll, { passive: true })
    window.addEventListener('resize', syncScroll)
    return () => {
      window.removeEventListener('scroll', syncScroll)
      window.removeEventListener('resize', syncScroll)
    }
  }, [])

  // Lăn chuột một nấc = chuyển hẳn sang phần kế tiếp/trước đó (chỉ trên máy tính có chuột/trackpad).
  // Phần nào cao hơn màn hình thì cứ cuộn thường cho tới hết phần đó rồi mới chuyển.
  useEffect(() => {
    const desktop = window.matchMedia('(min-width: 640px) and (pointer: fine)')
    let locked = false
    let unlockTimer = 0
    let raf = 0

    const headerHeight = () => document.querySelector('header')?.getBoundingClientRect().height ?? 0
    const targetOf = (index: number) => {
      if (index === 0) return 0
      const el = document.getElementById(sections[index].id)
      if (!el) return window.scrollY
      const max = document.documentElement.scrollHeight - window.innerHeight
      return Math.min(max, Math.max(0, el.getBoundingClientRect().top + window.scrollY - headerHeight()))
    }
    const currentIndex = () => {
      let best = 0
      let bestDist = Infinity
      sections.forEach((_, index) => {
        const dist = Math.abs(targetOf(index) - window.scrollY)
        if (dist < bestDist) { bestDist = dist; best = index }
      })
      return best
    }
    // Lăn bên trong khung có thanh cuộn riêng thì để khung đó tự cuộn.
    const insideScrollable = (target: EventTarget | null) => {
      for (let el = target instanceof Element ? target : null; el && el !== document.body; el = el.parentElement) {
        const overflow = getComputedStyle(el).overflowY
        if ((overflow === 'auto' || overflow === 'scroll') && el.scrollHeight > el.clientHeight + 1) return true
      }
      return false
    }
    const animateTo = (y: number) => {
      cancelAnimationFrame(raf)
      if (reducedMotion) { window.scrollTo({ top: y, behavior: 'instant' }); return }
      const from = window.scrollY
      const distance = y - from
      const start = performance.now()
      const duration = 700
      const step = (now: number) => {
        const t = Math.min(1, (now - start) / duration)
        const eased = t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2
        window.scrollTo(0, from + distance * eased)
        if (t < 1) raf = requestAnimationFrame(step)
      }
      raf = requestAnimationFrame(step)
    }

    const onWheel = (event: WheelEvent) => {
      if (!desktop.matches || event.ctrlKey || Math.abs(event.deltaY) < Math.abs(event.deltaX)) return
      if (document.body.style.overflow === 'hidden' || insideScrollable(event.target)) return
      if (locked) { event.preventDefault(); return }
      if (Math.abs(event.deltaY) < 4) return

      const dir = event.deltaY > 0 ? 1 : -1
      const index = currentIndex()
      const el = document.getElementById(sections[index].id)
      if (el) {
        // Phần hiện tại còn nội dung chưa thấy theo hướng đang lăn: để trình duyệt cuộn thường.
        const rect = el.getBoundingClientRect()
        // Sai số bằng chiều cao header: phần cao đúng một màn hình vẫn bị header che mất một đoạn ở đáy.
        const slack = headerHeight() + 24
        if (dir > 0 && rect.bottom > window.innerHeight + slack) return
        if (dir < 0 && rect.top < headerHeight() - slack && index > 0) return
      }
      const next = Math.max(0, Math.min(sections.length - 1, index + dir))
      if (next === index) return

      event.preventDefault()
      locked = true
      animateTo(targetOf(next))
      window.clearTimeout(unlockTimer)
      unlockTimer = window.setTimeout(() => { locked = false }, 900)
    }

    window.addEventListener('wheel', onWheel, { passive: false })
    return () => {
      window.removeEventListener('wheel', onWheel)
      window.clearTimeout(unlockTimer)
      cancelAnimationFrame(raf)
    }
  }, [reducedMotion])

  const scrollToSection = (id: string) => {
    document.getElementById(id)?.scrollIntoView?.({ behavior: reducedMotion ? 'instant' : 'smooth', block: 'start' })
  }

  const handleTryNow = (lookIndex?: number) => {
    // Nhớ bộ khách vừa chọn để sau đăng ký/đăng nhập app còn đề nghị thêm các món vào tủ đồ.
    if (typeof lookIndex === 'number') savePendingLook(lookIndex)
    if (currentUser) {
      onGoToApp?.('fitting')
    } else {
      onOpenAuth('register')
    }
  }

  return (
    <div
      lang={language}
      data-night={isNightMode}
      className={`fitsy-landing relative min-h-screen w-full overflow-x-clip selection:bg-[#6E4BF2] selection:text-white font-sans antialiased transition-colors duration-700 ${
        isNightMode ? 'text-[#F5F5F5]' : 'text-[#241F1B]'
      }`}
      style={
        isNightMode
          ? { backgroundImage: 'radial-gradient(circle at 50% 20%, #101010 0%, #050505 55%, #000000 100%)' }
          : undefined
      }
    >
      {/* Ánh nắng qua cửa sổ giống video focus-blinds (mờ dần khi kéo rèm tối) */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 z-0 transition-opacity duration-700"
        style={{
          opacity: isNightMode ? 0.1 : 0.85,
          backgroundImage: 'repeating-linear-gradient(115deg, rgba(255,255,255,0.48) 0 80px, transparent 80px 210px)',
          maskImage: 'linear-gradient(to bottom right, #000, transparent 78%)',
          WebkitMaskImage: 'linear-gradient(to bottom right, #000, transparent 78%)',
        }}
      />
      <ScrollProgress />

      {/* Phân trang dọc cho từng tab bên phải */}
      <nav
        aria-label={copy.sectionNavigation}
        className="fixed right-3 sm:right-5 top-1/2 z-40 hidden -translate-y-1/2 sm:flex flex-col items-end gap-2"
      >
        {sections.map((sec, idx) => {
          const isActive = activePage === idx
          return (
            <button
              key={sec.id}
              type="button"
              onClick={() => scrollToSection(sec.id)}
              aria-label={copy[sec.label]}
              aria-current={isActive ? 'step' : undefined}
              className="group flex items-center gap-2 py-1 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#D4A86A] rounded-full"
            >
              <span
                className={`pointer-events-none rounded-full px-2 py-0.5 text-[10px] font-medium tracking-wide opacity-0 transition-opacity duration-200 group-hover:opacity-100 group-focus-visible:opacity-100 ${
                  isNightMode ? 'bg-[#161616]/90 text-[#F5F5F5]' : 'bg-[#FAF8F4]/90 text-[#241F1B] shadow-xs'
                }`}
              >
                {copy[sec.label]}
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
              ? 'border-b border-white/[0.1] bg-[#000000]/92 backdrop-blur-2xl shadow-[0_1px_3px_rgba(0,0,0,0.4)]'
              : 'border-b border-white/[0.06] bg-[#000000]/75 backdrop-blur-md'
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
                ? '!text-[#F5F5F5] [&_.align-super]:!text-[#E5484D]'
                : '!text-[#241F1B] [&_.align-super]:!text-[#E5484D]'
            }`}
          />

          {/* Right CTA + Blinds Toggle */}
          <div className="flex items-center gap-2.5 sm:gap-3">
            {currentUser ? (
              <div className="flex items-center gap-2 sm:gap-3">
                <span className={`hidden sm:inline-block text-[12px] font-medium ${isNightMode ? 'text-[#F5F5F5]/75' : 'text-[#241F1B]/70'}`}>
                  {currentUser.displayName}
                </span>
                <button
                  onClick={() => onGoToApp?.('fitting')}
                  className={`inline-flex whitespace-nowrap items-center gap-1.5 rounded-full px-4 py-2 sm:px-5 text-[11px] font-bold tracking-wider uppercase transition hover:shadow-[0_4px_16px_rgba(140,98,57,0.28)] active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#D4A86A] ${
                    isNightMode
                      ? 'bg-[#F5F5F5] text-[#241F1B] hover:bg-white'
                      : 'bg-[#241F1B] text-[#FAF8F4] hover:bg-[#171310]'
                  }`}
                >
                  <span>{copy.fitting}</span>
                </button>
              </div>
            ) : (
              <>
                <button
                  onClick={() => onOpenAuth('login')}
                  className={`flex whitespace-nowrap text-xs font-semibold transition px-2.5 py-1.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#D4A86A] rounded min-h-[44px] items-center ${
                    isNightMode ? 'text-[#F5F5F5]/80 hover:text-[#D4A86A]' : 'text-[#241F1B]/75 hover:text-[#8C6239]'
                  }`}
                >
                  {copy.login}
                </button>
              </>
            )}
            <BlindsToggle label={copy.theme} lightLabel={copy.lightMode} darkLabel={copy.darkMode} night={isNightMode} onToggle={() => { const next = !isNightMode; saveDarkMode(next); setIsNightMode(next) }} />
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
            ? 'text-[#F5F5F5]'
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
            {/* Tiêu đề lớn chuyển sắc ấm: tách 2 dòng cân đối, không rớt chữ "Ảo" */}
            <h1
              className={`mt-4 sm:mt-6 font-display text-[2rem] sm:text-[3.2rem] lg:text-[4rem] font-bold tracking-[-0.015em] leading-[1.2] ${
                isNightMode ? 'text-[#F5F5F5]' : 'text-[#241F1B]'
              }`}
              style={{ textWrap: 'balance' }}
            >
              <span className="block">
                <WordRise text={copy.hero} />
              </span>
              <span
                className={`word-rise block bg-clip-text text-transparent ${
                  isNightMode
                    ? 'bg-gradient-to-r from-[#F5F5F5] via-[#E6CFA8] to-[#C89D66]'
                    : 'bg-gradient-to-r from-[#241F1B] via-[#7A5634] to-[#B0834F]'
                }`}
                style={{ animationDelay: '320ms' }}
              >
                {copy.heroTail}
              </span>
            </h1>

            <p className="mt-4 max-w-xl text-base leading-relaxed [color:var(--fitsy-muted)]">{copy.heroDetail}</p>

            {/* Hai nút: Chính đậm, Phụ viền */}
            <div className="mt-6 sm:mt-10 flex flex-wrap items-center justify-center gap-3">
              {currentUser ? (
                <>
                  <Magnetic>
                    <button
                      onClick={() => onGoToApp?.('fitting')}
                      className={`btn-shine btn-mobile-squish group relative inline-flex items-center gap-2 overflow-hidden rounded-full px-6 sm:px-8 py-3 sm:py-3.5 text-xs font-bold transition hover:shadow-[0_8px_20px_rgba(140,98,57,0.28)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#D4A86A] min-h-[44px] ${
                        isNightMode
                          ? 'btn-mobile-glow bg-[#F5F5F5] text-[#241F1B] hover:bg-white'
                          : 'bg-[#241F1B] text-[#FAF8F4] hover:bg-[#171310]'
                      }`}
                    >
                      <span>{copy.heroTry}</span>
                      <ArrowRight size={14} className="transition-transform group-hover:translate-x-0.5" />
                    </button>
                  </Magnetic>
                </>
              ) : (
                <>
                  <Magnetic>
                    <button
                      onClick={() => onOpenAuth('register')}
                      className={`btn-shine btn-mobile-squish group relative inline-flex items-center gap-2 overflow-hidden rounded-full px-6 sm:px-8 py-3 sm:py-3.5 text-xs font-bold transition hover:shadow-[0_8px_20px_rgba(140,98,57,0.28)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#D4A86A] min-h-[44px] ${
                        isNightMode
                          ? 'btn-mobile-glow bg-[#F5F5F5] text-[#241F1B] hover:bg-white'
                          : 'bg-[#241F1B] text-[#FAF8F4] hover:bg-[#171310]'
                      }`}
                    >
                      <span>{copy.tryNow}</span>
                      <ArrowRight size={14} className="transition-transform group-hover:translate-x-0.5" />
                    </button>
                  </Magnetic>
                </>
              )}
            </div>
            <button
              type="button"
              onClick={() => scrollToSection('try-on-demo')}
              className="mt-5 min-h-11 rounded-lg px-3 text-sm font-semibold underline underline-offset-4 [color:var(--fitsy-accent)]"
            >{copy.learnMore}</button>
          </div>
        </div>
      </section>

      {/* ====================================================================
          4. INTERACTIVE TRY-ON SHOWCASE (Demo thử đồ duy nhất)
          Auto-switches every 3.4s, progress indicator, keyboard navigation
          ==================================================================== */}
      <RunwayShowcase onTryNow={handleTryNow} copy={copy} language={language} night={isNightMode} suspended={supportOpen} />

      {/* ====================================================================
          5. UNIFIED HOW IT WORKS & CORE FEATURES (Quote-Deck Showcard)
          ==================================================================== */}
      <FeatureDeck night={isNightMode} copy={copy} />

      {/* ====================================================================
          7. CLOSING CTA & FOOTER
          ==================================================================== */}
      <div id="closing-section">
        <MeshCta copy={copy} night={isNightMode} onAction={() => handleTryNow()} />

        {/* ====================================================================
            8. FOOTER: link gạch chân + chữ FITSY khổng lồ mờ dần
            ==================================================================== */}
        <footer
          id="page-footer"
          className={`relative z-10 bg-transparent pt-14 sm:pt-20 transition-colors duration-700 ${isNightMode ? 'text-[#F5F5F5]' : 'text-[#241F1B]'}`}
        >
          <div className="mx-auto max-w-7xl px-4 sm:px-8 lg:px-12">
            <div className={`grid grid-cols-2 gap-x-6 gap-y-10 border-t pt-10 lg:grid-cols-[1.4fr_1fr_1fr_1fr] ${isNightMode ? 'border-white/10' : 'border-black/[0.08]'}`}>
              {/* Cột thương hiệu */}
              <div className="col-span-2 max-w-xs lg:col-span-1">
                <BrandLogo
                  hideMark
                  wordmarkClassName={`text-2xl ${
                    isNightMode
                      ? '!text-[#F5F5F5] [&_.align-super]:!text-[#E5484D]'
                      : '!text-[#241F1B] [&_.align-super]:!text-[#E5484D]'
                  }`}
                />
                <p className="mt-3 text-sm leading-relaxed [color:var(--fitsy-muted)]">{copy.footerTagline}</p>
                <p className="mt-4 flex items-start gap-2 text-xs leading-relaxed [color:var(--fitsy-muted)]">
                  <Lock size={14} className="mt-0.5 shrink-0" aria-hidden="true" />
                  {copy.photoPromise}
                </p>
                <label className="mt-5 flex items-center gap-2 text-sm font-medium">
                  {copy.language}
                  <select
                    value={language}
                    onChange={event => setLanguage(event.target.value as LandingLanguage)}
                    className="min-h-11 rounded-lg border px-3 [background:var(--fitsy-surface)] [border-color:var(--fitsy-line)]"
                  >
                    {Object.entries(landingLanguages).map(([value, label]) => <option key={value} value={value} lang={value}>{label}</option>)}
                  </select>
                </label>
              </div>

              <FooterColumn title={copy.footerExplore} night={isNightMode}>
                {[
                  [copy.runway, 'try-on-demo'],
                  [copy.features, 'how-it-works'],
                ].map(([label, id]) => (
                  <FooterLink key={id} night={isNightMode} onClick={() => scrollToSection(id)}>{label}</FooterLink>
                ))}
              </FooterColumn>

              <FooterColumn title={copy.footerAccount} night={isNightMode}>
                {currentUser ? (
                  <FooterLink night={isNightMode} onClick={() => onGoToApp?.('fitting')}>{copy.fitting}</FooterLink>
                ) : (
                  <>
                    <FooterLink night={isNightMode} onClick={() => onOpenAuth('login')}>{copy.login}</FooterLink>
                    <FooterLink night={isNightMode} onClick={() => onOpenAuth('register')}>{copy.signUp}</FooterLink>
                  </>
                )}
              </FooterColumn>

              <FooterColumn title={copy.footerSupport} night={isNightMode}>
                {privacyUrl && <FooterLink night={isNightMode} href={privacyUrl}>{copy.privacy}</FooterLink>}
                {termsUrl && <FooterLink night={isNightMode} href={termsUrl}>{copy.terms}</FooterLink>}
                <FooterLink night={isNightMode} onClick={() => setSupportOpen(true)}>{copy.contact}</FooterLink>
                <FooterLink night={isNightMode} onClick={() => scrollToSection('hero-section')}>{copy.backToTop}</FooterLink>
              </FooterColumn>
            </div>

            <div className={`mt-10 flex flex-col gap-2 border-t pt-6 text-[11px] sm:flex-row sm:items-center sm:justify-between [color:var(--fitsy-muted)] ${isNightMode ? 'border-white/10' : 'border-black/[0.08]'}`}>
              <p>© {new Date().getFullYear()} Fitsy. {copy.rights}</p>
              {supportEmail && <a href={`mailto:${supportEmail}`} className="underline-offset-4 hover:underline">{supportEmail}</a>}
            </div>
          </div>
          <div className="mt-6 sm:mt-10">
            <GiantWordmark night={isNightMode} />
          </div>
        </footer>
      </div>
      <SupportDialog open={supportOpen} night={isNightMode} onClose={() => setSupportOpen(false)} />
    </div>
  )
}

function FooterColumn({ title, night, children }: { title: string; night: boolean; children: ReactNode }) {
  return (
    <div>
      <p className={`text-[11px] font-semibold uppercase tracking-[0.16em] ${night ? 'text-[#D4A86A]' : 'text-[#8C6239]'}`}>{title}</p>
      <ul className="mt-4 flex flex-col gap-1">{children}</ul>
    </div>
  )
}

/** Dòng liên kết ở footer: nút cuộn/mở trang trong app, hoặc thẻ a cho liên kết ngoài (mở tab mới). */
function FooterLink({ night, onClick, href, children }: { night: boolean; onClick?: () => void; href?: string; children: ReactNode }) {
  const className = `inline-flex min-h-[40px] items-center text-sm transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#D4A86A] rounded ${
    night ? 'text-[#F5F5F5]/80 hover:text-[#D4A86A]' : 'text-[#241F1B]/80 hover:text-[#8C6239]'
  }`
  const external = href !== undefined && !href.startsWith('mailto:')
  return (
    <li>
      {href
        ? <a href={href} className={className} {...(external ? { target: '_blank', rel: 'noopener noreferrer' } : {})}>{children}</a>
        : <button type="button" onClick={onClick} className={className}>{children}</button>}
    </li>
  )
}
