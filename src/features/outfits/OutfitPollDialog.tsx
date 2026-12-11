import { useEffect, useId, useRef } from 'react'
import { createPortal } from 'react-dom'
import type { SharedOutfit, SocialSnapshot } from '../../../server/social/types'
import type { Act } from '../social/SocialPage'
import { PollComposer } from '../social/Voting'
import { t } from '../../i18n'

type OutfitPollDialogProps = {
  data: SocialSnapshot
  outfits: SharedOutfit[]
  act: Act
  error: string | null
  onClose: () => void
  onCreateOutfit: () => void
}

/** "Xin ý kiến bạn bè" từ Bộ đồ của tôi: mở khung tạo bình chọn outfit có sẵn trong một hộp thoại. */
export function OutfitPollDialog({ data, outfits, act, error, onClose, onCreateOutfit }: OutfitPollDialogProps) {
  const dialogRef = useRef<HTMLElement>(null)
  const titleId = useId()
  // Giữ hàm đóng mới nhất mà không chạy lại phần đặt con trỏ mỗi lần cha vẽ lại.
  const onCloseRef = useRef(onClose)
  useEffect(() => { onCloseRef.current = onClose }, [onClose])

  useEffect(() => {
    const previous = document.activeElement instanceof HTMLElement ? document.activeElement : null
    const focusable = () => Array.from(dialogRef.current?.querySelectorAll<HTMLElement>(
      'button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), a[href], [tabindex]:not([tabindex="-1"])',
    ) ?? [])
    // Đưa con trỏ vào nội dung (bỏ qua nút đóng) để dùng bàn phím ngay.
    const first = focusable()
    ;(first[1] ?? first[0] ?? dialogRef.current)?.focus()
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') { event.preventDefault(); onCloseRef.current(); return }
      if (event.key !== 'Tab') return
      const items = focusable()
      if (!items.length) return
      const firstItem = items[0]
      const lastItem = items[items.length - 1]
      if (event.shiftKey && document.activeElement === firstItem) { event.preventDefault(); lastItem.focus() }
      else if (!event.shiftKey && document.activeElement === lastItem) { event.preventDefault(); firstItem.focus() }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => {
      window.removeEventListener('keydown', onKeyDown)
      previous?.focus()
    }
  }, [])

  return createPortal(
    <div
      className="fixed inset-0 z-[100] grid place-items-end bg-black/60 p-0 backdrop-blur-md sm:place-items-center sm:p-4"
      role="presentation"
      onMouseDown={(event) => { if (event.target === event.currentTarget) onClose() }}
    >
      <section
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
        className="max-h-[100dvh] w-full max-w-2xl overflow-y-auto rounded-t-[28px] bg-canvas p-4 shadow-2xl outline-none sm:max-h-[92dvh] sm:rounded-[28px] sm:p-5"
      >
        <h2 id={titleId} className="mb-1 font-display text-lg font-bold text-ink">{t('Xin ý kiến bạn bè')}</h2>
        <p className="mb-4 text-xs text-ink/55">{t('Chọn 2–3 bộ đồ để bạn bè bình chọn giúp bạn.')}</p>
        {error && <p className="mb-3 rounded-2xl border border-red-200 bg-red-50 px-4 py-2.5 text-xs font-semibold text-red-700" role="alert">{error}</p>}
        <PollComposer data={data} outfits={outfits} act={act} onDone={onClose} onCreateOutfit={onCreateOutfit} />
      </section>
    </div>,
    document.body,
  )
}
