import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ExtractReadInterrupted, garmentApi } from '../../services/garment-api'
import { tryOnApi } from '../../services/try-on-api'
import type { Garment } from '../../types/fitting-room'
import { OutfitExtractForm } from './OutfitExtractForm'
import * as drafts from './upload-garment/photo-drafts'

const png = (name: string) => new File(['image'], name, { type: 'image/png' })
const first = png('1.png')
const second = png('2.png')
const props = { planLimit: 4, remainingSlots: 3, onSaved: vi.fn(), onDone: vi.fn(), onPickCategory: vi.fn() }
const add = () => fireEvent.click(screen.getByRole('button', { name: 'Thêm' }))

describe('Tách từng ảnh trong hàng chờ', () => {
  beforeEach(() => {
    vi.stubGlobal('URL', class extends URL {
      static createObjectURL() { return 'blob:preview' }
      static revokeObjectURL() {}
    })
    vi.spyOn(tryOnApi, 'getCredits').mockRejectedValue(new Error('offline'))
    vi.spyOn(garmentApi, 'startAiExtract').mockImplementation(async file => file.name)
    vi.spyOn(garmentApi, 'waitAiExtract').mockImplementation(async id => ({
      items: [{ id, category: 'tops' as const, name: id, description: '', studioImageUrl: '/' + id, isAiGenerated: true }],
    }))
    vi.stubGlobal('fetch', vi.fn(async () => ({ ok: true, blob: async () => new Blob(['x'], { type: 'image/png' }) })))
    vi.spyOn(garmentApi, 'create').mockImplementation(async input => ({ id: input.name, name: input.name, category: input.category } as Garment))
  })
  afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks(); vi.clearAllMocks() })

  it('kiểm tra lại đúng lượt đã gửi khi kết nối bị gián đoạn', async () => {
    vi.mocked(garmentApi.waitAiExtract).mockRejectedValueOnce(new ExtractReadInterrupted())
    render(<OutfitExtractForm {...props} />)
    fireEvent.paste(window, { clipboardData: { files: [first, second] } })
    add()
    fireEvent.click(await screen.findByRole('button', { name: 'Kiểm tra lại kết quả' }))
    await screen.findByAltText(first.name)
    expect(garmentApi.startAiExtract).toHaveBeenCalledTimes(1)
    expect(vi.mocked(garmentApi.waitAiExtract).mock.calls.map(([id]) => id)).toEqual([first.name, first.name])
  })

  it('chỉ gửi ảnh đã xác nhận, lưu nhãn riêng từng món và cập nhật giới hạn cho ảnh sau', async () => {
    const page = render(<OutfitExtractForm {...props} />)
    const picker = screen.getByLabelText('Tệp ảnh: Chọn ảnh')
    expect(picker).toHaveAttribute('multiple')
    fireEvent.change(picker, { target: { files: [first, second] } })
    expect(garmentApi.startAiExtract).not.toHaveBeenCalled()
    add()
    await screen.findByAltText(first.name)
    expect(garmentApi.startAiExtract).toHaveBeenCalledWith(first, 'tops', expect.objectContaining({ maxItems: 3 }))
    fireEvent.click(screen.getByText('Kiểu đồ và nhãn'))
    fireEvent.change(screen.getByLabelText('Kiểu đồ'), { target: { value: 'polo' } })
    fireEvent.click(screen.getByText('Nhãn phân loại'))
    fireEvent.click(screen.getByText('Du lịch'))
    fireEvent.click(screen.getByRole('button', { name: 'Thêm 1 món vào tủ' }))
    await screen.findByAltText('Ảnh đã chọn, ảnh gốc')
    expect(garmentApi.create).toHaveBeenCalledWith(expect.objectContaining({ name: first.name, itemType: 'polo', tags: ['travel'] }))
    expect(garmentApi.startAiExtract).toHaveBeenCalledTimes(1)
    page.rerender(<OutfitExtractForm {...props} remainingSlots={1} />)
    add()
    await screen.findByAltText(second.name)
    expect(garmentApi.startAiExtract).toHaveBeenLastCalledWith(second, 'tops', expect.objectContaining({ maxItems: 1 }))
    expect(screen.getByLabelText('Kiểu đồ')).toHaveValue('')
  })

  it('bỏ tệp rỗng và tệp vượt giới hạn, giữ ảnh sau khi một ảnh bị lỗi', async () => {
    vi.mocked(garmentApi.startAiExtract).mockRejectedValueOnce(new Error('Mất kết nối'))
    render(<OutfitExtractForm {...props} />)
    fireEvent.paste(window, { clipboardData: { files: [first, new File([], 'empty.png', { type: 'image/png' }), second, ...['3','4','5','6'].map(png)] } })
    expect(screen.getByRole('alert')).toHaveTextContent('Đã bỏ qua 1 ảnh')
    expect(screen.getByRole('alert')).toHaveTextContent('tối đa 5 ảnh')
    add()
    await screen.findByText('Mất kết nối')
    fireEvent.click(screen.getByText('Bỏ qua ảnh hiện tại'))
    add()
    await screen.findByAltText(second.name)
    expect(garmentApi.startAiExtract).toHaveBeenCalledTimes(2)
  })

  it('mở lại đúng ảnh dở dang cùng hàng chờ mà không tạo thêm lượt', async () => {
    vi.stubGlobal('indexedDB', {})
    vi.spyOn(drafts, 'readDraft').mockResolvedValue({ file: first, pending: [second], items: null, count: 1, jobId: '1.png', failed: [] })
    const write = vi.spyOn(drafts, 'writeDraft').mockResolvedValue()
    render(<OutfitExtractForm {...props} userId="user-1" />)
    await screen.findByAltText(first.name)
    expect(garmentApi.startAiExtract).not.toHaveBeenCalled()
    expect(garmentApi.waitAiExtract).toHaveBeenCalledWith('1.png', expect.objectContaining({ expectedUserId: 'user-1' }))
    fireEvent.click(screen.getByText(/Bỏ kết quả/))
    await waitFor(() => expect(write).toHaveBeenLastCalledWith(drafts.outfitExtractDraftKey('user-1'), expect.objectContaining({ file: second, pending: [], items: null, jobId: null })))
  })
})
