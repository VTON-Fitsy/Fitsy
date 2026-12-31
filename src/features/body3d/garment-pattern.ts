/**
 * Biến ảnh món đồ (đã tách nền, chụp phẳng) thành rập may: hai mảnh vải trước/sau cùng đường viền,
 * biết mép nào may liền, mép nào để hở (cổ, cổ tay, lưng quần, gấu). Toạ độ rập tính bằng cm.
 */
import type { MeasureKey } from './body-model'

export type PixelImage = { width: number; height: number; data: Uint8ClampedArray }
export type GarmentInfo = { category: 'tops' | 'outerwear' | 'bottoms' | 'onepiece'; itemType?: string; tags?: string[] }
/** Các mốc trên cơ thể (cm, y tính từ sàn). */
export type BodyLandmarks = { shoulderY: number; neckY: number; waistY: number; hipY: number; crotchY: number; shoulderX: number }

export type Zone = 'trunk' | 'left' | 'right'
export type Pattern = {
  kind: 'top' | 'pants' | 'skirt'
  /** Mỗi hạt vải: vị trí trên rập (cm, gốc ở giữa cổ hoặc giữa lưng quần, y hướng lên), vị trí ảnh 0–1, mặt vải. */
  rest: Float32Array
  uv: Float32Array
  /** 1 mảnh trước, -1 mảnh sau, 0 đường may chung. */
  side: Int8Array
  /** Tam giác, mảnh trước rồi tới mảnh sau. */
  triangles: Uint32Array
  frontTriangles: number
  /** Hạt nằm ở lưng quần / cạp váy, được giữ không tụt. */
  waistband: Uint8Array
  /** Hạt quanh cổ áo và đỉnh vai. */
  collar: Uint8Array
  /** Phần đã tách khỏi thân: tay áo dưới nách là 1; ống quần là 1 (bên phải ảnh) hoặc -1. */
  loose: Int8Array
  /** Tay áo: gốc và hướng trên rập, để xếp vải quanh cánh tay lúc bắt đầu. */
  sleeves: null | { root: [number, number]; axis: [number, number]; armpitY: number; trunkHalf: number }
  legs: null | { crotchY: number; splitX: number }
  /** Trục giữa và nửa bề ngang thân trên ảnh gốc (px), dùng khi phải tự dựng mặt lưng. */
  photo: { center: number; half: number }
}

const SPACING = 1.6

type Mask = { w: number; h: number; on: Uint8Array }

/** Thu nhỏ kênh trong suốt còn tối đa 360 px, chỉ giữ mảng lớn nhất (bỏ móc áo, vụn nền). */
function readMask(image: PixelImage): Mask & { scale: number } {
  const scale = Math.max(1, Math.max(image.width, image.height) / 360)
  const w = Math.floor(image.width / scale)
  const h = Math.floor(image.height / scale)
  const on = new Uint8Array(w * h)
  for (let y = 0; y < h; y += 1) for (let x = 0; x < w; x += 1) {
    const at = (Math.floor((y + 0.5) * scale) * image.width + Math.floor((x + 0.5) * scale)) * 4 + 3
    on[y * w + x] = image.data[at] > 110 ? 1 : 0
  }
  const label = new Int32Array(w * h)
  let best = 0
  let bestSize = 0
  let next = 0
  for (let start = 0; start < on.length; start += 1) {
    if (!on[start] || label[start]) continue
    next += 1
    const stack = [start]
    label[start] = next
    let size = 0
    while (stack.length) {
      const i = stack.pop()!
      size += 1
      const x = i % w
      for (const j of [i - w, i + w, x > 0 ? i - 1 : -1, x < w - 1 ? i + 1 : -1]) {
        if (j >= 0 && j < on.length && on[j] && !label[j]) { label[j] = next; stack.push(j) }
      }
    }
    if (size > bestSize) { bestSize = size; best = next }
  }
  if (bestSize < 400) throw new Error('empty-photo')
  for (let i = 0; i < on.length; i += 1) on[i] = label[i] === best ? 1 : 0
  return { w, h, on, scale }
}

/** Các đoạn liền trên một hàng, bỏ khe hẹp hơn `gap`. */
function runs(mask: Mask, y: number, gap = 2) {
  const list: Array<[number, number]> = []
  for (let x = 0; x < mask.w; x += 1) {
    if (!mask.on[y * mask.w + x]) continue
    const last = list[list.length - 1]
    if (last && x - last[1] <= gap) last[1] = x
    else list.push([x, x])
  }
  return list.filter(([a, b]) => b - a >= 2)
}

