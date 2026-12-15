import { BadgeDollarSign, Crown, Home, Images, LogOut, Settings, ShieldCheck, Shirt, ShoppingBag, UserRound, Users, WandSparkles } from 'lucide-react'
import { startTransition, useCallback, useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type KeyboardEvent, type MouseEvent, type PointerEvent } from 'react'
import { appViewPaths, viewAvailable, type AppView } from '../../navigation'
import type { AuthUser } from '../../types/auth'
import { NotificationBell } from '../../features/social/NotificationBell'
import { Avatar } from '../components/Avatar'
import { t as tx } from '../../i18n'

type HeaderProps = {
  activeView: AppView
  historyCount: number
  selectedCount: number
  onViewChange: (view: AppView) => void
  user: AuthUser
  isLoggingOut: boolean
  onLogout: () => void
  avatarUrl?: string | null
  onGoToLanding?: () => void
}

type NavigationItem = {
  view: AppView
  label: string
  icon: typeof Home
}

const allNavigationItems: NavigationItem[] = [
    { view: 'feed', label: tx('Bảng tin'), icon: Home },
    { view: 'wardrobe', label: tx('Tủ đồ'), icon: Shirt },
    { view: 'fitting', label: tx('Phòng thử'), icon: WandSparkles },
    { view: 'outfits', label: tx('Bộ sưu tập'), icon: Images },
    { view: 'friends', label: tx('Bạn bè'), icon: Users },
    { view: 'koc', label: 'KOL/KOC', icon: BadgeDollarSign },
    { view: 'shop', label: tx('Cửa hàng'), icon: ShoppingBag },
    { view: 'profile', label: tx('Hồ sơ'), icon: UserRound },
  ]

