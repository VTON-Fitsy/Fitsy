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

describe('LandingPage (sàn diễn, quy trình & tính năng)', () => {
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

  it('renders the process & features section with its heading and all 7 cards', () => {
    render(<LandingPage onOpenAuth={vi.fn()} />)

    expect(screen.getByRole('heading', { name: 'Từ tủ đồ sẵn có đến bản phối hoàn hảo.', level: 2 })).toBeInTheDocument()

    for (const title of [
      'Số hoá tủ đồ',
      'Phối đồ thời tiết',
      'Bảng màu Stylist',
      'Thử đồ ảo AI',
      'Tủ đồ con nhộng',
      'Bình chọn kín đáo',
      'Bộ sưu tập riêng',
    ]) {
      expect(screen.getByRole('heading', { name: title, level: 3 })).toBeInTheDocument()
    }
  })

  it('moves the feature carousel with ArrowRight and ArrowLeft', async () => {
    render(<LandingPage onOpenAuth={vi.fn()} />)

    const deck = screen.getByRole('region', { name: 'Thẻ quy trình và tính năng' })

    // Mở đầu ở thẻ 04 (Thử đồ ảo AI)
    expect(screen.getByText(/^Bước 04 — /)).toBeInTheDocument()

    fireEvent.keyDown(deck, { key: 'ArrowRight' })
    expect(await screen.findByText(/^Tối ưu tủ đồ — /)).toBeInTheDocument()

    fireEvent.keyDown(deck, { key: 'ArrowLeft' })
    expect(await screen.findByText(/^Bước 04 — /)).toBeInTheDocument()
  })

  it('switches looks on the runway using keyboard arrow keys ArrowRight and ArrowLeft', () => {
    render(<LandingPage onOpenAuth={vi.fn()} />)

    const stage = () => screen.getByRole('group', { name: /^Sàn diễn: / })

    expect(stage()).toHaveAccessibleName(/look 1 trên \d+/)

    fireEvent.keyDown(stage(), { key: 'ArrowRight' })
    expect(stage()).toHaveAccessibleName(/look 2 trên \d+/)

    fireEvent.keyDown(stage(), { key: 'ArrowRight' })
    expect(stage()).toHaveAccessibleName(/look 3 trên \d+/)

    fireEvent.keyDown(stage(), { key: 'ArrowLeft' })
    expect(stage()).toHaveAccessibleName(/look 2 trên \d+/)
  })

  it('switches looks on the runway using next and prev buttons', () => {
    render(<LandingPage onOpenAuth={vi.fn()} />)

    const stage = () => screen.getByRole('group', { name: /^Sàn diễn: / })

    expect(stage()).toHaveAccessibleName(/look 1 trên \d+/)

    fireEvent.click(screen.getByRole('button', { name: 'Bộ sau' }))
    expect(stage()).toHaveAccessibleName(/look 2 trên \d+/)

    fireEvent.click(screen.getByRole('button', { name: 'Bộ trước' }))
    expect(stage()).toHaveAccessibleName(/look 1 trên \d+/)
  })

  it('jumps to the features section when the navigation menu button is clicked', () => {
    render(<LandingPage onOpenAuth={vi.fn()} />)

    const featuresDot = screen.getByRole('button', { name: /Đi tới mục 3: Tính năng/ })
    expect(featuresDot).not.toHaveAttribute('aria-current')

    const navBtns = screen.getAllByRole('button', { name: 'Tính Năng' })
    expect(navBtns.length).toBeGreaterThanOrEqual(1)
    fireEvent.click(navBtns[0])

    // jsdom không có bố cục nên window.scrollTo không được gọi; trạng thái phân trang là dấu hiệu quan sát được.
    expect(featuresDot).toHaveAttribute('aria-current', 'step')
  })
})