/** Khoảng cách có dấu tới đường viền (dương ở trong), đơn vị px, biến đổi hai lượt. */
function signedDistance(mask: Mask) {
  const { w, h, on } = mask
  const pass = (inside: 0 | 1) => {
    const d = new Float32Array(w * h).fill(1e6)
    for (let i = 0; i < d.length; i += 1) if (on[i] !== inside) d[i] = 0
    const relax = (i: number, j: number, c: number) => { if (d[j] + c < d[i]) d[i] = d[j] + c }
    for (let y = 0; y < h; y += 1) for (let x = 0; x < w; x += 1) {
      const i = y * w + x
      if (x) relax(i, i - 1, 1)
      if (y) { relax(i, i - w, 1); if (x) relax(i, i - w - 1, 1.414); if (x < w - 1) relax(i, i - w + 1, 1.414) }
      if (inside && (!x || !y || x === w - 1 || y === h - 1)) d[i] = Math.min(d[i], 1)
    }
    for (let y = h - 1; y >= 0; y -= 1) for (let x = w - 1; x >= 0; x -= 1) {
      const i = y * w + x
      if (x < w - 1) relax(i, i + 1, 1)
      if (y < h - 1) { relax(i, i + w, 1); if (x) relax(i, i + w - 1, 1.414); if (x < w - 1) relax(i, i + w + 1, 1.414) }
    }
    return d
  }
  const inner = pass(1)
  const outer = pass(0)
  return inner.map((value, i) => (on[i] ? value - 0.5 : 0.5 - outer[i]))
}

const clamp = (value: number, low: number, high: number) => Math.max(low, Math.min(high, value))
const median = (list: number[]) => [...list].sort((a, b) => a - b)[Math.floor(list.length / 2)]

/** Khoét một khe dọc rộng 2 px để tách tay áo dính sát thân, hoặc hai ống quần dính nhau. */
function slit(mask: Mask, x: number, y0: number, y1: number) {
  for (let y = Math.round(y0); y <= y1; y += 1) for (let k = 0; k < 2; k += 1) {
    const at = Math.round(x) + k
    if (y >= 0 && y < mask.h && at >= 0 && at < mask.w) mask.on[y * mask.w + at] = 0
  }
}

const EASE: Record<string, number> = { fitted: 3, cropped: 6, relaxed: 14, oversized: 22 }
const TIGHT = new Set(['tank-top', 'crop-top', 'slip-dress', 'leggings'])
const V_NECK = new Set(['blazer', 'coat', 'cardigan'])

type Outline = {
  /** px → cm trên rập. */
  toCm: (x: number, y: number) => [number, number]
  isOpen: (x: number, y: number, nx: number, ny: number) => boolean
  isWaist: (x: number, y: number) => boolean
  isCollar: (x: number, y: number) => boolean
  isLoose: (x: number, y: number) => number
  /** Phần thân trước bị khoét (cổ áo): âm là nằm trong lỗ cổ, đơn vị px. */
  neckHole: (x: number, y: number) => number
}

export function buildPattern(image: PixelImage, info: GarmentInfo, body: Record<MeasureKey, number>, marks: BodyLandmarks): Pattern {
  const mask = readMask(image)
  const rows = Array.from({ length: mask.h }, (_, y) => runs(mask, y))
  const filled = rows.map((list, y) => (list.length ? y : -1)).filter(y => y >= 0)
  const top = filled[0]
  const bottom = filled[filled.length - 1]
  const tall = bottom - top
  return info.category === 'bottoms'
    ? bottomPattern(mask, info, body, marks, top, bottom, tall)
    : topPattern(mask, info, body, marks, top, bottom, tall)
}

