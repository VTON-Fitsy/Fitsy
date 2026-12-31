import type { PixelImage } from './garment-pattern'
import type { ClothMesh } from './dress'

const MAX_SIDE = 1024

export async function readPhoto(url: string): Promise<HTMLCanvasElement> {
  const image = new Image()
  image.crossOrigin = 'anonymous'
  image.src = url
  await image.decode()
  const scale = Math.min(1, MAX_SIDE / Math.max(image.naturalWidth, image.naturalHeight))
  const canvas = document.createElement('canvas')
  canvas.width = Math.round(image.naturalWidth * scale)
  canvas.height = Math.round(image.naturalHeight * scale)
  canvas.getContext('2d', { willReadFrequently: true })!.drawImage(image, 0, 0, canvas.width, canvas.height)
  return canvas
}

export function pixelsOf(canvas: HTMLCanvasElement): PixelImage {
  const { width, height, data } = canvas.getContext('2d', { willReadFrequently: true })!.getImageData(0, 0, canvas.width, canvas.height)
  return { width, height, data }
}

const copyOf = (source: HTMLCanvasElement) => {
  const canvas = document.createElement('canvas')
  canvas.width = source.width
  canvas.height = source.height
  return canvas
}

/** Lan màu vải ra ngoài mép ảnh, để mép áo trên mô hình không lẫn viền nền. */
export function bleed(source: HTMLCanvasElement) {
  const canvas = copyOf(source)
  const pen = canvas.getContext('2d')!
  pen.drawImage(source, 0, 0)
  pen.globalCompositeOperation = 'destination-over'
  for (const r of [2, 4, 8, 16, 32]) {
    const layer = copyOf(source)
    layer.getContext('2d')!.drawImage(canvas, 0, 0)
    for (let k = 0; k < 8; k += 1) pen.drawImage(layer, Math.cos((k * Math.PI) / 4) * r, Math.sin((k * Math.PI) / 4) * r)
  }
  return canvas
}

function opaqueBox({ width, height, data }: PixelImage) {
  const box = { x0: width, y0: height, x1: 0, y1: 0 }
  for (let y = 0; y < height; y += 1) for (let x = 0; x < width; x += 1) if (data[(y * width + x) * 4 + 3] > 110) {
    box.x0 = Math.min(box.x0, x); box.x1 = Math.max(box.x1, x); box.y0 = Math.min(box.y0, y); box.y1 = Math.max(box.y1, y)
  }
  return box
}

/** Ảnh mặt sau thật: lật gương và kéo khớp khung ảnh trước, vì rập dùng chung toạ độ ảnh trước. */
export function alignBack(front: HTMLCanvasElement, back: HTMLCanvasElement) {
  const a = opaqueBox(pixelsOf(front))
  const b = opaqueBox(pixelsOf(back))
  const canvas = copyOf(front)
  const pen = canvas.getContext('2d')!
  pen.translate(a.x0 + a.x1, 0)
  pen.scale(-1, 1)
  pen.drawImage(back, b.x0, b.y0, b.x1 - b.x0, b.y1 - b.y0, a.x0, a.y0, a.x1 - a.x0, a.y1 - a.y0)
  return bleed(canvas)
}

/** Chưa có ảnh mặt sau: lấy vải ở hai bên thân lấp vào giữa, để lưng không mang hàng khuy, hình in của mặt trước. */
export function guessBack(front: HTMLCanvasElement, cloth: ClothMesh) {
  const filled = bleed(front)
  if (cloth.kind !== 'top') return filled
  const { center, half } = cloth.photo
  const canvas = copyOf(front)
  const pen = canvas.getContext('2d')!
  pen.drawImage(filled, 0, 0)
  const [near, far] = [0.5 * half, 0.8 * half]
  const wide = far - near
  // Chọn bên ít chi tiết hơn (không có túi, logo), dùng cho cả hai nửa để giữa lưng liền mạch.
  const { width, height, data } = pixelsOf(filled)
  const busyness = (sign: number) => {
    let sum = 0
    for (let y = Math.floor(height * 0.25); y < height * 0.6; y += 2) for (let x = Math.floor(center + sign * near); Math.abs(x - center) < far; x += sign * 2) {
      const at = (y * width + Math.max(2, Math.min(width - 3, x))) * 4
      sum += Math.abs(data[at] - data[at + 8]) + Math.abs(data[at] - data[at - width * 4])
    }
    return sum
  }
  const sideSign = busyness(-1) < busyness(1) ? -1 : 1
  for (let x = Math.floor(center - near); x <= center + near; x += 1) {
    const d = Math.abs(x - center)
    const phase = ((near - d) / wide) % 2
    const from = near + (phase < 1 ? phase : 2 - phase) * wide
    pen.drawImage(filled, Math.round(center + sideSign * from), 0, 1, front.height, x, 0, 1, front.height)
  }
  return canvas
}

/** Màu trung bình phần thấy được, dùng tô giày mẫu. */
export function averageColor({ data }: PixelImage) {
  const sum = [0, 0, 0]
  let n = 0
  for (let i = 0; i < data.length; i += 16) if (data[i + 3] > 200) { n += 1; for (let k = 0; k < 3; k += 1) sum[k] += data[i + k] }
  return n ? `rgb(${sum.map(value => Math.round(value / n)).join(',')})` : '#ffffff'
}
