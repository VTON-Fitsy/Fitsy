import { render, screen, fireEvent, waitFor, within } from '@testing-library/react'
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { HowItWorksSteps } from './HowItWorksSteps'
import { LandingPage } from './LandingPage'
import { setAppLanguage, setAppLanguageLive } from '../../i18n'

vi.mock('../../i18n', async (importOriginal) => ({ ...await importOriginal<typeof import('../../i18n')>(), setAppLanguage: vi.fn() }))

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

    expect(screen.getByRole('heading', { name: 'Từ tủ đồ đến bộ phối của bạn', level: 2 })).toBeInTheDocument()

    for (const title of [
      'Số hóa tủ đồ',
      'Phối theo thời tiết',
      'Phối màu',
      'Thử đồ bằng AI',
      'Tủ đồ tối giản',
      'Bình chọn',
      'Bộ sưu tập riêng',
    ]) {
      // Xấp thẻ chỉ để thẻ ở giữa cho trình đọc màn hình; các thẻ khác có aria-hidden nhưng vẫn được vẽ.
      expect(screen.getByRole('heading', { name: title, level: 3, hidden: true })).toBeInTheDocument()
    }
  })

  it('moves the feature carousel with ArrowRight and ArrowLeft', async () => {
    render(<LandingPage onOpenAuth={vi.fn()} />)

    const deck = screen.getByRole('region', { name: 'Thẻ tính năng' })
    // Thẻ đang ở giữa là thẻ duy nhất không bị aria-hidden; dưới xấp thẻ có số thứ tự "04 / 07".
    const activeTitle = () => within(deck).getByRole('heading', { level: 3 })
    expect(activeTitle()).toHaveTextContent('Thử đồ bằng AI')
    expect(screen.getByText('04 / 07')).toBeInTheDocument()

    fireEvent.keyDown(deck, { key: 'ArrowRight' })
    await waitFor(() => expect(activeTitle()).toHaveTextContent('Tủ đồ tối giản'))
    expect(screen.getByText('05 / 07')).toBeInTheDocument()

    fireEvent.keyDown(deck, { key: 'ArrowLeft' })
    await waitFor(() => expect(activeTitle()).toHaveTextContent('Thử đồ bằng AI'))
    expect(screen.getByText('04 / 07')).toBeInTheDocument()
  })

  it('switches looks on the runway using keyboard arrow keys ArrowRight and ArrowLeft', () => {
    render(<LandingPage onOpenAuth={vi.fn()} />)

    const stage = () => screen.getByRole('group', { name: /^Sàn diễn · / })

    expect(stage()).toHaveAccessibleName(/1\/\d+$/)

    fireEvent.keyDown(stage(), { key: 'ArrowRight' })
    expect(stage()).toHaveAccessibleName(/2\/\d+$/)

    fireEvent.keyDown(stage(), { key: 'ArrowRight' })
    expect(stage()).toHaveAccessibleName(/3\/\d+$/)

    fireEvent.keyDown(stage(), { key: 'ArrowLeft' })
    expect(stage()).toHaveAccessibleName(/2\/\d+$/)
  })

  it('switches looks on the runway using next and prev buttons', () => {
    render(<LandingPage onOpenAuth={vi.fn()} />)

    const stage = () => screen.getByRole('group', { name: /^Sàn diễn · / })

    expect(stage()).toHaveAccessibleName(/1\/\d+$/)

    fireEvent.click(screen.getByRole('button', { name: 'Bộ sau' }))
    expect(stage()).toHaveAccessibleName(/2\/\d+$/)

    fireEvent.click(screen.getByRole('button', { name: 'Bộ trước' }))
    expect(stage()).toHaveAccessibleName(/1\/\d+$/)
  })

  it('jumps to the features section when the navigation menu button is clicked', () => {
    render(<LandingPage onOpenAuth={vi.fn()} />)

    const target = document.getElementById('how-it-works')
    const scrollIntoView = vi.fn()
    Object.defineProperty(target, 'scrollIntoView', { value: scrollIntoView })

    const nav = screen.getByRole('navigation', { name: 'Đi đến một mục' })
    fireEvent.click(within(nav).getByRole('button', { name: 'Tính năng' }))
    expect(scrollIntoView).toHaveBeenCalledWith({ behavior: 'smooth', block: 'start' })
  })
  it('reloads the whole app in the selected language', () => {
    const page = render(<LandingPage onOpenAuth={vi.fn()} />)
    try {
      fireEvent.change(screen.getByLabelText('Ngôn ngữ'), { target: { value: 'en' } })
      expect(setAppLanguage).toHaveBeenCalledWith('en')
      page.unmount()
      setAppLanguageLive('en')
      render(<LandingPage onOpenAuth={vi.fn()} />)
      expect(screen.getByRole('heading', { name: 'From your wardrobe to your next outfit' })).toBeInTheDocument()
      expect(screen.getByLabelText('Language')).toHaveValue('en')
    } finally { setAppLanguageLive('vi') }
  })
})