function topPattern(mask: Mask & { scale: number }, info: GarmentInfo, body: Record<MeasureKey, number>, marks: BodyLandmarks, top: number, bottom: number, tall: number): Pattern {
  let rows = Array.from({ length: mask.h }, (_, y) => runs(mask, y))
  const spanMiddle = rows.slice(top + Math.round(tall * 0.5), top + Math.round(tall * 0.95)).filter(list => list.length).map(list => (list[0][0] + list[list.length - 1][1]) / 2)
  const cx = median(spanMiddle)
  const trunkRun = (y: number) => rows[y]?.find(([a, b]) => a <= cx && b >= cx)
  const spanOf = (y: number) => (rows[y]?.length ? rows[y][rows[y].length - 1][1] - rows[y][0][0] : 0)
  // Bề ngang thân: phần thân hẹp nhất trong khoảng 40–90% chiều cao áo (dưới tay áo).
  const lower = rows.slice(top + Math.round(tall * 0.4), top + Math.round(tall * 0.92)).map((_, i) => trunkRun(top + Math.round(tall * 0.4) + i)).filter((run): run is [number, number] => Boolean(run))
  let trunkWidth = Math.min(...lower.map(([a, b]) => b - a))
  // Có tay áo khi phần trên xoè rộng rồi hẹp lại (tay ngắn), hoặc có khe hở giữa tay và thân (tay dài). Váy xoè thì không.
  const upper = Array.from({ length: Math.round(tall * 0.45) }, (_, i) => spanOf(top + i))
  const widestUpper = Math.max(...upper)
  const widest = Math.max(widestUpper, ...rows.slice(top, top + Math.round(tall * 0.8)).map((list, i) => (list.length > 1 ? spanOf(top + i) : 0)))
  const split = rows.slice(top + Math.round(tall * 0.12), bottom).filter(list => list.length > 1).length > tall * 0.04
  const hasSleeves = split || widestUpper > trunkWidth * 1.22
  // Nách: hàng trên cùng mà tay áo đã rời khỏi thân.
  const gapRow = (left: boolean) => {
    for (let y = top + Math.round(tall * 0.12); y < top + tall * 0.7; y += 1) {
      const trunk = trunkRun(y)
      const parted = trunk && (left ? rows[y][0] !== trunk : rows[y][rows[y].length - 1] !== trunk)
      const later = trunkRun(y + Math.max(2, Math.round(tall * 0.02)))
      if (parted && later && (left ? later[0] > cx - widest * 0.45 : later[1] < cx + widest * 0.45)) return y
    }
    return null
  }
  let armpit = top + tall * (info.category === 'onepiece' ? 0.2 : 0.3)
  if (hasSleeves) {
    const found = [gapRow(true), gapRow(false)]
    const known = found.filter((y): y is number => y !== null)
    if (known.length) armpit = median(known)
    found.forEach((y, k) => {
      if (y !== null) return
      // Tay áo dính sát thân: rạch theo mép thân từ nách xuống hết tay áo.
      const x = cx + (k === 0 ? -1 : 1) * trunkWidth * (info.category === 'onepiece' ? 0.58 : 0.5)
      let end = armpit
      for (let row = Math.round(armpit); row < bottom; row += 1) {
        const list = rows[row]
        const reach = list.length ? (k === 0 ? cx - list[0][0] : list[list.length - 1][1] - cx) : 0
        if (reach < trunkWidth * 0.62) break
        end = row
      }
      slit(mask, x, armpit, end + 1)
    })
    rows = Array.from({ length: mask.h }, (_, y) => runs(mask, y))
  }
  const chestRow = Math.round(armpit + tall * 0.04)
  const chestRun = trunkRun(chestRow)
  if (chestRun) trunkWidth = Math.max(trunkWidth, Math.min(chestRun[1] - chestRun[0], trunkWidth * 1.35))
  // Váy liền: chỗ đo được là eo, ngực rộng hơn eo một chút.
  if (info.category === 'onepiece') trunkWidth *= 1.14
  const half = trunkWidth / 2

  // Cổ áo: từ giữa ra tới chỗ mép trên bắt đầu dốc xuống vai.
  const edge = (x: number) => { for (let y = top; y <= bottom; y += 1) if (mask.on[y * mask.w + Math.round(x)]) return y; return bottom }
  const peak = Math.min(...Array.from({ length: Math.round(half) }, (_, i) => Math.min(edge(cx - i), edge(cx + i))))
  let neckHalf = 0
  for (let i = 0; i < half; i += 1) if (Math.min(edge(cx - i), edge(cx + i)) <= peak + tall * 0.018) neckHalf = i
  const sleeveless = !hasSleeves
  const tags = info.tags ?? []
  const outer = info.category === 'outerwear'
  const ease = (tags.map(tag => EASE[tag]).find(value => value !== undefined) ?? (TIGHT.has(info.itemType ?? '') ? 1 : sleeveless ? 3 : 8)) + (outer ? 4 : 0)
  const flat = (body.chest + ease) / 2
  const kx = flat / trunkWidth
  
  // Áo thật dài ngắn theo người mặc: giữ tỉ lệ ảnh nhưng không để lệch khỏi khoảng thường gặp.
  let ky = kx
  const length = tall * kx
  const torso = marks.shoulderY - marks.crotchY
  const longCoat = outer && (info.itemType === 'coat' || (tall / widest > 1.2 && info.itemType !== 'blazer'))
  const legsBelow = info.category === 'onepiece' && ['jumpsuit', 'overalls'].includes(info.itemType ?? '')
  if (info.category === 'tops' || (outer && !longCoat)) ky = kx * clamp(length, Math.min(length, torso * 0.86), torso * (outer ? 1.16 : 1.06)) / length
  if (info.category === 'onepiece' || longCoat) ky = kx * Math.min(1, (marks.shoulderY - 6) / length)

  const shoulderEdge = edge(cx - half * 0.9)
  // Váy: tay áo chỉ ở nửa trên, đừng nhầm góc tà váy là cổ tay.
  const sleeveBottom = info.category === 'onepiece' ? top + tall * 0.55 : bottom
  const cuffTip = (sign: number) => {
    let far = { d: 0, x: cx + sign * half, y: armpit }
    for (let y = top; y <= sleeveBottom; y += 1) for (let x = 0; x < mask.w; x += 1) {
      if (!mask.on[y * mask.w + x] || (x - cx) * sign < half * 1.02) continue
      const run = trunkRun(y)
      if (y > armpit && run && x >= run[0] && x <= run[1]) continue
      const d = Math.hypot(x - (cx + sign * half * 0.9), y - shoulderEdge)
      if (d > far.d) far = { d, x, y }
    }
    return far
  }
  const tips = [cuffTip(-1), cuffTip(1)]
  const root: [number, number] = [half * 0.86, shoulderEdge + (armpit - shoulderEdge) * 0.45]
  const reach = (tips[0].d + tips[1].d) / 2
  // Trục tay áo: từ giữa nách áo tới giữa cổ tay (trung bình của các điểm xa nhất).
  const cuffCenter = [-1, 1].map((sign, k) => {
    let n = 0; let sx = 0; let sy = 0
    for (let y = top; y <= sleeveBottom; y += 1) for (let x = 0; x < mask.w; x += 1) {
      if (!mask.on[y * mask.w + x] || (x - cx) * sign < half * 0.9) continue
      const run = trunkRun(y)
      if (y > armpit && run && x >= run[0] && x <= run[1]) continue
      if (Math.hypot(x - (cx + sign * half * 0.9), y - shoulderEdge) > tips[k].d * 0.86) { n += 1; sx += (x - cx) * sign; sy += y }
    }
    return n ? [sx / n, sy / n] : [half * 1.3, armpit]
  })
  const cuff = [(cuffCenter[0][0] + cuffCenter[1][0]) / 2, (cuffCenter[0][1] + cuffCenter[1][1]) / 2]
  const axisLength = Math.hypot(cuff[0] - root[0], cuff[1] - root[1]) || 1
  const axis: [number, number] = [(cuff[0] - root[0]) / axisLength, (cuff[1] - root[1]) / axisLength]

  // Cổ thường rộng 14–18 cm; chỉ cổ vuông, trễ vai, hai dây mới rộng hơn.
  const neckBase = Math.max(edge(cx), peak)
  const openTop = neckBase - peak > tall * 0.06
  neckHalf = clamp(neckHalf, 6.5 / kx, openTop ? half * 0.92 : (outer ? 9.5 : 8.5) / kx)
  const vNeck = V_NECK.has(info.itemType ?? '') || (outer && !info.itemType)
  const collared = ['shirt', 'polo', 'denim-jacket', 'jacket', 'windbreaker', 'puffer'].includes(info.itemType ?? '')
  const depth = openTop ? 0 : (vNeck ? 28 : collared ? 7 : 6.5) / ky
  const neckHole = (x: number, y: number) => {
    if (!depth) return 1e3
    const dx = Math.abs(x - cx) / (neckHalf * (vNeck ? 0.8 : collared ? 0.8 : 0.94))
    const dy = (y - peak) / (depth + (neckBase - peak))
    if (dx >= 1.02) return 1e3
    const limit = vNeck || collared ? 1 - dx : Math.sqrt(Math.max(0, 1 - dx * dx))
    return (dy - limit) * depth * 0.8
  }

  // Người ngực lớn thì thân áo rộng ra, còn vai áo chỉ rộng theo vai: thu dần từ nách lên vai, không thì tay áo tụt xuống như áo choàng.
  const spare = Math.max(0, half * kx - marks.shoulderX - (outer ? 7 : 5))
  const across = (x: number, y: number) => {
    const wide = (x - cx) * kx
    const share = clamp((armpit - y) / Math.max(1, armpit - shoulderEdge), 0, 1) * clamp(Math.abs(wide) / (half * kx), 0, 1)
    return wide - Math.sign(wide) * spare * share
  }

  // Ống tay luôn đủ rộng cho bắp tay: nới theo bề ngang ống, giữ nguyên chiều dài.
  const sleeveRoom = (() => {
    if (!hasSleeves) return 1
    let area = 0
    for (let y = top; y <= sleeveBottom; y += 1) for (let x = 0; x < mask.w; x += 1) {
      if (!mask.on[y * mask.w + x] || Math.abs(x - cx) < half * 1.02) continue
      const run = trunkRun(y)
      if (y > armpit && run && x >= run[0] && x <= run[1]) continue
      const s = (Math.abs(x - cx) - root[0]) * axis[0] + (y - root[1]) * axis[1]
      if (s > axisLength * 0.5 && s < axisLength * 0.8) area += 1
    }
    return area ? clamp((body.upperArm + (outer ? 11 : 7)) / 2 / ((area / 2 / (axisLength * 0.3)) * kx), 1, 1.6) : 1
  })()
  const place = (x: number, y: number): [number, number] => {
    const run = trunkRun(Math.round(y))
    const side = Math.sign(x - cx) || 1
    const [px, py] = [Math.abs(x - cx) - root[0], y - root[1]]
    const s = px * axis[0] + py * axis[1]
    const inSleeve = Math.abs(x - cx) > half * 1.02 && !(y > armpit && run && x >= run[0] - 1 && x <= run[1] + 1)
    const grow = inSleeve ? (sleeveRoom - 1) * clamp(s / (axisLength * 0.45), 0, 1) * (px * -axis[1] + py * axis[0]) : 0
    const [nx, ny] = [x - side * grow * axis[1], y + grow * axis[0]]
    return [across(nx, ny), -(ny - peak) * ky]
  }

  const bodyBottom = legsBelow ? bottom - tall * 0.06 : bottom - tall * 0.1
  return cut(mask, {
    toCm: place,
    isWaist: () => false,
    isLoose: (x, y) => { const run = trunkRun(Math.round(y)); return hasSleeves && y > armpit && y < sleeveBottom && Boolean(run) && (x < run![0] - 1 || x > run![1] + 1) ? 1 : 0 },
    isCollar: (x, y) => Math.abs(x - cx) < neckHalf + 3 / kx && y < peak + 5 / ky,
    neckHole,
    isOpen: (x, y, nx, ny) => {
      const dx = Math.abs(x - cx)
      const sign = Math.sign(x - cx) || 1
      // Gấu áo / gấu váy.
      if (y > bodyBottom && ny > 0.45 && dx < half * (info.category === 'onepiece' || outer ? 4 : 1.25)) return true
      // Cổ.
      if (y < armpit && dx < neckHalf + 1 && (ny < 0.3 || openTop)) return !(openTop && y < peak + tall * 0.012)
      if (sleeveless) return y < armpit && dx >= neckHalf && Math.abs(nx) > 0.35 && y > peak + tall * 0.02
      // Cổ tay.
      const along = Math.hypot(x - (cx + sign * half * 0.9), y - shoulderEdge)
      return dx > half * 1.02 && along > reach * 0.72 && nx * sign * axis[0] + ny * axis[1] > 0.62
    },
  }, {
    kind: 'top',
    sleeves: hasSleeves ? { root: [across(cx + root[0], root[1]), -(root[1] - peak) * ky], axis: unit2(across(cx + cuff[0], cuff[1]) - across(cx + root[0], root[1]), -(cuff[1] - root[1]) * ky), armpitY: -(armpit - peak) * ky, trunkHalf: half * kx } : null,
    legs: null,
    photo: { center: cx * mask.scale, half: half * mask.scale },
  })
}

