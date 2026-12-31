/** Mô phỏng vải (XPBD): đặt rập quanh người, khâu mép, cho trọng lực kéo xuống và cơ thể đẩy ra. Đơn vị cm, giây. */
import type { Pattern } from './garment-pattern'

/** Bề mặt để vải chạm vào: các điểm kèm hướng ra ngoài. */
export type Surface = { points: Float32Array; normals: Float32Array }
export type ArmLine = { shoulder: number[]; elbow: number[]; wrist: number[] }
export type Placement = { neckY: number; waistY: number; crotchY: number; chestHalf: number; arms: { left: ArmLine; right: ArmLine }; legs: { left: [number, number]; right: [number, number] } }

/** Pháp tuyến đỉnh theo diện tích tam giác. */
export function vertexNormals(positions: Float32Array, index: ArrayLike<number>) {
  const normals = new Float32Array(positions.length)
  for (let i = 0; i < index.length; i += 3) {
    const [a, b, c] = [index[i] * 3, index[i + 1] * 3, index[i + 2] * 3]
    const [ux, uy, uz] = [positions[b] - positions[a], positions[b + 1] - positions[a + 1], positions[b + 2] - positions[a + 2]]
    const [vx, vy, vz] = [positions[c] - positions[a], positions[c + 1] - positions[a + 1], positions[c + 2] - positions[a + 2]]
    const n = [uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx]
    for (const p of [a, b, c]) for (let k = 0; k < 3; k += 1) normals[p + k] += n[k]
  }
  for (let i = 0; i < normals.length; i += 3) {
    const l = Math.hypot(normals[i], normals[i + 1], normals[i + 2]) || 1
    normals[i] /= l; normals[i + 1] /= l; normals[i + 2] /= l
  }
  return normals
}

/** Lưới da thành bề mặt va chạm: đỉnh cộng tâm tam giác, đủ dày để vải không lọt. */
export function surfaceOf(positions: Float32Array, index: ArrayLike<number>): Surface {
  const normals = vertexNormals(positions, index)
  const points: number[] = []
  const directions: number[] = []
  const used = new Set<number>()
  for (let i = 0; i < index.length; i += 3) {
    const ids = [index[i], index[i + 1], index[i + 2]]
    const n = [0, 1, 2].map(k => ids.reduce((sum, v) => sum + normals[v * 3 + k], 0))
    const l = Math.hypot(...n) || 1
    points.push(...[0, 1, 2].map(k => ids.reduce((sum, v) => sum + positions[v * 3 + k], 0) / 3))
    directions.push(n[0] / l, n[1] / l, n[2] / l)
    for (const v of ids) if (!used.has(v)) {
      used.add(v)
      points.push(positions[v * 3], positions[v * 3 + 1], positions[v * 3 + 2])
      directions.push(normals[v * 3], normals[v * 3 + 1], normals[v * 3 + 2])
    }
  }
  return { points: Float32Array.from(points), normals: Float32Array.from(directions) }
}

/** Tìm điểm da gần nhất qua lưới ô vuông 4 cm (chỉ xét ô chứa điểm và các ô kề). */
export class NearestPoint {
  private static readonly size = 4
  private static readonly dims = [48, 56, 32] as const
  private static readonly origin = [-96, -8, -64] as const
  private readonly start: Uint32Array
  private readonly order: Uint32Array
  constructor(private readonly points: Float32Array) {
    const [nx, ny, nz] = NearestPoint.dims
    const count = points.length / 3
    const cell = new Uint32Array(count)
    this.start = new Uint32Array(nx * ny * nz + 1)
    for (let i = 0; i < count; i += 1) {
      const [x, y, z] = [0, 1, 2].map(k => this.slot(points[i * 3 + k], k))
      cell[i] = (x * ny + y) * nz + z
      this.start[cell[i] + 1] += 1
    }
    for (let c = 0; c < nx * ny * nz; c += 1) this.start[c + 1] += this.start[c]
    const next = this.start.slice()
    this.order = new Uint32Array(count)
    for (let i = 0; i < count; i += 1) { this.order[next[cell[i]]] = i; next[cell[i]] += 1 }
  }

  private slot(value: number, axis: number) {
    return Math.max(0, Math.min(NearestPoint.dims[axis] - 1, Math.floor((value - NearestPoint.origin[axis]) / NearestPoint.size)))
  }

