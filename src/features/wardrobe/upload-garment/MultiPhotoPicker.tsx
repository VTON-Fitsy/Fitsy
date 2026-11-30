import { useId, useRef, useState } from 'react'

export const photoBatchLimit = 5

export function MultiPhotoPicker({ disabled, pending, notice, onFiles, onSkip }: {
  disabled: boolean
  pending: readonly File[]
  notice: string
  onFiles: (files: File[]) => void
  onSkip: () => void
}) {
  const input = useRef<HTMLInputElement>(null)
  const hint = useId()
  const [over, setOver] = useState(false)

  return (
    <section aria-label="Thêm nhiều ảnh"
      onDragOver={event => {
        if (!event.dataTransfer.types.includes('Files')) return
        event.preventDefault()
        event.dataTransfer.dropEffect = disabled ? 'none' : 'copy'
        if (!disabled) setOver(true)
      }}
      onDragLeave={event => {
        if (!(event.relatedTarget instanceof Node) || !event.currentTarget.contains(event.relatedTarget)) setOver(false)
      }}
      onDrop={event => {
        if (!event.dataTransfer.files.length) return
        event.preventDefault()
        setOver(false)
        if (!disabled) onFiles(Array.from(event.dataTransfer.files))
      }}
      onPaste={event => {
        if (!event.clipboardData.files.length || disabled) return
        event.preventDefault()
        onFiles(Array.from(event.clipboardData.files))
      }}
      className={'shrink-0 space-y-2 rounded-2xl border border-dashed px-3 py-2.5 text-xs ' +
        (over && !disabled ? 'border-sage-700 bg-sage-100' : 'border-black/20 bg-[#faf9f6]')}>
      <input type="file" ref={input} aria-label="Tệp ảnh hàng loạt" hidden multiple
        accept="image/jpeg,image/png,image/webp" disabled={disabled}
        onChange={event => {
          const files = Array.from(event.currentTarget.files ?? [])
          event.currentTarget.value = ''
          if (!disabled && files.length) onFiles(files)
        }} />
      <button type="button" disabled={disabled} aria-describedby={hint} onClick={() => input.current?.click()}
        className="min-h-11 rounded-lg border border-black/15 bg-white px-3 font-semibold text-ink focus-visible:ring-2 focus-visible:ring-sage-600 disabled:opacity-50">
        Chọn nhiều ảnh
      </button>
      <p id={hint} className="leading-relaxed text-ink/70">Có thể kéo thả hoặc dán ảnh vào đây. Xem lại từng ảnh trước khi lưu.</p>
      {notice && <p role="status" className="leading-relaxed text-ink">{notice}</p>}
      {pending.length > 0 && <div className="flex flex-wrap items-center justify-between gap-2 border-t border-black/10 pt-2">
        <p className="min-w-0 break-all text-ink/75">{pending.length} ảnh chờ. Tiếp theo là {pending[0].name}.</p>
        <button type="button" disabled={disabled} onClick={onSkip}
          className="min-h-11 rounded-lg px-2 font-semibold text-sage-900 underline focus-visible:ring-2 focus-visible:ring-sage-600 disabled:opacity-50">
          Bỏ qua ảnh hiện tại
        </button>
      </div>}
    </section>
  )
}
