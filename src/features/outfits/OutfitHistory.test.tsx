import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { socialApi } from '../../services/social-api'
import { OutfitHistory } from './OutfitHistory'

vi.mock('../../services/social-api', async (importOriginal) => {
  const original = await importOriginal<typeof import('../../services/social-api')>()
  return { ...original, socialApi: { ...original.socialApi, snapshot: vi.fn() } }
})

afterEach(() => {
  vi.clearAllMocks()
})

const outfit = { id: 'outfit-1', frontImageUrl: '/uploads/f.webp', backImageUrl: null, garmentIds: [], createdAt: '2026-12-01T00:00:00.000Z' }

describe('OutfitHistory', () => {
  it('shows an error with retry instead of an endless spinner when friends cannot load', async () => {
    vi.mocked(socialApi.snapshot).mockRejectedValueOnce(new Error('offline')).mockReturnValueOnce(new Promise(() => {}))
    render(<OutfitHistory outfits={[outfit]} isLoading={false} error={null} onDelete={async () => {}} onBack={() => {}} />)
    expect(await screen.findByRole('alert')).toHaveTextContent('Chưa tải được danh sách bạn bè.')
    expect(screen.queryByRole('button', { name: 'Xin ý kiến bạn bè' })).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Thử lại' }))
    await waitFor(() => expect(socialApi.snapshot).toHaveBeenCalledTimes(2))
    // While retrying the poll button is back in its loading state.
    expect(screen.getByRole('button', { name: 'Xin ý kiến bạn bè' })).toBeDisabled()
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })
})
