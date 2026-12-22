import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { socialApi } from '../../services/social-api'
import { PublishStatus } from './PublishStatus'
import { clearPublishing, startPublishing } from './publish-queue'
import { publishStorage, type StoredJob } from './publish-storage'

vi.mock('../../services/social-api', () => ({ socialApi: { publish: vi.fn(), act: vi.fn() } }))
vi.mock('./publish-storage', () => ({ publishStorage: { save: vi.fn(async () => undefined), remove: vi.fn(async () => undefined), list: vi.fn(async () => []) } }))

const content = { kind: 'post' as const, files: [new File(['x'], 'a.webp', { type: 'image/webp' })], fields: { caption: 'Đi làm', visibility: 'friends' } }
const formOf = (call: number) => vi.mocked(socialApi.publish).mock.calls[call]![0]

describe('publish queue', () => {
  beforeEach(() => {
    URL.createObjectURL ??= () => 'blob:preview'
    URL.revokeObjectURL ??= () => undefined
    vi.mocked(socialApi.publish).mockReset()
    vi.mocked(socialApi.act).mockReset()
    vi.mocked(publishStorage.list).mockReset().mockResolvedValue([])
  })
  afterEach(() => clearPublishing('u1'))

  it('keeps showing the post after the page that started it is gone, then reports success', async () => {
    let finish!: (snapshot: never) => void
    vi.mocked(socialApi.publish).mockReturnValue(new Promise(resolve => { finish = resolve }))
    render(<PublishStatus userId="u1" />)
    act(() => startPublishing('u1', content))
    expect(await screen.findByText('Đang đăng bài…')).toBeInTheDocument()
    await waitFor(() => expect(socialApi.publish).toHaveBeenCalled())
    await act(async () => finish({} as never))
    expect(await screen.findByText('Đã đăng bài')).toBeInTheDocument()
  })

  it('retries a failed post with the same id so the server cannot create it twice', async () => {
    vi.mocked(socialApi.publish).mockRejectedValueOnce(new TypeError('Failed to fetch')).mockResolvedValueOnce({} as never)
    render(<PublishStatus userId="u1" />)
    act(() => startPublishing('u1', content))
    expect(await screen.findByText('Kết nối tới máy chủ bị gián đoạn. Vui lòng thử lại.')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Thử lại' }))
    expect(await screen.findByText('Đã đăng bài')).toBeInTheDocument()
    expect(formOf(0).get('clientId')).toMatch(/^[0-9a-f-]{36}$/)
    expect(formOf(1).get('clientId')).toBe(formOf(0).get('clientId'))
  })

  it('sends an interrupted post again after a reload, but leaves a failed one for the user', async () => {
    const stored = (id: string, extra: Partial<StoredJob> = {}) => ({ ...content, id, userId: 'u1', createdAt: Date.now(), ...extra }) as StoredJob
    vi.mocked(publishStorage.list).mockResolvedValueOnce([stored('job-sending'), stored('job-failed', { failed: 'Ảnh không hợp lệ.' })])
    vi.mocked(socialApi.publish).mockResolvedValue({} as never)
    render(<PublishStatus userId="u1" />)
    expect(await screen.findByText('Ảnh không hợp lệ.')).toBeInTheDocument()
    expect(await screen.findByText('Đã đăng bài')).toBeInTheDocument()
    expect(socialApi.publish).toHaveBeenCalledTimes(1)
    expect(formOf(0).get('clientId')).toBe('job-sending')
  })
})
