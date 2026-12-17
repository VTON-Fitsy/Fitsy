import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { PhotoDraft } from './upload-garment/photo-drafts'

const stored = new Map<string, PhotoDraft>()
vi.mock('./upload-garment/photo-drafts', () => ({
  readPhotoDraft: vi.fn(async (key: string) => stored.get(key) ?? null),
  writePhotoDraft: vi.fn(async (key: string, draft: PhotoDraft) => { stored.set(key, draft) }),
}))

const { UploadGarmentModal } = await import('./UploadGarmentModal')

describe('UploadGarmentModal draft', () => {
  beforeEach(() => {
    stored.clear()
    vi.stubGlobal('indexedDB', {})
    vi.stubGlobal('URL', class extends URL {
      static createObjectURL() { return 'blob:preview' }
      static revokeObjectURL() {}
    })
  })
  afterEach(() => vi.unstubAllGlobals())

  it('keeps the generated item after the form is closed, until the user saves', async () => {
    const onClose = vi.fn()
    const first = render(<UploadGarmentModal open defaultCategory="tops" userId="u1" onClose={onClose} onSaved={vi.fn()} />)
    await waitFor(() => expect(screen.getByRole('button', { name: /Chọn tối đa \d+ ảnh/ })).toBeEnabled())
    fireEvent.change(screen.getByLabelText('Tên món đồ'), { target: { value: 'Áo khoác da' } })
    fireEvent.click(screen.getByRole('radio', { name: 'Áo khoác' }))
    fireEvent.click(screen.getByRole('button', { name: 'Đóng' }))
    await waitFor(() => expect(onClose).toHaveBeenCalled())
    first.unmount()

    const draft = [...stored.values()][0]
    expect(draft.form).toMatchObject({ name: 'Áo khoác da', category: 'outerwear' })

    // Món đã tách nền (ảnh kết quả) cũng được giữ lại.
    const front = new File(['front'], 'front.png', { type: 'image/png' })
    const processed = new Blob(['cut'], { type: 'image/png' })
    stored.set([...stored.keys()][0], { ...draft, front, form: { ...draft.form!, frontProcessed: processed } })

    // Mở lại từ tab khác: vẫn thấy món đang làm dở.
    render(<UploadGarmentModal open defaultCategory="bottoms" userId="u1" onClose={vi.fn()} onSaved={vi.fn()} />)
    await waitFor(() => expect(screen.getByLabelText('Tên món đồ')).toHaveValue('Áo khoác da'))
    expect(screen.getByRole('radio', { name: 'Áo khoác' })).toHaveAttribute('aria-checked', 'true')
    expect(screen.getByRole('button', { name: 'Lưu món đồ' })).toBeEnabled()
    await act(async () => { await new Promise((resolve) => setTimeout(resolve, 350)) })
    expect([...stored.values()][0].form?.frontProcessed).toBe(processed)
  })
})