  find(x: number, y: number, z: number) {
    const [nx, ny, nz] = NearestPoint.dims
    const cx = this.slot(x, 0)
    const cy = this.slot(y, 1)
    const cz = this.slot(z, 2)
    const { points, start, order } = this
    let best = -1
    let bestD = 36
    for (let ix = Math.max(0, cx - 1); ix <= Math.min(nx - 1, cx + 1); ix += 1) for (let iy = Math.max(0, cy - 1); iy <= Math.min(ny - 1, cy + 1); iy += 1) {
      const row = (ix * ny + iy) * nz
      for (let k = start[row + Math.max(0, cz - 1)]; k < start[row + Math.min(nz - 1, cz + 1) + 1]; k += 1) {
        const p = order[k] * 3
        const dx = points[p] - x
        const dy = points[p + 1] - y
        const dz = points[p + 2] - z
        const d = dx * dx + dy * dy + dz * dz
        if (d < bestD) { bestD = d; best = order[k] }
      }
    }
    return best
  }
}

/** Bề mặt trước/sau của người nhìn thẳng, ô 1 cm; chỗ ngoài người lấy giá trị lan dần từ mép. */
function depthMap(surface: Surface) {
  const { points } = surface
  const [x0, w, h] = [-80, 160, 210]
  const front = new Float32Array(w * h).fill(NaN)
  const back = new Float32Array(w * h).fill(NaN)
  for (let i = 0; i < points.length; i += 3) {
    const cx = Math.floor(points[i] - x0)
    const cy = Math.floor(points[i + 1])
    for (let dy = -1; dy <= 1; dy += 1) for (let dx = -1; dx <= 1; dx += 1) {
      const [x, y] = [cx + dx, cy + dy]
      if (x < 0 || y < 0 || x >= w || y >= h) continue
      const k = y * w + x
      const z = points[i + 2]
      if (!(front[k] > z)) front[k] = z
      if (!(back[k] < z)) back[k] = z
    }
  }
  for (let y = 0; y < h; y += 1) {
    const row = y * w
    let first = -1
    let last = -1
    for (let x = 0; x < w; x += 1) if (!Number.isNaN(front[row + x])) { if (first < 0) first = x; last = x }
    if (first < 0) continue
    const fill = (x: number, from: number) => { const mid = (front[row + from] + back[row + from]) / 2; front[row + x] = mid; back[row + x] = mid }
    for (let x = 0; x < first; x += 1) fill(x, first)
    for (let x = last + 1; x < w; x += 1) fill(x, last)
    for (let x = first + 1; x < last; x += 1) if (Number.isNaN(front[row + x])) {
      let b = x
      while (Number.isNaN(front[row + b])) b += 1
      const mid = (front[row + x - 1] + back[row + x - 1] + front[row + b] + back[row + b]) / 4
      for (let k = x; k < b; k += 1) { front[row + k] = mid; back[row + k] = mid }
      x = b
    }
  }
  return (map: 'front' | 'back', x: number, y: number) => {
    const k = Math.max(0, Math.min(h - 1, Math.floor(y))) * w + Math.max(0, Math.min(w - 1, Math.floor(x - x0)))
    const z = (map === 'front' ? front : back)[k]
    return Number.isNaN(z) ? 0 : z
  }
}

const smooth = (value: number) => { const t = Math.max(0, Math.min(1, value)); return t * t * (3 - 2 * t) }

