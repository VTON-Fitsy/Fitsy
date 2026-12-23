/** Máy chủ lưu ảnh cạnh dài tối đa 2048 px, gửi to hơn chỉ tốn mạng. */
const MAX_EDGE = 2048
const SMALL_ENOUGH_BYTES = 1_500_000

/** Thu nhỏ ảnh chụp trước khi tải lên. Ảnh đã nhỏ, hoặc trình duyệt không đọc được, thì giữ nguyên ảnh gốc. */
export async function shrinkPhoto(file: File): Promise<File> {
  if (file.size <= SMALL_ENOUGH_BYTES || typeof createImageBitmap !== 'function') return file
  try {
    const bitmap = await createImageBitmap(file)
    try {
      const scale = Math.min(1, MAX_EDGE / Math.max(bitmap.width, bitmap.height))
      const canvas = document.createElement('canvas')
      canvas.width = Math.round(bitmap.width * scale)
      canvas.height = Math.round(bitmap.height * scale)
      const context = canvas.getContext('2d')
      if (!context) return file
      context.drawImage(bitmap, 0, 0, canvas.width, canvas.height)
      const encode = (type: string) => new Promise<Blob | null>(resolve => canvas.toBlob(resolve, type, 0.9))
      let blob = await encode('image/webp')
      // Safari không ghi được WebP. PNG và WebP có thể trong suốt nên không đổi sang JPEG.
      if (blob?.type !== 'image/webp') blob = file.type === 'image/jpeg' ? await encode('image/jpeg') : null
      if (!blob || blob.size >= file.size) return file
      const extension = blob.type === 'image/webp' ? '.webp' : '.jpg'
      return new File([blob], file.name.replace(/\.[^.]*$/, '') + extension, { type: blob.type })
    } finally {
      bitmap.close()
    }
  } catch {
    return file
  }
}
