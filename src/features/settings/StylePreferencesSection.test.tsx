import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { StylePreferencesSection } from './StylePreferencesSection'

const api = vi.hoisted(() => ({
  fetchStyleProfile: vi.fn(),
  saveStyleProfile: vi.fn(),
  DEFAULT_STYLE_PROFILE: { favoriteStyles: [], favoriteColors: [], bannedStyles: [], bannedColors: [], comfortPriority: 3 },
}))
vi.mock('../../services/style-profile-api', () => api)

describe('StylePreferencesSection', () => {
  beforeEach(() => {
    api.fetchStyleProfile.mockResolvedValue({ favoriteStyles: [], favoriteColors: [], bannedStyles: [], bannedColors: [], comfortPriority: 3 })
    api.saveStyleProfile.mockImplementation(async (profile) => profile)
  })
  afterEach(() => { vi.clearAllMocks() })

  it('chọn màu không bao giờ mặc rồi Lưu gửi đúng hồ sơ', async () => {
    render(<StylePreferencesSection />)
    const banned = await screen.findByRole('group', { name: 'Màu không bao giờ mặc' })
    fireEvent.click(within(banned).getByRole('button', { name: 'Đỏ' }))
    fireEvent.click(screen.getByRole('button', { name: 'Lưu gu phối đồ' }))
    await waitFor(() => expect(api.saveStyleProfile).toHaveBeenCalledWith(expect.objectContaining({ bannedColors: ['red'] })))
  })

  it('chọn màu yêu thích đã bị cấm thì bỏ khỏi danh sách cấm', async () => {
    render(<StylePreferencesSection />)
    const banned = await screen.findByRole('group', { name: 'Màu không bao giờ mặc' })
    fireEvent.click(within(banned).getByRole('button', { name: 'Đỏ' }))
    fireEvent.click(within(screen.getByRole('group', { name: 'Màu yêu thích' })).getByRole('button', { name: 'Đỏ' }))
    expect(within(banned).getByRole('button', { name: 'Đỏ' })).toHaveAttribute('aria-pressed', 'false')
    fireEvent.click(screen.getByRole('button', { name: 'Lưu gu phối đồ' }))
    await waitFor(() => expect(api.saveStyleProfile).toHaveBeenCalledWith(expect.objectContaining({ favoriteColors: ['red'], bannedColors: [] })))
  })

  it('tải hồ sơ lỗi thì không cho lưu để khỏi ghi đè gu thật', async () => {
    api.fetchStyleProfile.mockRejectedValue(new Error('offline'))
    render(<StylePreferencesSection />)
    expect(await screen.findByText('Không tải được gu phối đồ.')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Lưu gu phối đồ' })).toBeNull()
  })
})