const unit2 = (x: number, y: number): [number, number] => { const l = Math.hypot(x, y) || 1; return [x / l, y / l] }

function bottomPattern(mask: Mask & { scale: number }, info: GarmentInfo, body: Record<MeasureKey, number>, marks: BodyLandmarks, top: number, bottom: number, tall: number): Pattern {
  let rows = Array.from({ length: mask.h }, (_, y) => runs(mask, y, 1))
  const waistRun = rows[top + Math.max(2, Math.round(tall * 0.03))]
  const cx = (waistRun[0][0] + waistRun[waistRun.length - 1][1]) / 2
  const isSkirtType = ['skirt', 'pleated-skirt'].includes(info.itemType ?? '')
  // Đũng quần: hàng trên cùng có khe hở ở giữa kéo dài xuống dưới.
  let crotch: number | null = null
  for (let y = top + Math.round(tall * 0.15); y < bottom - tall * 0.04; y += 1) {
    const open = (row: number) => (rows[row]?.length ?? 0) >= 2 && !rows[row].some(([a, b]) => a < cx - tall * 0.05 && b > cx + tall * 0.05)
    if (open(y) && open(y + 3) && open(y + Math.round(tall * 0.03))) { crotch = y; break }
  }
  const skirt = isSkirtType || (!info.itemType && crotch === null)
  const ratio = tall / (waistRun[waistRun.length - 1][1] - waistRun[0][0])
  const middle = (y: number) => {
    const list = rows[y]
    const gap = list.findIndex(([, b], i) => i < list.length - 1 && b < cx + tall * 0.08 && list[i + 1][0] > cx - tall * 0.08)
    return gap >= 0 ? (list[gap][1] + list[gap + 1][0]) / 2 : cx
  }
  if (!skirt) {
    const natural = top + tall * (ratio > 1.9 ? 0.36 : 0.62)
    // Ống quần chụp sát nhau: rạch dọc giữa từ đũng xuống gấu.
    if (crotch === null || crotch > natural + tall * 0.08) { slit(mask, cx, natural, crotch ?? bottom); crotch = natural }
    rows = Array.from({ length: mask.h }, (_, y) => runs(mask, y, 1))
  } else crotch = null

  const width = (y: number) => { const list = rows[Math.round(clamp(y, top, bottom))]; return list?.length ? list[list.length - 1][1] - list[0][0] : 0 }
  const waistPx = width(top + tall * 0.03)
  const rise = marks.waistY - marks.crotchY
  const drop = skirt ? 1 : 4 // cạp quần thấp hơn eo
  const hipRow = crotch !== null ? top + (crotch - top) * 0.72 : top + Math.min(tall * 0.5, waistPx * 0.6)
  const tight = TIGHT.has(info.itemType ?? '') || (info.tags ?? []).includes('fitted')
  const loose = (info.tags ?? []).some(tag => tag === 'relaxed' || tag === 'oversized')
  // Cạp ngang bụng dưới eo nên vòng cạp nằm giữa vòng eo và vòng mông.
  const bandGirth = body.waist + (body.hips - body.waist) * (drop / Math.max(8, marks.waistY - marks.hipY)) + 1.5
  const kWaist = bandGirth / 2 / waistPx
  const kHip = Math.max(kWaist * 0.9, (body.hips + (tight ? 1 : loose ? 12 : 5)) / 2 / Math.max(1, width(hipRow)))
  const kx = (y: number) => kWaist + (kHip - kWaist) * clamp((y - top) / (hipRow - top), 0, 1)
  // Ống quần luôn đủ rộng cho đùi và bắp chân: nới riêng từng ống, nên hai ống được phép chồng nhau trên rập như đũng quần may thật.
  const gapAt = (y: number) => middle(Math.round(clamp(y, crotch ?? top, bottom)))
  const legRoom = (() => {
    if (crotch === null) return null
    const from = crotch
    const pipe = (y: number, sign: number): [number, number] | null => {
      const list = rows[Math.round(clamp(y, from + 1, bottom))] ?? []
      const own = list.filter(([a, b]) => ((a + b) / 2 - gapAt(y)) * sign > 0)
      return own.length ? [own[0][0], own[own.length - 1][1]] : null
    }
    const need = (part: number, girth: number, ease: number) => {
      const y = from + (bottom - from) * part
      const widths = [pipe(y, 1), pipe(y, -1)].flatMap(run => (run ? [run[1] - run[0]] : []))
      return widths.length ? clamp((girth + (tight ? 1 : ease)) / 2 / (Math.max(...widths) * kHip), 1, 1.7) : 1
    }
    const [thigh, calf] = [need(0.06, body.thigh, 4), need(0.65, body.calf, 7)]
    const ramp = (bottom - from) * 0.05
    return (x: number, y: number) => {
      if (y <= from) return x
      const run = pipe(y, x > gapAt(y) ? 1 : -1)
      if (!run) return x
      const t = clamp((y - from) / ((bottom - from) * 0.65), 0, 1)
      const grow = 1 + (thigh + (calf - thigh) * t - 1) * clamp((y - from) / ramp, 0, 1)
      // Phía đùi chỉ nới vào trong, để hông không phồng ra; xuống bắp chân thì nới đều hai bên.
      const outer = x > gapAt(y) ? run[1] : run[0]
      const fixed = outer + ((run[0] + run[1]) / 2 - outer) * t
      return fixed + (x - fixed) * grow
    }
  })()
  const waistY = marks.waistY - drop
  const span = crotch !== null ? crotch - top : 0
  const kTop = crotch !== null ? (rise - drop + (loose ? 4 : 2)) / span : kHip
  const legPx = crotch !== null ? bottom - crotch : 0
  const long = crotch !== null && legPx / span > 1.25
  const kLeg = crotch === null ? 0 : long ? (marks.crotchY - (loose ? 4 : 2) - 3.5) / legPx : Math.min(kHip, kTop)
  const kSkirt = Math.min(kHip, (waistY - 6) / tall)
  const yCm = (y: number) => crotch === null ? -(y - top) * kSkirt : y <= crotch ? -(y - top) * kTop : -span * kTop - (y - crotch) * kLeg
  const crotchY = crotch
  return cut(mask, {
    toCm: (x, y) => [((legRoom ? legRoom(x, y) : x) - cx) * kx(y), yCm(y)],
    isWaist: (_, y) => y < top + tall * 0.045,
    isCollar: () => false,
    isLoose: (x, y) => (crotch !== null && y > crotch ? (x > gapAt(y) ? 1 : -1) : 0),
    neckHole: () => 1e3,
    isOpen: (_x, y, _nx, ny) => (y < top + tall * 0.06 && ny < -0.5) || (y > bottom - tall * 0.12 && ny > 0.5),
  }, {
    kind: skirt ? 'skirt' : 'pants',
    sleeves: null,
    legs: crotchY === null ? null : { crotchY: yCm(crotchY), splitX: (middle(Math.round(crotchY + legPx * 0.3)) - cx) * kHip },
    photo: { center: cx * mask.scale, half: (waistPx / 2) * mask.scale },
  })
}

