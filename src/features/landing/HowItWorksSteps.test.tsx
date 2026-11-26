import { render, screen, fireEvent } from '@testing-library/react'
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { HowItWorksSteps } from './HowItWorksSteps'
import { LandingPage } from './LandingPage'

describe('HowItWorksSteps Component', () => {
  it('renders all 4 step cards with their details', () => {
    const handleCollapse = vi.fn()
    render(<HowItWorksSteps onCollapse={handleCollapse} />)

    expect(screen.getByText('BƯỚC 01')).toBeInTheDocument()
    expect(screen.getByText('Số hoá tủ đồ')).toBeInTheDocument()
    expect(screen.getByText('BƯỚC 02')).toBeInTheDocument()
    expect(screen.getByText('Đồng bộ thời tiết & sự kiện')).toBeInTheDocument()
    expect(screen.getByText('BƯỚC 03')).toBeInTheDocument()
    expect(screen.getByText('Gợi ý phối đồ hài hoà')).toBeInTheDocument()
    expect(screen.getByText('BƯỚC 04')).toBeInTheDocument()
    expect(screen.getByText('Thử đồ ảo & Lookbook')).toBeInTheDocument()

    // Check tags and previews
    expect(screen.getByText('⚡ Tách nền 0.8s')).toBeInTheDocument()
    expect(screen.getByText('🌤️ Nhiệt độ thực tế')).toBeInTheDocument()
    expect(screen.getByText('🎨 Bảng màu Stylist')).toBeInTheDocument()
    expect(screen.getByText('📸 Poster Lookbook 2K')).toBeInTheDocument()
  })

  it('renders step count indicators 01 to 04', () => {
    render(<HowItWorksSteps />)
    expect(screen.getByText('01')).toBeInTheDocument()
    expect(screen.getByText('02')).toBeInTheDocument()
    expect(screen.getByText('03')).toBeInTheDocument()
    expect(screen.getByText('04')).toBeInTheDocument()
  })
})

describe('LandingPage Sections (Cơ chế hoạt động, Tính năng, Demo)', () => {
  beforeEach(() => {
    window.scrollTo = vi.fn()
    if (!window.matchMedia) {
      window.matchMedia = vi.fn().mockImplementation((query) => ({
        matches: false,
        media: query,
        onchange: null,
        addListener: vi.fn(),
        removeListener: vi.fn(),
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
        dispatchEvent: vi.fn(),
      }))
    }
  })

  it('renders Section Cơ Chế Hoạt Động open by default with all steps visible immediately', () => {
    render(<LandingPage onOpenAuth={vi.fn()} />)

    // Heading exists
    expect(screen.getByRole('heading', { name: 'Cơ Chế Hoạt Động', level: 2 })).toBeInTheDocument()

    // All steps are visible without needing any click
    expect(screen.getByText('Số hoá tủ đồ')).toBeInTheDocument()
    expect(screen.getByText('Đồng bộ thời tiết & sự kiện')).toBeInTheDocument()
    expect(screen.getByText('Gợi ý phối đồ hài hoà')).toBeInTheDocument()
    expect(screen.getByText('Thử đồ ảo & Lookbook')).toBeInTheDocument()
  })

  it('renders Section Tính Năng Cốt Lõi open by default with short descriptions (<= 8 words)', () => {
    render(<LandingPage onOpenAuth={vi.fn()} />)

    expect(screen.getByRole('heading', { name: 'Tính Năng Cốt Lõi', level: 2 })).toBeInTheDocument()

    // Feature cards are visible
    const desc1 = screen.getByText('Phối đồ hợp thời tiết ngoài trời.')
    const desc2 = screen.getByText('Tối ưu trang phục sẵn có mỗi ngày.')
    const desc3 = screen.getByText('Hỏi ý kiến bạn bè nhanh chóng.')
    const desc4 = screen.getByText('Lưu trữ các bản phối tâm đắc.')

    expect(desc1).toBeInTheDocument()
    expect(desc2).toBeInTheDocument()
    expect(desc3).toBeInTheDocument()
    expect(desc4).toBeInTheDocument()

    // Ensure description word count is at most 8 words
    expect(desc1.textContent?.trim().split(/\s+/).length).toBeLessThanOrEqual(8)
    expect(desc2.textContent?.trim().split(/\s+/).length).toBeLessThanOrEqual(8)
    expect(desc3.textContent?.trim().split(/\s+/).length).toBeLessThanOrEqual(8)
    expect(desc4.textContent?.trim().split(/\s+/).length).toBeLessThanOrEqual(8)
  })

  it('switches looks in TryOnMuseumShowcase using keyboard arrow keys ArrowRight and ArrowLeft', () => {
    render(<LandingPage onOpenAuth={vi.fn()} />)

    // Initially look 01
    expect(screen.getByText(/Mẫu thử 01 \/ 05/i)).toBeInTheDocument()

    // Press ArrowRight -> switches to Look 02
    fireEvent.keyDown(window, { key: 'ArrowRight' })
    expect(screen.getByText(/Mẫu thử 02 \/ 05/i)).toBeInTheDocument()

    // Press ArrowRight again -> switches to Look 03
    fireEvent.keyDown(window, { key: 'ArrowRight' })
    expect(screen.getByText(/Mẫu thử 03 \/ 05/i)).toBeInTheDocument()

    // Press ArrowLeft -> returns to Look 02
    fireEvent.keyDown(window, { key: 'ArrowLeft' })
    expect(screen.getByText(/Mẫu thử 02 \/ 05/i)).toBeInTheDocument()
  })

  it('switches looks in TryOnMuseumShowcase using next and prev buttons', () => {
    render(<LandingPage onOpenAuth={vi.fn()} />)

    const nextBtn = screen.getByRole('button', { name: /Trang phục tiếp theo/i })
    const prevBtn = screen.getByRole('button', { name: /Trang phục trước/i })

    expect(screen.getByText(/Mẫu thử 01 \/ 05/i)).toBeInTheDocument()

    fireEvent.click(nextBtn)
    expect(screen.getByText(/Mẫu thử 02 \/ 05/i)).toBeInTheDocument()

    fireEvent.click(prevBtn)
    expect(screen.getByText(/Mẫu thử 01 \/ 05/i)).toBeInTheDocument()
  })

  it('scrolls to section when navigation menu button is clicked', () => {
    render(<LandingPage onOpenAuth={vi.fn()} />)

    const navBtns = screen.getAllByRole('button', { name: /Cơ Chế Hoạt Động/i })
    expect(navBtns.length).toBeGreaterThanOrEqual(1)
    fireEvent.click(navBtns[0])
    // window.scrollTo was called
    expect(window.scrollTo).toHaveBeenCalled()
  })
})
