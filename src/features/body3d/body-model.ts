/** Mô hình cơ thể: một lưới người gốc cộng các "độ lệch" (to eo, dài chân…), giải ngược để khớp số đo người dùng nhập. */

export type Gender = 'female' | 'male'
export type MeasureKey = 'height' | 'weight' | 'chest' | 'waist' | 'hips' | 'shoulder' | 'neck' | 'upperArm' | 'armLength' | 'thigh' | 'calf' | 'inseam'
/** cm, riêng cân nặng tính bằng kg. */
export type Measurements = { gender: Gender } & Partial<Record<MeasureKey, number>>

type Loop = { a: number[]; b: number[]; t: number[]; u: number[]; v: number[] }
type Header = {
  joints: Record<string, number>
  shapes: string[]
  measures: Record<'chest' | 'waist' | 'hips' | 'thigh' | 'calf' | 'neck' | 'upperArm', Loop>
  crotch: number
  shoulders: [number, number]
  vertexCount: number
  parts: string[]
  arrays: Array<{ name: string; type: 'i2' | 'u2' | 'u1' | 'i1'; offset: number; length: number }>
}

export type BodyPart = { name: string; verts: Uint16Array; uvs: Uint16Array; index: Uint16Array }
export type BodyData = { header: Header; base: Int16Array; shapes: Map<string, Int16Array>; skin: Uint8Array; parts: BodyPart[] }

/** Tệp lưu theo 0,1 mm. */
const UNIT = 0.01 // → cm