/** Rải lưới tam giác đều lên rập, kéo hạt ở viền về đúng đường viền ảnh rồi ghép hai mảnh ở mép may. */
function cut(mask: Mask & { scale: number }, outline: Outline, extra: Pick<Pattern, 'kind' | 'sleeves' | 'legs' | 'photo'>): Pattern {
  const sdf = signedDistance(mask)
  const at = (x: number, y: number) => {
    const cxp = clamp(x, 0, mask.w - 1.001)
    const cyp = clamp(y, 0, mask.h - 1.001)
    const [ix, iy] = [Math.floor(cxp), Math.floor(cyp)]
    const [fx, fy] = [cxp - ix, cyp - iy]
    const i = iy * mask.w + ix
    return (sdf[i] * (1 - fx) + sdf[i + 1] * fx) * (1 - fy) + (sdf[i + mask.w] * (1 - fx) + sdf[i + mask.w + 1] * fx) * fy
  }
  const slope = (f: (x: number, y: number) => number, x: number, y: number): [number, number] => unit2(f(x + 1.5, y) - f(x - 1.5, y), f(x, y + 1.5) - f(x, y - 1.5))
  // Bước lưới theo px: lấy tỉ lệ trung bình ở giữa rập.
  const [ax] = outline.toCm(mask.w * 0.5 + 10, mask.h * 0.5)
  const [bx] = outline.toCm(mask.w * 0.5, mask.h * 0.5)
  const step = SPACING / (Math.abs(ax - bx) / 10)
  const rowStep = step * 0.866
  const columns = Math.ceil(mask.w / step) + 2
  const lines = Math.ceil(mask.h / rowStep) + 2
  const position = (c: number, r: number): [number, number] => [(c + (r % 2 ? 0.5 : 0)) * step - step * 0.5, r * rowStep]

  const build = (hole: boolean) => {
    const field = hole ? (x: number, y: number) => Math.min(at(x, y), outline.neckHole(x, y)) : at
    const points = new Map<number, { x: number; y: number }>()
    for (let r = 0; r < lines; r += 1) for (let c = 0; c < columns; c += 1) {
      let [x, y] = position(c, r)
      const d = field(x, y)
      if (d < -step * 0.42) continue
      if (d < step * 0.42) {
        for (let k = 0; k < 3; k += 1) {
          const [gx, gy] = slope(field, x, y)
          const e = field(x, y) - 0.3
          x -= gx * e
          y -= gy * e
        }
      }
      points.set(r * columns + c, { x, y })
    }
    const triangles: Array<[number, number, number]> = []
    for (let r = 0; r < lines - 1; r += 1) for (let c = 0; c < columns - 1; c += 1) {
      const a = r * columns + c
      const odd = r % 2
      const pair: Array<[number, number, number]> = odd
        ? [[a, a + columns + 1, a + 1], [a, a + columns, a + columns + 1]]
        : [[a, a + columns, a + 1], [a + 1, a + columns, a + columns + 1]]
      for (const tri of pair) {
        const p = tri.map(id => points.get(id))
        if (p.some(q => !q)) continue
        const mx = (p[0]!.x + p[1]!.x + p[2]!.x) / 3
        const my = (p[0]!.y + p[1]!.y + p[2]!.y) / 3
        if (field(mx, my) < 0) continue
        const area = (p[1]!.x - p[0]!.x) * (p[2]!.y - p[0]!.y) - (p[2]!.x - p[0]!.x) * (p[1]!.y - p[0]!.y)
        if (Math.abs(area) < step * step * 0.08) continue
        triangles.push(tri)
      }
    }
    const count = new Map<string, [number, number]>()
    for (const [a, b, c] of triangles) for (const [p, q] of [[a, b], [b, c], [c, a]]) {
      const key = p < q ? `${p}-${q}` : `${q}-${p}`
      if (count.has(key)) count.delete(key)
      else count.set(key, [p, q])
    }
    const rim = new Set<number>()
    for (const [p, q] of count.values()) { rim.add(p); rim.add(q) }
    // Kéo mọi hạt ở mép ra đúng đường viền, không thì mép áo lượn răng cưa.
    for (const id of rim) {
      const p = points.get(id)!
      for (let k = 0; k < 3; k += 1) {
        const e = Math.min(field(p.x, p.y) - 0.3, step * 0.5)
        const [gx, gy] = slope(field, p.x, p.y)
        p.x -= gx * e
        p.y -= gy * e
      }
    }
    return { points, triangles, rim, field }
  }
  const front = build(true)
  const back = build(false)

  const rest: number[] = []
  const uv: number[] = []
  const side: number[] = []
  const waistband: number[] = []
  const collar: number[] = []
  const loose: number[] = []
  const add = (p: { x: number; y: number }, s: number) => {
    rest.push(...outline.toCm(p.x, p.y))
    uv.push(p.x * mask.scale, p.y * mask.scale)
    side.push(s)
    waistband.push(outline.isWaist(p.x, p.y) ? 1 : 0)
    collar.push(outline.isCollar(p.x, p.y) ? 1 : 0)
    loose.push(outline.isLoose(p.x, p.y))
    return side.length - 1
  }
  const sewn = (id: number) => {
    if (!front.rim.has(id) || !back.rim.has(id)) return false
    const p = back.points.get(id)!
    if (outline.neckHole(p.x, p.y) < step) return false
    const [gx, gy] = slope(at, p.x, p.y)
    return !outline.isOpen(p.x, p.y, -gx, -gy)
  }
  const backIds = new Map<number, number>()
  const frontIds = new Map<number, number>()
  const triangles: number[] = []
  const pick = (map: Map<number, number>, piece: typeof front, id: number, s: number) => {
    const known = map.get(id)
    if (known !== undefined) return known
    const shared = sewn(id)
    const index = add(piece.points.get(id)!, shared ? 0 : s)
    map.set(id, index)
    if (shared) { frontIds.set(id, index); backIds.set(id, index) }
    return index
  }
  // Trục y của ảnh hướng xuống: đảo chiều để mặt ngoài mảnh trước quay ra phía trước.
  for (const [a, b, c] of front.triangles) triangles.push(pick(frontIds, front, a, 1), pick(frontIds, front, b, 1), pick(frontIds, front, c, 1))
  const frontTriangles = triangles.length / 3
  for (const [a, b, c] of back.triangles) triangles.push(pick(backIds, back, a, -1), pick(backIds, back, c, -1), pick(backIds, back, b, -1))
  return {
    ...extra,
    rest: Float32Array.from(rest),
    uv: Float32Array.from(uv),
    side: Int8Array.from(side),
    waistband: Uint8Array.from(waistband),
    collar: Uint8Array.from(collar),
    loose: Int8Array.from(loose),
    triangles: Uint32Array.from(triangles),
    frontTriangles,
  }
}