export function Header({
  activeView,
  historyCount,
  selectedCount,
  onViewChange,
  user,
  isLoggingOut,
  onLogout,
  avatarUrl,
  onGoToLanding,
}: HeaderProps) {
  // Mục của tính năng đang tắt (trang admin → Tính năng) không hiện trên menu.
  const navigationItems = allNavigationItems.filter((item) => viewAvailable(item.view))
  const navigationView = activeView === 'settings' || activeView === 'plans' ? 'profile' : activeView
  const targetIndex = Math.max(0, navigationItems.findIndex((item) => item.view === navigationView))

  const trackRef = useRef<HTMLDivElement>(null)
  const [floatIndex, setFloatIndex] = useState(targetIndex)
  const [isDroplet, setIsDroplet] = useState(false)
  const floatRef = useRef(targetIndex)
  const sliderRef = useRef<HTMLSpanElement>(null)
  // Vẽ thấu kính thẳng vào style mỗi frame; state chỉ đổi theo bước 0.1 để icon cập nhật mà không render lại 60 lần/giây.
  const paintLens = useCallback((index: number, sx = 1, sy = 1) => {
    floatRef.current = index
    const slider = sliderRef.current
    if (slider) slider.style.transform = `translate3d(${index * 100}%, 0, 0) scale(${sx}, ${sy})`
    const stepped = Math.round(index * 10) / 10
    setFloatIndex((current) => (current === stepped ? current : stepped))
  }, [])
  useLayoutEffect(() => {
    paintLens(floatRef.current)
  }, [paintLens])
  const animRafRef = useRef(0)
  const dragRef = useRef<{
    active: boolean
    moved: boolean
    pointerId: number
    startX: number
    startIndex: number
    lastX: number
  }>({
    active: false,
    moved: false,
    pointerId: -1,
    startX: 0,
    startIndex: targetIndex,
    lastX: 0,
  })

  const animateLensTo = useCallback((destination: number) => {
    cancelAnimationFrame(animRafRef.current)
    const from = floatRef.current
    if (Math.abs(destination - from) < 0.005) {
      paintLens(destination)
      setIsDroplet(false)
      return
    }

    const reducedMotion =
      typeof window !== 'undefined' &&
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches

    if (reducedMotion) {
      paintLens(destination)
      setIsDroplet(false)
      return
    }

    const duration = Math.min(440, 260 + Math.abs(destination - from) * 32)
    const startTime = performance.now()
    setIsDroplet(true)

    const tick = (now: number) => {
      const t = Math.min(1, (now - startTime) / duration)
      // Spring-like easeOutBack nhẹ
      const c1 = 1.25
      const c3 = c1 + 1
      const eased = 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2)
      const next = from + (destination - from) * eased

      // Hiệu ứng giọt kính lồi phồng lên nhẹ ở giữa quãng trượt
      const bell = Math.sin(t * Math.PI)
      paintLens(next, 1 - bell * 0.08, 1 + bell * 0.16)

      if (t < 1) {
        animRafRef.current = requestAnimationFrame(tick)
      } else {
        paintLens(destination)
        setIsDroplet(false)
      }
    }

    animRafRef.current = requestAnimationFrame(tick)
  }, [paintLens])

  useEffect(() => () => cancelAnimationFrame(animRafRef.current), [])

  const prevTargetRef = useRef(targetIndex)
  useEffect(() => {
    if (prevTargetRef.current !== targetIndex) {
      prevTargetRef.current = targetIndex
      if (!dragRef.current.active) {
        animateLensTo(targetIndex)
      }
    }
  }, [targetIndex, animateLensTo])

  const openView = (event: MouseEvent<HTMLAnchorElement>, view: AppView, index: number) => {
    if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return
    event.preventDefault()
    if (dragRef.current.moved) {
      dragRef.current.moved = false
      return
    }
    if (index === targetIndex && activeView === view) return

    prevTargetRef.current = index
    animateLensTo(index)

    startTransition(() => {
      onViewChange(view)
    })
  }

  const onTrackPointerDown = (event: PointerEvent<HTMLDivElement>) => {
    if (event.button !== 0) return
    cancelAnimationFrame(animRafRef.current)
    dragRef.current = {
      active: true,
      moved: false,
      pointerId: event.pointerId,
      startX: event.clientX,
      startIndex: floatRef.current,
      lastX: event.clientX,
    }
  }

  const onTrackPointerMove = (event: PointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current
    if (!drag.active || drag.pointerId !== event.pointerId) return
    const dx = event.clientX - drag.startX
    if (!drag.moved && Math.abs(dx) < 6) return

    if (!drag.moved) {
      drag.moved = true
      setIsDroplet(true)
      event.currentTarget.setPointerCapture(event.pointerId)
    }

    const trackW = trackRef.current?.clientWidth || 470
    const slotW = (trackW - 12) / navigationItems.length
    const next = Math.max(0, Math.min(navigationItems.length - 1, drag.startIndex + dx / slotW))
    const vx = Math.abs(event.clientX - drag.lastX)
    drag.lastX = event.clientX

    paintLens(next, 0.9 + Math.min(0.14, vx * 0.008), 1.15 - Math.min(0.06, vx * 0.004))
  }

  const finishDrag = (event: PointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current
    if (!drag.active || drag.pointerId !== event.pointerId) return
    const wasMoved = drag.moved
    drag.active = false
    if (wasMoved) {
      if (event.currentTarget.hasPointerCapture(event.pointerId)) {
        event.currentTarget.releasePointerCapture(event.pointerId)
      }
      const nearest = Math.max(0, Math.min(navigationItems.length - 1, Math.round(floatRef.current)))
      const targetItem = navigationItems[nearest]
      prevTargetRef.current = nearest
      animateLensTo(nearest)
      if (targetItem && targetItem.view !== navigationView) {
        startTransition(() => {
          onViewChange(targetItem.view)
        })
      }
      window.setTimeout(() => {
        dragRef.current.moved = false
      }, 0)
    }
  }

  const onTrackKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return
    event.preventDefault()
    const delta = event.key === 'ArrowRight' ? 1 : -1
    const nextIdx = (targetIndex + delta + navigationItems.length) % navigationItems.length
    const nextItem = navigationItems[nextIdx]
    if (!nextItem) return
    prevTargetRef.current = nextIdx
    animateLensTo(nextIdx)
    startTransition(() => {
      onViewChange(nextItem.view)
    })
  }

  return (
    <header className="sticky top-0 z-40 border-b border-black/[0.055] bg-panel/90 px-3 py-2.5 backdrop-blur-xl sm:px-6 sm:py-3">
      <div className="mx-auto flex max-w-[1680px] items-center justify-between gap-3 lg:grid lg:grid-cols-[1fr_auto_1fr]">
        <div className="flex items-center justify-start gap-2 sm:gap-3">
          <button
            type="button"
            onClick={(event) => {
              if (onGoToLanding) {
                onGoToLanding()
              } else {
                openView(event as unknown as MouseEvent<HTMLAnchorElement>, 'feed', 0)
              }
            }}
            className="btn-mobile-glass group relative inline-flex h-11 items-center gap-3 rounded-full border border-black/15 bg-white/40 p-1.5 pr-5 text-ink shadow-[0_6px_20px_rgba(0,0,0,0.06)] transition-all duration-300 hover:border-black/25 hover:bg-white/65 hover:shadow-[0_8px_24px_rgba(0,0,0,0.10)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#8C6239]"
            title={tx('Quay lại trang chủ Fitsy')}
          >
            {/* Vòng sáng đa sắc xoay quanh biểu tượng Home (glow-ring-button trong suốt) */}
            <span className="relative flex size-8 shrink-0 items-center justify-center rounded-full">
              {/* Lớp phát sáng mềm */}
              <span
                aria-hidden="true"
                className="glow-ring-spin pointer-events-none absolute -inset-[2px] rounded-full opacity-80 blur-[3px]"
                style={{
                  background:
                    'conic-gradient(from 0deg, transparent 0deg, #3B82F6 55deg, #F59E0B 130deg, #FFFFFF 175deg, transparent 220deg, #3B82F6 300deg, transparent 360deg)',
                }}
              />
              {/* Vành sáng sắc nét */}
              <span
                aria-hidden="true"
                className="glow-ring-spin pointer-events-none absolute inset-0 rounded-full p-[1.5px]"
                style={{
                  background:
                    'conic-gradient(from 0deg, rgba(0,0,0,0.08) 0deg, #60A5FA 60deg, #FBBF24 135deg, #FFFFFF 180deg, rgba(0,0,0,0.08) 230deg, #3B82F6 305deg, rgba(0,0,0,0.08) 360deg)',
                }}
              >
                <span className="block size-full rounded-full bg-white/80 backdrop-blur-sm" />
              </span>
              <Home size={14} className="relative z-10 text-ink transition-transform duration-300 group-hover:scale-110" />
            </span>

            <span className="text-xs font-semibold tracking-wide text-ink sm:text-[13px]">{tx('Trang chủ')}</span>
          </button>
        </div>

        {/* Liquid Glass Capsule Navigation Bar - Căn chính giữa trang */}
        <nav className="hidden justify-center lg:flex" aria-label={tx('Điều hướng chính')}>
          <div
            ref={trackRef}
            onPointerDown={onTrackPointerDown}
            onPointerMove={onTrackPointerMove}
            onPointerUp={finishDrag}
            onPointerCancel={finishDrag}
            onKeyDown={onTrackKeyDown}
            style={{ '--nav-count': navigationItems.length } as CSSProperties}
            className="app-nav-track relative flex h-12 w-full max-w-[410px] touch-none select-none items-center rounded-full p-1.5 sm:h-13 sm:w-[470px]"
          >
            {/* Thấu kính thủy tinh lỏng (Liquid Glass Lens) trượt và kéo trực tiếp được */}
            <span
              ref={sliderRef}
              className={'app-nav-slider z-10 ' + (isDroplet ? 'is-droplet' : '')}
              aria-hidden="true"
            />

            <div className="relative z-20 grid h-full w-full" style={{ gridTemplateColumns: `repeat(${navigationItems.length}, minmax(0, 1fr))` }}>
              {navigationItems.map((item, index) => {
                const Icon = item.icon
                const proximity = Math.max(0, 1 - Math.abs(index - floatIndex))
                const isActive = proximity > 0.55 || (!isDroplet && navigationView === item.view)
                const count = item.view === 'outfits' ? historyCount : item.view === 'fitting' ? selectedCount : 0
                return (
                  <a
                    key={item.view}
                    href={appViewPaths[item.view]}
                    onClick={(event) => openView(event, item.view, index)}
                    draggable={false}
                    title={item.label}
                    aria-label={item.label}
                    aria-current={navigationView === item.view ? 'page' : undefined}
                    className={
                      'group flex h-full w-full items-center justify-center rounded-full transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#6E4BF2] ' +
                      (isActive
                        ? 'text-[#111114] dark:text-white'
                        : 'text-[#111114]/45 hover:text-[#111114]/80 dark:text-white/45 dark:hover:text-white/80')
                    }
                  >
                    <span className="relative flex items-center justify-center">
                      <Icon
                        size={Math.round(20 + proximity * 2)}
                        strokeWidth={isActive ? 2.35 : 1.75}
                        aria-hidden="true"
                      />
                      {count > 0 && (
                        <span
                          className={
                            'absolute -top-1.5 -right-2.5 flex h-4 min-w-4 items-center justify-center rounded-full px-1 text-[9px] font-bold shadow-xs transition-transform duration-300 ' +
                            (isActive
                              ? 'bg-[#111114] text-white ring-2 ring-white/80 dark:bg-white dark:text-[#16171a] dark:ring-[#16171a]'
                              : 'bg-[#111114]/85 text-white ring-1 ring-white/70 dark:bg-white/90 dark:text-[#16171a] dark:ring-[#16171a]')
                          }
                        >
                          {count}
                        </span>
                      )}
                    </span>
                    <span className="sr-only">{item.label}</span>
                  </a>
                )
              })}
            </div>
          </div>
        </nav>

        <div className="flex items-center justify-end">
          <div className="flex items-center gap-1 rounded-full border border-black/[0.06] bg-white/80 py-1 pl-1 pr-1.5 shadow-sm backdrop-blur-md sm:gap-2.5 sm:pl-1.5 sm:pr-2">
            <NotificationBell />
            {(user.role === 'admin' || user.role === 'moderator') && (
              <button type="button" onClick={() => onViewChange('admin')} className="grid size-8 place-items-center rounded-full bg-amber-50 text-amber-800 transition hover:bg-amber-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#6E4BF2]" aria-label={tx('Mở trang quản trị')} title={tx('Quản trị')}>
                <ShieldCheck size={15} />
              </button>
            )}
            <button type="button" onClick={() => onViewChange('profile')} className="relative shrink-0 rounded-full transition hover:scale-105 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#6E4BF2]" aria-label={tx('Mở hồ sơ')}>
              <Avatar name={user.displayName} src={avatarUrl} className="size-8 text-[10px] shadow-xs" />
              <span className="absolute bottom-0 right-0 size-2.5 rounded-full border-2 border-white bg-emerald-500" />
            </button>
            <div className="hidden min-w-0 pr-1 sm:block">
              <p className="max-w-28 truncate text-[11px] font-bold text-ink leading-tight">{user.displayName}</p>
              <p className="max-w-28 truncate text-[8.5px] font-medium text-ink/40">{user.email}</p>
            </div>
            <button type="button" onClick={() => onViewChange('plans')} className={`grid size-9 shrink-0 place-items-center rounded-full transition sm:size-7 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#6E4BF2] ${activeView === 'plans' ? 'bg-amber-100 text-amber-800' : 'text-ink/35 hover:bg-amber-50 hover:text-amber-700'}`} aria-label={tx('Xem gói đăng ký')} title={tx('Gói đăng ký')}><Crown size={13} /></button>
            <button type="button" onClick={() => onViewChange('settings')} className={`grid size-9 shrink-0 place-items-center rounded-full transition sm:size-7 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#6E4BF2] ${activeView === 'settings' ? 'bg-black/10 text-ink' : 'text-ink/35 hover:bg-black/5 hover:text-ink/70'}`} aria-label={tx('Mở cài đặt')} title={tx('Cài đặt')}><Settings size={13} /></button>
            <button type="button" onClick={onLogout} disabled={isLoggingOut} className="grid size-9 shrink-0 place-items-center rounded-full text-ink/35 transition hover:bg-red-50 hover:text-red-600 disabled:opacity-40 sm:size-7 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#6E4BF2]" aria-label={tx('Đăng xuất')} title={tx('Đăng xuất')}><LogOut size={13} /></button>
          </div>
        </div>
      </div>
    </header>
  )
}