/** Vị trí ban đầu: thân áp trước/sau người, tay áo xếp dọc cánh tay, ống quần xếp dọc chân. */
function arrange(pattern: Pattern, surface: Surface, place: Placement) {
  const { rest, side, sleeves, legs, kind } = pattern
  const depth = depthMap(surface)
  const out = new Float32Array((rest.length / 2) * 3)
  const originY = kind === 'top' ? place.neckY : place.waistY
  const along = (line: ArmLine, s: number) => {
    const upper = Math.hypot(...line.elbow.map((v, k) => v - line.shoulder[k]))
    const lower = Math.hypot(...line.wrist.map((v, k) => v - line.elbow[k]))
    const [a, b, t] = s < upper ? [line.shoulder, line.elbow, s / upper] : [line.elbow, line.wrist, (s - upper) / lower]
    return a.map((v, k) => v + (b[k] - v) * t)
  }
  // Hạt nào thuộc tay áo, nằm đâu dọc ống tay (s) và lệch bao nhiêu khỏi trục (off).
  const onSleeve = (i: number) => {
    const [u, v] = [rest[i * 2], rest[i * 2 + 1]]
    if (!sleeves || !(pattern.loose[i] || (Math.abs(u) > sleeves.trunkHalf * 0.72 && v > sleeves.armpitY))) return null
    const [px, py] = [Math.abs(u) - sleeves.root[0], v - sleeves.root[1]]
    return { s: px * sleeves.axis[0] + py * sleeves.axis[1], off: px * -sleeves.axis[1] + py * sleeves.axis[0] }
  }
  // Mép trên và mép dưới ống tay theo từng khúc 2 cm, để cuộn ống tay ôm đúng tâm cánh tay.
  const cuffs = [-1, 1].map((sign) => {
    const bands: Array<[number, number]> = []
    for (let i = 0; i < side.length; i += 1) {
      const at = (Math.sign(rest[i * 2]) || 1) === sign ? onSleeve(i) : null
      if (!at || at.s < 0) continue
      const k = Math.floor(at.s / 2)
      const band = bands[k] ?? [Infinity, -Infinity]
      bands[k] = [Math.min(band[0], at.off), Math.max(band[1], at.off)]
    }
    return bands
  })
  for (let i = 0; i < side.length; i += 1) {
    const [u, v] = [rest[i * 2], rest[i * 2 + 1]]
    let x = u
    const y = originY + v
    if (legs && v < legs.crotchY + 14) {
      // Tâm ống quần đi theo tâm chân, xa dần từ đũng xuống mắt cá.
      const own = pattern.loose[i] || Math.sign(u - legs.splitX) || 1
      const leg = own > 0 ? place.legs.left : place.legs.right
      const t = Math.max(0, Math.min(1, (place.crotchY - y) / place.crotchY))
      const center = leg[0] + (leg[1] - leg[0]) * t
      x = u + (center - own * Math.abs(leg[0])) * smooth((legs.crotchY + 14 - v) / 14)
    }
    // Thân áo rộng hơn lồng ngực: dồn vào giữa lúc bắt đầu, để sườn áo không nằm chồng lên cánh tay.
    if (sleeves) x = u * Math.min(1, (place.chestHalf + 3) / sleeves.trunkHalf)
    const gap = side[i] === 0 ? 0 : 1.4
    const mid = (depth('front', x, y) + depth('back', x, y)) / 2
    let point = [x, y, side[i] === 0 ? mid : side[i] > 0 ? depth('front', x, y) + gap : depth('back', x, y) - gap]
    if (sleeves) {
      const sign = Math.sign(u) || 1
      const at = onSleeve(i)
      // Chỉ phần nằm ngoài đường nối vai – nách mới thuộc tay áo.
      const share = at ? smooth((at.s + 3) / 7) : 0
      if (at && share > 0) {
        const { s } = at
        const bands = cuffs[sign > 0 ? 1 : 0]
        const band = bands[Math.max(1, Math.floor(s / 2))] ?? bands[bands.length - 1]
        const width = Math.max(2, (band[1] - band[0]) / 2)
        const bend = (Math.max(-1, Math.min(1, (at.off - (band[0] + band[1]) / 2) / width)) * Math.PI) / 2
        const line = sign > 0 ? place.arms.left : place.arms.right
        const c = along(line, Math.max(0, s))
        const next = along(line, Math.max(0, s) + 1)
        const [dx, dy] = [next[0] - c[0], next[1] - c[1]]
        const l = Math.hypot(dx, dy) || 1
        // Bẹt theo chiều trước sau một chút như cánh tay thật, mép may nằm đúng hai bên.
        const radius = Math.max(6.5, (width * 2) / Math.PI)
        const across = radius * Math.sin(bend)
        const lift = side[i] * radius * Math.cos(bend)
        const arm = [c[0] - sign * (dy / l) * across, c[1] + sign * (dx / l) * across, c[2] + lift]
        point = point.map((value, k) => value + (arm[k] - value) * share)
      }
    }
    out.set(point, i * 3)
  }
  return out
}

/** Nhẹ hơn trọng lực thật: mỗi bước chỉ giải liên kết một lượt, kéo đủ 981 cm/s² thì vải giãn như cao su. */
const GRAVITY = 280

export type DrapeOptions = { thickness: number; stiffness?: number; steps?: number }

