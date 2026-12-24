import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { UploadGarmentModal } from './UploadGarmentModal'

describe('UploadGarmentModal', () => {
  it('preselects the wardrobe tab as the category and lets the user change it in the form', () => {
    render(
      <UploadGarmentModal
        open
        defaultCategory="bottoms"
        onClose={vi.fn()}
        onSaved={vi.fn()}
      />,
    )

    expect(screen.getByRole('heading', { name: 'Thêm món đồ' })).toBeInTheDocument()
    expect(screen.getByLabelText('Tên món đồ')).toHaveAttribute('placeholder', 'Ví dụ: Quần jeans xanh')
    expect(screen.getByText('Ảnh món đồ')).toBeInTheDocument()
    expect(screen.queryByText(/hoặc ảnh phối đồ/)).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Lưu món đồ' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Tách nền' })).toBeInTheDocument()
    expect(screen.queryByText(/AI & FLUX/i)).not.toBeInTheDocument()
    expect(screen.getByText('Trước · Gốc')).toBeInTheDocument()
    expect(screen.getByText('Sau · Đã tách')).toBeInTheDocument()

    const picker = screen.getByRole('radiogroup', { name: 'Loại đồ' })
    expect(picker).toBeInTheDocument()
    expect(screen.getByRole('radio', { name: 'Quần' })).toHaveAttribute('aria-checked', 'true')
    fireEvent.click(screen.getByRole('radio', { name: 'Áo khoác' }))
    expect(screen.getByRole('radio', { name: 'Áo khoác' })).toHaveAttribute('aria-checked', 'true')
    expect(screen.getByRole('radio', { name: 'Quần' })).toHaveAttribute('aria-checked', 'false')
    expect(screen.getByLabelText('Tên món đồ')).toHaveAttribute('placeholder', 'Ví dụ: Áo khoác denim')
    expect(screen.queryByLabelText(/Tách cả set/i)).not.toBeInTheDocument()
  })

  it('chưa có ảnh thì hướng dẫn chỉ vào nút chọn ảnh', () => {
    const { container } = render(<UploadGarmentModal open defaultCategory="tops" onClose={vi.fn()} onSaved={vi.fn()} />)
    expect(container.querySelector('[data-guide="add-photo"]')).toBeEnabled()
    expect(container.querySelector('[data-guide="add-category"]')).toBeNull()
    expect(container.querySelector('[data-guide="add-extract"]')).toBeDisabled()
    expect(container.querySelector('[data-guide="add-save"]')).toBeDisabled()
  })

  it('dùng một vùng cuộn trên mobile và tách vùng cuộn trên desktop', () => {
    const { container } = render(
      <UploadGarmentModal
        open
        defaultCategory="tops"
        onClose={vi.fn()}
        onSaved={vi.fn()}
      />,
    )

    const content = container.querySelector('.lg\\:grid-cols-\\[330px_minmax\\(0\\,1fr\\)\\]')
    expect(content).toHaveClass('overflow-y-auto', 'lg:overflow-hidden')

    // Mobile để nội dung chảy tự nhiên; desktop mới khóa cột form.
    const leftCol = container.querySelector('.lg\\:grid-cols-\\[330px_minmax\\(0\\,1fr\\)\\] > div:first-child')
    expect(leftCol).toHaveClass('overflow-visible', 'lg:overflow-hidden')

    // Mobile dùng vùng cuộn chung; desktop cho phép riêng cột ảnh cuộn.
    const rightCol = container.querySelector('.lg\\:grid-cols-\\[330px_minmax\\(0\\,1fr\\)\\] > div:last-child')
    expect(rightCol).toHaveClass('overflow-visible', 'lg:overflow-y-auto')
  })

  it('accepts a scoped paste and a file drop, queues valid photos, and advances without submitting', () => {
    vi.stubGlobal('URL', class extends URL {
      static createObjectURL() { return 'blob:preview' }
      static revokeObjectURL() {}
    })
    const onSaved = vi.fn()
    const page = render(<UploadGarmentModal open defaultCategory="tops" onClose={vi.fn()} onSaved={onSaved} />)
    try {
      const png = (name: string) => new File(['image'], name, { type: 'image/png' })
      fireEvent.paste(screen.getByRole('button', { name: /Chọn tối đa \d+ ảnh/ }), {
        clipboardData: { files: [png('a.png')] },
      })
      expect(screen.getByText('a.png')).toBeInTheDocument()
      fireEvent.drop(screen.getByRole('region', { name: 'Thêm nhiều ảnh' }), {
        dataTransfer: { files: [png('b.png'), png('c.png'), png('d.png'), png('e.png'), png('f.png'),
          new File(['wrong'], 'bad.gif', { type: 'image/gif' })] },
      })
      expect(screen.getByRole('status')).toHaveTextContent('Đã bỏ qua 1 ảnh.')
      expect(screen.getByRole('status')).toHaveTextContent('Mỗi lượt giữ tối đa 5 ảnh.')
      expect(screen.getByText('4 ảnh chờ. Tiếp theo là b.png.')).toBeInTheDocument()
      fireEvent.click(screen.getByRole('button', { name: 'Bỏ qua ảnh hiện tại' }))
      expect(screen.getByText('b.png')).toBeInTheDocument()
      expect(screen.getByText('3 ảnh chờ. Tiếp theo là c.png.')).toBeInTheDocument()
      expect(onSaved).not.toHaveBeenCalled()
    } finally {
      page.unmount()
      vi.unstubAllGlobals()
    }
  })
})
