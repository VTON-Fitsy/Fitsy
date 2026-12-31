/** Chạm và kéo trực tiếp trên người: tìm vùng dưới con trỏ và nắn thử lưới ngay lúc kéo. Đơn vị cm. */
import type { BodyData, MeasureKey } from './body-model'

type Point = [number, number, number]
export type Handle = {
  key: MeasureKey
  /** Số đo hiện tại của mô hình. */
  value: number
  /** Nửa bề dài vùng ảnh hưởng dọc theo thân hoặc xương. */
  reach: number
  /** Tâm, hướng trục và bán kính; tay chân có hai bên. */
  spots: Array<{ center: Point; axis: Point; radius: number }>
}

const GIRTHS = { neck: 5, chest: 11, waist: 10, hips: 11, thigh: 14, calf: 11, upperArm: 10 } as const

export function bodyHandles(body: BodyData, posed: Float32Array, measured: Record<MeasureKey, number>): Handle[] {
  const { joints, measures } = body.header
  const joint = (name: string): Point => { const i = joints[name] * 3; return [posed[i], posed[i + 1], posed[i + 2]] }
  const bone = (a: Point, b: Point): Point => { const d = b.map((value, k) => value - a[k]); const l = Math.hypot(...d); return [d[0] / l, d[1] / l, d[2] / l] }
  const axes: Partial<Record<MeasureKey, Point>> = {
    thigh: bone(joint('upperleg01.L'), joint('lowerleg01.L')),
    calf: bone(joint('lowerleg01.L'), joint('foot.L')),
    upperArm: bone(joint('upperarm01.L'), joint('lowerarm01.L')),
  }
  const girths = (Object.keys(GIRTHS) as Array<keyof typeof GIRTHS>).map((key): Handle => {
    const loop = measures[key]
    const center: Point = [0, 0, 0]
    loop.a.forEach((a, i) => { for (let k = 0; k < 3; k += 1) center[k] += (posed[a * 3 + k] * (1 - loop.t[i]) + posed[loop.b[i] * 3 + k] * loop.t[i]) / loop.a.length })
    const axis = axes[key]
    const radius = measured[key] / 2 / Math.PI
    if (!axis) return { key, value: measured[key], reach: GIRTHS[key], spots: [{ center: [0, center[1], center[2]], axis: [0, 1, 0], radius }] }
    // Số đo lấy ở một bên; bên kia đối xứng.
    return { key, value: measured[key], reach: GIRTHS[key], spots: [1, -1].map(sign => ({ center: [center[0] * sign, center[1], center[2]], axis: [axis[0] * sign, axis[1], axis[2]], radius })) }
  })
  return [...girths, { key: 'height', value: measured.height, reach: 13, spots: [{ center: [0, measured.height - 10, joint('head')[2]], axis: [0, 1, 0], radius: 10 }] }]
}

function locate(spot: Handle['spots'][number], x: number, y: number, z: number) {
  const { center, axis } = spot
  const d = [x - center[0], y - center[1], z - center[2]]
  const along = d[0] * axis[0] + d[1] * axis[1] + d[2] * axis[2]
  const out: Point = [d[0] - axis[0] * along, d[1] - axis[1] * along, d[2] - axis[2] * along]
  return { along, out, away: Math.hypot(...out) }
}

/** Vùng cơ thể dưới con trỏ; bàn tay, cẳng tay, bàn chân không chỉnh được thì trả về null. */
export function handleAt(handles: Handle[], [x, y, z]: Point) {
  let best: { handle: Handle; spot: number } | null = null
  let score = 1.7
  for (const handle of handles) handle.spots.forEach((spot, i) => {
    const { along, away } = locate(spot, x, y, z)
    const s = Math.abs(along) / handle.reach + Math.max(0, away / spot.radius - 1.45) * 3
    if (s < score) { score = s; best = { handle, spot: i } }
  })
  return best as { handle: Handle; spot: number } | null
}

/** Phồng hoặc thu vùng đang kéo theo tỉ lệ số đo mới / cũ, nhạt dần ra xung quanh. Đọc `from`, ghi `to`; `unit` đổi đơn vị lưới sang cm. */
export function pull(from: Float32Array, to: Float32Array, handle: Handle, ratio: number, unit: number) {
  if (handle.key === 'height') {
    for (let i = 0; i < from.length; i += 1) to[i] = from[i] * ratio
    return
  }
  for (let i = 0; i < from.length; i += 3) {
    const [x, y, z] = [from[i] / unit, from[i + 1] / unit, from[i + 2] / unit]
    let move = 0
    let out: Point = [0, 0, 0]
    for (const spot of handle.spots) {
      if (handle.spots.length > 1 && spot.center[0] * x < 0) continue
      const near = locate(spot, x, y, z)
      const edge = Math.max(0, Math.min(1, (near.away / spot.radius - 1.6) / 0.6))
      move = Math.exp(-((near.along / handle.reach) ** 2) * 1.4) * (1 - edge * edge * (3 - 2 * edge)) * (ratio - 1)
      out = near.out
    }
    for (let k = 0; k < 3; k += 1) to[i + k] = from[i + k] + out[k] * move * unit
  }
}