async function inflate(url: string) {
  const response = await fetch(url)
  if (!response.ok || !response.body) throw new Error(`Không tải được mô hình (${response.status}).`)
  return new Response(response.body.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer()
}

export const loadBody = async (url: string) => parseBody(await inflate(url))
export const loadHead = async (url: string) => parseHead(await inflate(url))

type ArrayInfo = Header['arrays'][number]
const TYPES = { i2: Int16Array, u2: Uint16Array, u1: Uint8Array, i1: Int8Array }

/** Tệp gồm 4 byte tên, độ dài đầu đề, đầu đề JSON rồi tới các mảng số. */
function unpack<H extends { arrays: ArrayInfo[] }>(buffer: ArrayBuffer) {
  const size = new DataView(buffer).getUint32(4, true)
  const header = JSON.parse(new TextDecoder().decode(new Uint8Array(buffer, 8, size))) as H
  const arrays = new Map(header.arrays.map(({ name, type, offset, length }) => [name, new TYPES[type](buffer, 8 + size + offset, length)]))
  return { header, arrays }
}

export function parseBody(buffer: ArrayBuffer): BodyData {
  const { header, arrays } = unpack<Header>(buffer)
  const body: BodyData = {
    header,
    base: arrays.get('positions') as Int16Array,
    shapes: new Map(header.shapes.map(name => [name, arrays.get('d:' + name) as Int16Array])),
    skin: arrays.get('skin') as Uint8Array,
    parts: header.parts.map(name => ({
      name,
      verts: arrays.get(name + ':v') as Uint16Array,
      uvs: arrays.get(name + ':uv') as Uint16Array,
      index: arrays.get(name + ':i') as Uint16Array,
    })),
  }
  for (const [name, shape] of limbShapes(body)) body.shapes.set(name, shape)
  return body
}

/** Đầu, mắt, tóc: lưới riêng, mịn hơn thân, bám theo các đỉnh của thân nên đổi số đo vẫn khớp. Không tham gia đo hay mặc đồ. */
export type HeadPart = { name: string; rest: Float32Array; normals: Float32Array; uvs: Uint16Array; index: Uint16Array; bind: Uint16Array; weights: Uint8Array; join?: Uint8Array }
export type HeadData = { parts: HeadPart[]; hidden: Set<number> }
type HeadHeader = { parts: string[]; center: number[]; unit: number; arrays: ArrayInfo[] }

export function parseHead(buffer: ArrayBuffer): HeadData {
  const { header: { parts, center, unit }, arrays } = unpack<HeadHeader>(buffer)
  return {
    // Các tam giác của thân nằm dưới đầu mới: vẫn giữ để đo, chỉ không vẽ.
    hidden: new Set(arrays.get('hidden')),
    parts: parts.map(name => ({
      name,
      rest: Float32Array.from(arrays.get(name + ':p')!, (value, i) => value * unit + center[i % 3]),
      normals: Float32Array.from(arrays.get(name + ':n')!, value => value / 127),
      uvs: arrays.get(name + ':uv') as Uint16Array,
      index: arrays.get(name + ':i') as Uint16Array,
      bind: arrays.get(name + ':b') as Uint16Array,
      weights: arrays.get(name + ':w') as Uint8Array,
      join: arrays.get(name + ':s') as Uint8Array | undefined,
    })),
  }
}

/** Chuyển mượt từ 0 sang 1. */
const ease = (value: number) => { const t = Math.max(0, Math.min(1, value)); return t * t * (3 - 2 * t) }

/**
 * Đùi, bắp chân, bắp tay to nhỏ: phồng đều quanh trục xương và thuôn dần về hai đầu.
 * Độ lệch có sẵn của MakeHuman chỉ đẩy một khúc ngắn, kéo mạnh là phình thành cục.
 * Mỗi đơn vị là 20% bán kính.
 */
function limbShapes(body: BodyData) {
  const { base, skin, header: { joints } } = body
  const names = ['thigh', 'calf', 'upperarm'] as const
  const shapes = names.map(() => new Float32Array(base.length))
  const point = (name: string) => { const i = joints[name] * 3; return [base[i], base[i + 1], base[i + 2]] }
  const mirror = ([x, y, z]: number[]) => [-x, y, z]
  for (const sign of [1, -1]) {
    const side = sign > 0 ? 'L' : 'R'
    const [hip, knee, ankle] = [point('upperleg01.L'), point('lowerleg01.L'), point('foot.L')].map(p => (sign > 0 ? p : mirror(p)))
    const [shoulder, elbow, wrist] = [point(`upperarm01.${side}`), point(`lowerarm01.${side}`), point(`wrist.${side}`)]
    const swell = (shape: Float32Array, bones: Array<[number[], number[], number]>, group: number[], profile: (s: number) => number) => {
      for (let v = 0; v < base.length / 3; v += 1) {
        const all = skin.subarray(v * 7, v * 7 + 7).reduce((a, b) => a + b, 0)
        const share = group.reduce((sum, g) => sum + skin[v * 7 + g], 0) / (all || 1)
        if (share <= 0) continue
        const p = [base[v * 3], base[v * 3 + 1], base[v * 3 + 2]]
        // Chiếu lên đoạn xương gần nhất; s = 0..1 là đoạn trên, 1..2 là đoạn dưới.
        let best = Infinity
        let radial = [0, 0, 0]
        let s = 0
        for (const [a, b, from] of bones) {
          const d = b.map((value, k) => value - a[k])
          const t = Math.max(from === 0 ? -0.4 : 0, Math.min(1, p.reduce((sum, value, k) => sum + (value - a[k]) * d[k], 0) / d.reduce((sum, value) => sum + value * value, 0)))
          const off = p.map((value, k) => value - a[k] - d[k] * t)
          const length = Math.hypot(...off)
          if (length < best) { best = length; radial = off; s = from + t }
        }
        const amount = 0.2 * share * profile(s)
        for (let k = 0; k < 3; k += 1) shape[v * 3 + k] += radial[k] * amount
      }
    }
    const leg: Array<[number[], number[], number]> = [[hip, knee, 0], [knee, ankle, 1]]
    const arm: Array<[number[], number[], number]> = [[shoulder, elbow, 0], [elbow, wrist, 1]]
    const legGroup = [sign > 0 ? 5 : 6]
    swell(shapes[0], leg, legGroup, s => ease((s + 0.1) / 0.35) * (1 - 0.8 * ease((s - 0.35) / 0.75)) * (1 - ease((s - 1) / 0.6)))
    swell(shapes[1], leg, legGroup, s => ease((s - 0.65) / 0.6) * (1 - 0.75 * ease((s - 1.35) / 0.55)))
    swell(shapes[2], arm, sign > 0 ? [1, 2] : [3, 4], s => (0.35 + 0.65 * ease(s / 0.4)) * (1 - 0.5 * ease((s - 0.5) / 0.6)) * (1 - 0.8 * ease((s - 1.1) / 0.8)))
  }
  return names.flatMap((name, i) => [
    [`${name}-girth-incr`, Int16Array.from(shapes[i], Math.round)],
    [`${name}-girth-decr`, Int16Array.from(shapes[i], value => Math.round(-value))],
  ] as Array<[string, Int16Array]>)
}

/**
 * Mỗi tham số chạy hai chiều: dương dùng "-incr", âm dùng "-decr". `spread` là mức đổi thường gặp, tham số càng nhỏ càng khó bị kéo đi xa.
 * `limit` giữ dáng còn là người. `mass`: chỉ các tham số này được đổi để khớp cân nặng, nếu không máy sẽ dồn kí thừa vào chiều dài tay chân.
 */
const PARAMS: Array<{ shapes: string[]; spread: number; limit: number; mass?: boolean }> = [
  { shapes: ['weight'], spread: 0.9, limit: 3, mass: true },
  { shapes: ['muscle'], spread: 0.15, limit: 0.6, mass: true },
  { shapes: ['bust-circ'], spread: 1, limit: 2.2 },
  { shapes: ['underbust-circ'], spread: 0.4, limit: 1.2 },
  { shapes: ['waist-circ'], spread: 1, limit: 2.2 },
  { shapes: ['hips-circ'], spread: 1, limit: 2.2 },
  { shapes: ['shoulder-dist'], spread: 0.4, limit: 1.5 },
  { shapes: ['upperleg-height', 'lowerleg-height'], spread: 0.2, limit: 1.2 },
  { shapes: ['upperarm-length', 'lowerarm-length'], spread: 0.2, limit: 1.2 },
  { shapes: ['thigh-girth'], spread: 0.6, limit: 1.5, mass: true },
  { shapes: ['calf-girth'], spread: 0.6, limit: 1.5, mass: true },
  { shapes: ['upperarm-girth'], spread: 0.6, limit: 1.8, mass: true },
  { shapes: ['neck-circ'], spread: 0.6, limit: 1.5 },
]

function shapeWeights(params: number[]) {
  const weights: Array<[string, number]> = []
  params.forEach((value, i) => {
    if (Math.abs(value) < 1e-4) return
    for (const shape of PARAMS[i].shapes) weights.push([shape + (value > 0 ? '-incr' : '-decr'), Math.abs(value)])
  })
  return weights
}

function blend(body: BodyData, params: number[]) {
  const out = Float32Array.from(body.base)
  for (const [name, weight] of shapeWeights(params)) {
    const delta = body.shapes.get(name)!
    for (let i = 0; i < out.length; i += 1) out[i] += delta[i] * weight
  }
  for (let i = 0; i < out.length; i += 1) out[i] *= UNIT
  return out
}

/** Vòng đo bằng thước dây: chu vi bao lồi của lát cắt, vì thước không lõm theo da. */
function tape(p: Float32Array, loop: Loop) {
  const points = loop.a.map((a, i) => {
    const b = loop.b[i]
    const t = loop.t[i]
    const at = (k: number) => p[a * 3 + k] * (1 - t) + p[b * 3 + k] * t
    const [x, y, z] = [at(0), at(1), at(2)]
    return [x * loop.u[0] + y * loop.u[1] + z * loop.u[2], x * loop.v[0] + y * loop.v[1] + z * loop.v[2]]
  }).sort((m, n) => m[0] - n[0] || m[1] - n[1])
  const half = (list: number[][]) => {
    const hull: number[][] = []
    for (const q of list) {
      while (hull.length > 1) {
        const [o, a] = hull.slice(-2)
        if ((a[0] - o[0]) * (q[1] - o[1]) - (a[1] - o[1]) * (q[0] - o[0]) > 0) break
        hull.pop()
      }
      hull.push(q)
    }
    return hull
  }
  const length = (hull: number[][]) => hull.slice(1).reduce((sum, q, i) => sum + Math.hypot(q[0] - hull[i][0], q[1] - hull[i][1]), 0)
  return length(half(points)) + length(half([...points].reverse()))
}

const distance = (p: Float32Array, a: number, b: number) => Math.hypot(p[a * 3] - p[b * 3], p[a * 3 + 1] - p[b * 3 + 1], p[a * 3 + 2] - p[b * 3 + 2])

function measure(body: BodyData, p: Float32Array): Record<MeasureKey, number> {
  const { joints, measures, crotch, shoulders } = body.header
  const part = body.parts[0]
  let low = Infinity
  let high = -Infinity
  for (const v of part.verts) {
    low = Math.min(low, p[v * 3 + 1])
    high = Math.max(high, p[v * 3 + 1])
  }
  let volume = 0
  for (let i = 0; i < part.index.length; i += 3) {
    const a = part.verts[part.index[i]] * 3
    const b = part.verts[part.index[i + 1]] * 3
    const c = part.verts[part.index[i + 2]] * 3
    volume += p[a] * (p[b + 1] * p[c + 2] - p[b + 2] * p[c + 1]) + p[a + 1] * (p[b + 2] * p[c] - p[b] * p[c + 2]) + p[a + 2] * (p[b] * p[c + 1] - p[b + 1] * p[c])
  }
  return {
    height: high - low,
    weight: Math.abs(volume) / 6 / 1000, // người nặng xấp xỉ nước: 1 lít ≈ 1 kg
    chest: tape(p, measures.chest),
    waist: tape(p, measures.waist),
    hips: tape(p, measures.hips),
    thigh: tape(p, measures.thigh),
    calf: tape(p, measures.calf),
    neck: tape(p, measures.neck),
    upperArm: tape(p, measures.upperArm),
    shoulder: distance(p, shoulders[0], shoulders[1]),
    armLength: distance(p, shoulders[0], joints['lowerarm01.L']) + distance(p, joints['lowerarm01.L'], joints['wrist.L']),
    inseam: p[crotch * 3 + 1] - low,
  }
}

/** Đổi số đo theo chiều cao thật: các chiều dài nhân k, thể tích nhân k³. */
function atHeight(raw: Record<MeasureKey, number>, height: number) {
  const k = height / raw.height
  return Object.fromEntries(Object.entries(raw).map(([key, value]) => [key, value * (key === 'weight' ? k ** 3 : k)])) as Record<MeasureKey, number>
}

function solveLinear(a: number[][], b: number[]) {
  const n = b.length
  for (let i = 0; i < n; i += 1) {
    let pivot = i
    for (let r = i + 1; r < n; r += 1) if (Math.abs(a[r][i]) > Math.abs(a[pivot][i])) pivot = r
    ;[a[i], a[pivot]] = [a[pivot], a[i]]
    ;[b[i], b[pivot]] = [b[pivot], b[i]]
    for (let r = i + 1; r < n; r += 1) {
      const f = a[r][i] / a[i][i]
      for (let c = i; c < n; c += 1) a[r][c] -= f * a[i][c]
      b[r] -= f * b[i]
    }
  }
  for (let i = n - 1; i >= 0; i -= 1) {
    for (let c = i + 1; c < n; c += 1) b[i] -= a[i][c] * b[c]
    b[i] /= a[i][i]
  }
  return b
}

export type FittedBody = {
  /** cm, chân chạm y = 0, tay dang như lưới gốc. */
  positions: Float32Array
  /** Số đo thật của mô hình sau khi khớp. */
  measured: Record<MeasureKey, number>
}

/** Bình phương tối thiểu có phạt (Gauss-Newton): khớp các số đã nhập, phần chưa nhập giữ gần dáng trung bình. */
function solve(body: BodyData, height: number, target: Partial<Record<MeasureKey, number>>) {
  const wanted = Object.keys(target) as MeasureKey[]
  let params = PARAMS.map(() => 0)
  const evaluate = (list: number[]) => atHeight(measure(body, blend(body, list)), height)
  let now = evaluate(params)
  // Cân nặng tính từ thể tích nên kém chắc chắn hơn số đo bằng thước.
  const trust = wanted.map(key => (key === 'weight' ? 0.35 : 1))
  for (let round = 0; round < 6 && wanted.length > 0; round += 1) {
    const step = 0.08
    const slopes = params.map((value, i) => {
      const side = value < 0 ? -step : step
      const next = evaluate(params.map((other, k) => (k === i ? other + side : other)))
      return wanted.map(key => (key === 'weight' && !PARAMS[i].mass ? 0 : (next[key] - now[key]) / side))
    })
    const errors = wanted.map(key => target[key]! - now[key])
    const low = params.map((value, i) => Math.max(-1, -PARAMS[i].limit - value))
    const high = params.map((value, i) => Math.min(1, PARAMS[i].limit - value))
    // Tham số nào chạm giới hạn thì ghim lại rồi giải lại phần còn lại, để số đo khác không bị kéo lệch theo.
    const move = params.map(() => 0)
    const free = new Set(params.keys())
    while (free.size > 0) {
      const ids = [...free]
      const left = errors.map((error, k) => error - params.reduce((sum, _, i) => sum + (free.has(i) ? 0 : slopes[i][k] * move[i]), 0))
      const normal = ids.map(i => ids.map(j => wanted.reduce((sum, _, k) => sum + slopes[i][k] * slopes[j][k] * trust[k], 0) + (i === j ? 0.4 / PARAMS[i].spread ** 2 : 0)))
      const right = ids.map(i => wanted.reduce((sum, _, k) => sum + slopes[i][k] * left[k] * trust[k], 0) - 0.4 * params[i] / PARAMS[i].spread ** 2)
      const found = solveLinear(normal, right)
      const over = ids.filter((i, k) => found[k] < low[i] || found[k] > high[i])
      ids.forEach((i, k) => { move[i] = Math.max(low[i], Math.min(high[i], found[k])) })
      if (over.length === 0) break
      over.forEach(i => free.delete(i))
    }
    params = params.map((value, i) => value + move[i])
    now = evaluate(params)
  }
  return { params, now }
}

export function fitBody(body: BodyData, input: Measurements): FittedBody {
  const { gender, height = gender === 'female' ? 158 : 169, weight, ...girths } = input
  const target: Partial<Record<MeasureKey, number>> = Object.fromEntries(Object.entries(girths).filter(([, value]) => value !== undefined))
  let { params, now } = solve(body, height, target)
  if (weight !== undefined) {
    // Ba vòng đã quyết định gần hết cân nặng. Cân nặng nhập vào lệch xa thì chỉ theo một phần, không bóp méo người để cho đủ kí.
    const known = (['chest', 'waist', 'hips'] as const).filter(key => target[key] !== undefined).length > 1
    target.weight = known ? Math.max(now.weight * 0.9, Math.min(now.weight * 1.1, weight)) : weight
    ;({ params, now } = solve(body, height, target))
  }
  const positions = blend(body, params)
  const raw = measure(body, positions)
  const k = height / raw.height
  let low = Infinity
  for (const v of body.parts[0].verts) low = Math.min(low, positions[v * 3 + 1])
  for (let i = 0; i < positions.length; i += 3) {
    positions[i] *= k
    positions[i + 1] = (positions[i + 1] - low) * k
    positions[i + 2] *= k
  }
  return { positions, measured: now }
}

type Mat = number[]
type Vec = [number, number, number]
const unit = (v: Vec): Vec => { const l = Math.hypot(...v); return [v[0] / l, v[1] / l, v[2] / l] }

/** Phép xoay ngắn nhất đưa hướng `from` về hướng `to`. */
function turn(from: Vec, to: Vec): Mat {
  const [a, b] = [unit(from), unit(to)]
  const c = a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
  const [x, y, z]: Vec = [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]
  const f = 1 / (1 + c)
  return [c + x * x * f, x * y * f - z, x * z * f + y, x * y * f + z, c + y * y * f, y * z * f - x, x * z * f - y, y * z * f + x, c + z * z * f]
}

const LEG_IN = 5

/** Hạ tay và khép chân: `spread` là góc (độ) giữa cánh tay và phương thẳng đứng. */
export function poseBody(body: BodyData, rest: Float32Array, spread: number): Float32Array {
  const { joints } = body.header
  const joint = (name: string): Vec => { const i = joints[name] * 3; return [rest[i], rest[i + 1], rest[i + 2]] }
  const angle = (spread * Math.PI) / 180
  const bones = (['L', 'R'] as const).map((side) => {
    const sign = side === 'L' ? 1 : -1
    const [shoulder, elbow, wrist] = [joint(`upperarm01.${side}`), joint(`lowerarm01.${side}`), joint(`wrist.${side}`)]
    const upper = turn([elbow[0] - shoulder[0], elbow[1] - shoulder[1], elbow[2] - shoulder[2]], [sign * Math.sin(angle), -Math.cos(angle), 0.02])
    const lower = turn([wrist[0] - elbow[0], wrist[1] - elbow[1], wrist[2] - elbow[2]], [sign * Math.sin(angle * 0.85), -Math.cos(angle * 0.85), 0.16])
    const rotate = (m: Mat, v: Vec): Vec => [m[0] * v[0] + m[1] * v[1] + m[2] * v[2], m[3] * v[0] + m[4] * v[1] + m[5] * v[2], m[6] * v[0] + m[7] * v[1] + m[8] * v[2]]
    const moved = rotate(upper, [elbow[0] - shoulder[0], elbow[1] - shoulder[1], elbow[2] - shoulder[2]])
    return { shoulder, elbow, upper, lower, newElbow: [shoulder[0] + moved[0], shoulder[1] + moved[1], shoulder[2] + moved[2]] as Vec, rotate }
  })
  // Khép chân lại cho dáng đứng tự nhiên (lưới gốc đứng dang chân).
  const legs = ([1, -1] as const).map((sign) => {
    const turnIn = (-sign * LEG_IN * Math.PI) / 180
    return { hip: joint(sign > 0 ? 'upperleg01.L' : 'upperleg01.R'), sin: Math.sin(turnIn), cos: Math.cos(turnIn) }
  })
  const out = new Float32Array(rest.length)
  for (let i = 0; i < rest.length / 3; i += 1) {
    const w = body.skin.subarray(i * 7, i * 7 + 7)
    const p: Vec = [rest[i * 3], rest[i * 3 + 1], rest[i * 3 + 2]]
    const total = w.reduce((a, b) => a + b, 0)
    const sum: Vec = [p[0] * w[0], p[1] * w[0], p[2] * w[0]]
    bones.forEach((bone, k) => {
      const [wu, wl] = [w[1 + k * 2], w[2 + k * 2]]
      if (wu) {
        const q = bone.rotate(bone.upper, [p[0] - bone.shoulder[0], p[1] - bone.shoulder[1], p[2] - bone.shoulder[2]])
        for (let a = 0; a < 3; a += 1) sum[a] += (q[a] + bone.shoulder[a]) * wu
      }
      if (wl) {
        const q = bone.rotate(bone.lower, [p[0] - bone.elbow[0], p[1] - bone.elbow[1], p[2] - bone.elbow[2]])
        for (let a = 0; a < 3; a += 1) sum[a] += (q[a] + bone.newElbow[a]) * wl
      }
    })
    legs.forEach(({ hip, sin, cos }, k) => {
      const share = w[5 + k]
      if (!share) return
      const [x, y] = [p[0] - hip[0], p[1] - hip[1]]
      sum[0] += (hip[0] + x * cos - y * sin) * share
      sum[1] += (hip[1] + x * sin + y * cos) * share
      sum[2] += p[2] * share
    })
    for (let a = 0; a < 3; a += 1) out[i * 3 + a] = sum[a] / total
  }
  return out
}

/**
 * Đưa đầu và tóc theo thân đã khớp số đo: một phép biến đổi chung cho cả đầu (cao thấp, béo gầy),
 * cộng phần lệch riêng của bốn đỉnh thân gần nhất. `shading` là pháp tuyến của thân: chỗ nối ở cổ bắt sáng theo thân cho liền mạch.
 */
export function fitHead(body: BodyData, head: HeadData, posed: Float32Array, shading?: Float32Array) {
  const anchors = [...new Set(head.parts.flatMap(part => [...part.bind]))]
  const from = (v: number) => [body.base[v * 3] * UNIT, body.base[v * 3 + 1] * UNIT, body.base[v * 3 + 2] * UNIT, 1]
  const normal = [0, 1, 2, 3].map(() => [0, 0, 0, 0])
  const right = [0, 1, 2].map(() => [0, 0, 0, 0])
  for (const v of anchors) {
    const p = from(v)
    for (let i = 0; i < 4; i += 1) {
      for (let j = 0; j < 4; j += 1) normal[i][j] += p[i] * p[j]
      for (let k = 0; k < 3; k += 1) right[k][i] += p[i] * posed[v * 3 + k]
    }
  }
  const map = right.map(b => solveLinear(normal.map(row => [...row]), b))
  const apply = (k: number, x: number, y: number, z: number) => map[k][0] * x + map[k][1] * y + map[k][2] * z + map[k][3]
  const rest = new Map(anchors.map((v) => {
    const [x, y, z] = from(v)
    return [v, [0, 1, 2].map(k => posed[v * 3 + k] - apply(k, x, y, z))]
  }))
  // Pháp tuyến đi theo ma trận phụ hợp của phép biến đổi.
  const [a, b, c] = map
  const cofactor = [[b, c], [c, a], [a, b]].map(([m, n]) => [m[1] * n[2] - m[2] * n[1], m[2] * n[0] - m[0] * n[2], m[0] * n[1] - m[1] * n[0]])
  return head.parts.map((part) => {
    const positions = new Float32Array(part.rest.length)
    const normals = new Float32Array(part.rest.length)
    for (let i = 0; i < part.rest.length; i += 3) {
      const at = (i / 3) * 4
      let n = unit(cofactor.map(row => row[0] * part.normals[i] + row[1] * part.normals[i + 1] + row[2] * part.normals[i + 2]) as Vec)
      const join = shading && part.join ? part.join[i / 3] / 255 : 0
      if (join) {
        const skin = unit([0, 1, 2].map(k => [0, 1, 2, 3].reduce((sum, j) => sum + shading![part.bind[at + j] * 3 + k] * part.weights[at + j], 0)) as Vec)
        n = unit(n.map((value, k) => value * (1 - join) + skin[k] * join) as Vec)
      }
      for (let k = 0; k < 3; k += 1) {
        let value = apply(k, part.rest[i], part.rest[i + 1], part.rest[i + 2])
        for (let j = 0; j < 4; j += 1) value += (rest.get(part.bind[at + j])![k] * part.weights[at + j]) / 255
        positions[i + k] = value
        normals[i + k] = n[k]
      }
    }
    return { part, positions, normals }
  })
}