export function drape(pattern: Pattern, surface: Surface, place: Placement, { thickness, stiffness = 0.5, steps = 600 }: DrapeOptions) {
  const { rest, triangles, waistband } = pattern
  const n = pattern.side.length
  const x = arrange(pattern, surface, place)
  const previous = x.slice()
  const velocity = new Float32Array(n * 3)
  const near = new NearestPoint(surface.points)

  // Liên kết: mọi cạnh giữ độ dài trên rập; hai đỉnh đối nhau qua một cạnh giữ độ cứng khi gập.
  const edges = new Map<number, { a: number; b: number; opposite: number[] }>()
  for (let i = 0; i < triangles.length; i += 3) for (let k = 0; k < 3; k += 1) {
    const [a, b, c] = [triangles[i + k], triangles[i + ((k + 1) % 3)], triangles[i + ((k + 2) % 3)]]
    const key = Math.min(a, b) * n + Math.max(a, b)
    const edge = edges.get(key)
    if (edge) edge.opposite.push(c)
    else edges.set(key, { a, b, opposite: [c] })
  }
  const flat = (a: number, b: number) => Math.hypot(rest[a * 2] - rest[b * 2], rest[a * 2 + 1] - rest[b * 2 + 1])
  const links: Array<[number, number, number, number]> = []
  for (const { a, b } of edges.values()) links.push([a, b, flat(a, b), 0])
  const stretchCount = links.length
  for (const { opposite } of edges.values()) if (opposite.length === 2) {
    const [a, b] = opposite
    if (pattern.side[a] * pattern.side[b] >= 0) links.push([a, b, flat(a, b), 1])
  }
  // Trộn thứ tự để sai số không dồn về một phía.
  for (const [from, to] of [[0, stretchCount], [stretchCount, links.length]]) for (let i = to - 1; i > from; i -= 1) {
    const j = from + ((i * 7919) % (i - from + 1))
    ;[links[i], links[j]] = [links[j], links[i]]
  }
  const pairs = new Uint32Array(links.length * 2)
  const lengths = new Float32Array(links.length)
  links.forEach(([a, b, l], i) => { pairs[i * 2] = a; pairs[i * 2 + 1] = b; lengths[i] = l })
  const bandY = Float32Array.from({ length: n }, (_, i) => place.waistY + rest[i * 2 + 1])

  const collar = pattern.kind === 'top' ? Array.from({ length: n }, (_, i) => i).filter(i => pattern.collar[i]) : []
  const dt = 1 / 300
  const contact = new Int32Array(n).fill(-1)
  for (let step = 0; step < steps; step += 1) {
    const settle = Math.min(1, step / (steps * 0.35))
    const damping = step < steps * 0.35 ? 0.94 : 0.985
    for (let i = 0; i < n * 3; i += 3) {
      velocity[i + 1] -= GRAVITY * dt * settle
      for (let k = 0; k < 3; k += 1) {
        previous[i + k] = x[i + k]
        velocity[i + k] = Math.max(-150, Math.min(150, velocity[i + k] * damping))
        x[i + k] += velocity[i + k] * dt
      }
    }
    for (let i = 0; i < lengths.length; i += 1) {
      const a = pairs[i * 2] * 3
      const b = pairs[i * 2 + 1] * 3
      const dx = x[a] - x[b]
      const dy = x[a + 1] - x[b + 1]
      const dz = x[a + 2] - x[b + 2]
      const l = Math.sqrt(dx * dx + dy * dy + dz * dz)
      if (l < 1e-6) continue
      const bend = i >= stretchCount
      // Vải chống gập yếu, chống kéo mạnh; bị dồn lại thì nhăn chứ không cứng như giấy.
      const strength = bend ? (l < lengths[i] ? 0.09 * stiffness : 0) : l > lengths[i] ? 0.5 : 0.35
      const f = ((l - lengths[i]) / l) * strength
      x[a] -= dx * f; x[a + 1] -= dy * f; x[a + 2] -= dz * f
      x[b] += dx * f; x[b + 1] += dy * f; x[b + 2] += dz * f
    }
    // Cổ áo giữ ngang như có đường viền cứng, để áo không tuột lệch sang một vai.
    for (const i of collar) {
      x[i * 3] += (rest[i * 2] - x[i * 3]) * 0.12
    }
    if (step % 10 === 0) for (let i = 0; i < n; i += 1) contact[i] = near.find(x[i * 3], x[i * 3 + 1], x[i * 3 + 2])
    for (let i = 0; i < n; i += 1) {
      const p = i * 3
      if (waistband[i]) x[p + 1] += (bandY[i] - x[p + 1]) * 0.3
      if (x[p + 1] < 1) x[p + 1] = 1 // gấu chạm sàn thì dồn lại
      const leg = pattern.legs ? pattern.loose[i] : 0
      if (leg && x[p] * leg < 0.15) x[p] = 0.15 * leg // mỗi ống quần ở yên nửa bên mình
      const c = contact[i] * 3
      if (c < 0) continue
      const [nx, ny, nz] = [surface.normals[c], surface.normals[c + 1], surface.normals[c + 2]]
      // Hai đùi chạm nhau: mặt trong của đùi bên kia không được đẩy vải ra xa, nếu không đũng quần bị hở.
      if (leg && nx * leg > 0.2 && surface.points[c] * leg < 3) continue
      const d = (x[p] - surface.points[c]) * nx + (x[p + 1] - surface.points[c + 1]) * ny + (x[p + 2] - surface.points[c + 2]) * nz - thickness
      if (d >= 0) continue
      x[p] -= nx * d; x[p + 1] -= ny * d; x[p + 2] -= nz * d
      // Ma sát: vải nằm trên vai, ngực gần như không trượt.
      const move = [x[p] - previous[p], x[p + 1] - previous[p + 1], x[p + 2] - previous[p + 2]]
      const along = move[0] * nx + move[1] * ny + move[2] * nz
      for (let k = 0; k < 3; k += 1) x[p + k] -= (move[k] - along * [nx, ny, nz][k]) * 0.35
    }
    for (let i = 0; i < n * 3; i += 1) velocity[i] = (x[i] - previous[i]) / dt
  }
  return x
}

