import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { ImageLightbox } from './ImageLightbox'

describe('ImageLightbox', () => {
  it('retries an upload once, then resets when the photo changes', () => {
    const view = render(<ImageLightbox open src="/uploads/a.png" alt="Look" onClose={vi.fn()} />)
    fireEvent.error(screen.getByRole('img'))
    expect(screen.getByRole('img').getAttribute('src')).toMatch(/\/uploads\/a.png\?proxy=1$/)
    fireEvent.error(screen.getByRole('img'))
    expect(screen.getByRole('status')).toHaveTextContent('Không thể tải ảnh')
    view.rerender(<ImageLightbox open src="/uploads/b.png" alt="Look" onClose={vi.fn()} />)
    expect(screen.getByRole('img')).toHaveAttribute('src', '/uploads/b.png')
  })

  it('renders through a top-level portal and closes with Escape', () => {
    const onClose = vi.fn()
    const { unmount } = render(
      <ImageLightbox open src="/outfit.png" alt="Outfit" onClose={onClose} />,
    )

    const dialog = screen.getByRole('dialog', { name: 'Xem ảnh phóng to' })
    expect(dialog.parentElement?.parentElement).toBe(document.body)
    expect(dialog.parentElement).toHaveClass('z-[200]')
    expect(document.body.style.overflow).toBe('hidden')

    fireEvent.keyDown(window, { key: 'Escape' })
    expect(onClose).toHaveBeenCalledTimes(1)

    unmount()
    expect(document.body.style.overflow).toBe('')
  })
})
