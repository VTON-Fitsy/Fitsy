import sharp from 'sharp'

// Khoảng cách màu RGB tới màu nền: dưới HARD là nền hẳn, trên SOFT là món đồ, ở giữa thành mép mờ dần.
const HARD = 20
const SOFT = 48
const MIN_REMOVED = 0.15
const MAX_REMOVED = 0.97
const MIN_UNIFORM_BORDER = 0.85
const MAX_INPUT_PIXELS = 24_000_000

const LIGHT_ITEM = /\b(white|off-white|cream|ivory|beige|ecru|light|pale|pastel|silver|nude|champagne|sand|khaki)\b/i

/** Nền FLUX vẽ phía sau món: món sáng màu đặt trên nền đậm để tách mép không ăn vào vải. */
export function flatlayBackdrop(description: string): { name: string; hex: string } {
  return LIGHT_ITEM.test(description)
    ? { name: 'dark charcoal gray', hex: '#3a3a3a' }
    : { name: 'light gray', hex: '#e4e4e4' }
}

const median = (values: number[]) => {
  const sorted = [...values].sort((a, b) => a - b)
  return sorted[Math.floor(sorted.length / 2)] ?? 0
}

/**
 * Xoá nền một màu của ảnh flat-lay: loang từ viền ảnh qua các điểm gần màu nền rồi làm mờ mép.
 * Trả null (giữ ảnh gốc) khi ảnh đã trong suốt, viền không đồng màu, hoặc phần bị xoá quá ít/quá nhiều
 * (món cùng màu nền thì loang sẽ ăn vào vải).
 */
export async function cutoutUniformBackground(input: Buffer): Promise<Buffer | null> {
  const image = sharp(input, { limitInputPixels: MAX_INPUT_PIXELS })
  const { data, info } = await image.ensureAlpha().raw().toBuffer({ resolveWithObject: true })
  const { width, height } = info
  const total = width * height
  if (width < 8 || height < 8) return null

  const border: number[] = []
  for (let x = 0; x < width; x++) border.push(x, (height - 1) * width + x)
  for (let y = 1; y < height - 1; y++) border.push(y * width, y * width + width - 1)

  let transparentBorder = 0
  for (const index of border) if (data[index * 4 + 3]! < 250) transparentBorder++
  if (transparentBorder > border.length * 0.5) return null

  const bg = [0, 1, 2].map((channel) => median(border.map((index) => data[index * 4 + channel]!)))
  const distance = (index: number) => {
    const offset = index * 4
    return Math.hypot(data[offset]! - bg[0]!, data[offset + 1]! - bg[1]!, data[offset + 2]! - bg[2]!)
  }

  let uniform = 0
  for (const index of border) if (distance(index) < SOFT) uniform++
  if (uniform < border.length * MIN_UNIFORM_BORDER) return null

  const visited = new Uint8Array(total)
  const queue = new Int32Array(total)
  let head = 0
  let tail = 0
  for (const index of border) {
    if (!visited[index] && distance(index) < SOFT) {
      visited[index] = 1
      queue[tail++] = index
    }
  }
  while (head < tail) {
    const index = queue[head++]!
    const x = index % width
    const y = (index - x) / width
    const neighbours = [
      x > 0 ? index - 1 : -1,
      x < width - 1 ? index + 1 : -1,
      y > 0 ? index - width : -1,
      y < height - 1 ? index + width : -1,
    ]
    for (const next of neighbours) {
      if (next < 0 || visited[next] || distance(next) >= SOFT) continue
      visited[next] = 1
      queue[tail++] = next
    }
  }

  let removed = 0
  for (let index = 0; index < total; index++) {
    if (!visited[index]) continue
    const d = distance(index)
    if (d <= HARD) {
      data[index * 4 + 3] = 0
      removed++
      continue
    }
    const alpha = (d - HARD) / (SOFT - HARD)
    const offset = index * 4
    // Gỡ màu nền đã trộn vào điểm mép để không viền xám/đen khi đặt lên nền khác.
    for (let channel = 0; channel < 3; channel++) {
      const value = (data[offset + channel]! - bg[channel]! * (1 - alpha)) / alpha
      data[offset + channel] = Math.max(0, Math.min(255, Math.round(value)))
    }
    data[offset + 3] = Math.round(alpha * data[offset + 3]!)
  }

  const ratio = removed / total
  if (ratio < MIN_REMOVED || ratio > MAX_REMOVED) return null

  return sharp(data, { raw: { width, height, channels: 4 } }).png().toBuffer()
}