/** Chia mỗi tam giác làm bốn rồi làm mịn nhẹ, để nếp vải cong chứ không gãy khúc. */
export function refine(positions: Float32Array, uvs: Float32Array, triangles: Uint32Array, frontTriangles: number, side: Int8Array) {
  let index = Array.from(triangles)
  let points = Array.from(positions)
  const coords = Array.from(uvs)
  // Đường may (side = 0) là nếp gập giữa hai mảnh: làm mịn dọc theo chính nó, cùng với mép hở, để viền áo không gợn sóng.
  const seam = Array.from(side, value => value === 0)
  const relax = (weight: number, lines = false) => {
    // Mép hở (gấu, cổ) chỉ làm mịn dọc theo mép, không bị kéo co vào trong.
    const uses = new Map<string, number>()
    const name = (a: number, b: number) => (a < b ? `${a}-${b}` : `${b}-${a}`)
    for (let i = 0; i < index.length; i += 3) for (let k = 0; k < 3; k += 1) { const key = name(index[i + k], index[i + ((k + 1) % 3)]); uses.set(key, (uses.get(key) ?? 0) + 1) }
    const rim = new Set<number>()
    for (const [key, times] of uses) if (times === 1) for (const id of key.split('-')) rim.add(Number(id))
    const sum = new Float32Array(points.length)
    const count = new Uint16Array(points.length / 3)
    for (let i = 0; i < index.length; i += 3) for (let k = 0; k < 3; k += 1) {
      const [a, b] = [index[i + k], index[i + ((k + 1) % 3)]]
      const open = uses.get(name(a, b)) === 1
      for (const [to, from] of [[a, b], [b, a]]) if (open || (!rim.has(to) && (!lines || (seam[a] && seam[b])))) {
        for (let c = 0; c < 3; c += 1) sum[to * 3 + c] += points[from * 3 + c]
        count[to] += 1
      }
    }
    points = points.map((value, i) => { const near = count[Math.floor(i / 3)]; return near ? value + (sum[i] / near - value) * weight : value })
  }
  for (let round = 0; round < 6; round += 1) relax(0.6, true)
  relax(0.45)
  const middles = new Map<string, number>()
  const middle = (a: number, b: number) => {
    const key = a < b ? `${a}-${b}` : `${b}-${a}`
    const known = middles.get(key)
    if (known !== undefined) return known
    for (let k = 0; k < 3; k += 1) points.push((points[a * 3 + k] + points[b * 3 + k]) / 2)
    for (let k = 0; k < 2; k += 1) coords.push((coords[a * 2 + k] + coords[b * 2 + k]) / 2)
    middles.set(key, points.length / 3 - 1)
    seam.push(seam[a] && seam[b])
    return points.length / 3 - 1
  }
  const next: number[] = []
  for (let i = 0; i < index.length; i += 3) {
    const [a, b, c] = [index[i], index[i + 1], index[i + 2]]
    const [ab, bc, ca] = [middle(a, b), middle(b, c), middle(c, a)]
    next.push(a, ab, ca, ab, b, bc, ca, bc, c, ab, bc, ca)
  }
  index = next
  for (let round = 0; round < 6; round += 1) relax(0.6, true)
  relax(0.4)
  return { positions: Float32Array.from(points), uvs: Float32Array.from(coords), index: Uint32Array.from(index), frontCount: frontTriangles * 12 }
}
