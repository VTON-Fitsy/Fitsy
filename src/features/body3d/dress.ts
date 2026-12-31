import { poseBody, type BodyData, type FittedBody } from './body-model'
import { NearestPoint, drape, refine, surfaceOf, vertexNormals, type Placement, type Surface } from './cloth'
import { buildPattern, type BodyLandmarks, type GarmentInfo, type Pattern, type PixelImage } from './garment-pattern'

export type DressItem = { id: string; info: GarmentInfo; image: PixelImage }
export type ClothMesh = {
  id: string
  positions: Float32Array
  normals: Float32Array
  uvs: Float32Array
  index: Uint32Array
  /** Số chỉ mục thuộc mảnh trước; phần còn lại là mảnh sau. */
  frontCount: number
  photo: Pattern['photo']
  kind: Pattern['kind']
}

export const ARM_SPREAD = 24

/** Thứ tự mặc từ trong ra ngoài. */
const LAYER = { bottoms: 0, onepiece: 1, tops: 1, outerwear: 2 } as const

const joined = (list: Surface[]): Surface => {
  const merge = (key: keyof Surface) => {
    const out = new Float32Array(list.reduce((sum, item) => sum + item[key].length, 0))
    let at = 0
    for (const item of list) { out.set(item[key], at); at += item[key].length }
    return out
  }
  return { points: merge('points'), normals: merge('normals') }
}

export function bodyIndex(body: BodyData) {
  const part = body.parts[0]
  return Uint32Array.from(part.index, i => part.verts[i])
}

export function dress(body: BodyData, fitted: FittedBody, items: DressItem[]) {
  const posed = poseBody(body, fitted.positions, ARM_SPREAD)
  const { joints, measures, crotch, shoulders } = body.header
  const at = (i: number) => [posed[i * 3], posed[i * 3 + 1], posed[i * 3 + 2]]
  const joint = (name: string) => at(joints[name])
  const levelOf = (key: 'waist' | 'hips') => { const { a, b, t } = measures[key]; return at(a[0])[1] * (1 - t[0]) + at(b[0])[1] * t[0] }
  const marks: BodyLandmarks = {
    shoulderY: at(shoulders[0])[1], shoulderX: Math.abs(at(shoulders[0])[0]), neckY: joint('neck01')[1],
    waistY: levelOf('waist'), hipY: levelOf('hips'), crotchY: at(crotch)[1],
  }
  const arm = (side: 'L' | 'R') => ({ shoulder: joint(`upperarm01.${side}`), elbow: joint(`lowerarm01.${side}`), wrist: joint(`wrist.${side}`) })
  const [hip, ankle] = [joint('upperleg01.L'), joint('foot.L')]
  const thighX = (hip[0] + ankle[0]) / 2
  const place: Placement = {
    neckY: marks.neckY + 3, waistY: marks.waistY - 4, crotchY: marks.crotchY, chestHalf: fitted.measured.chest * 0.17,
    arms: { left: arm('L'), right: arm('R') },
    legs: { left: [thighX, ankle[0]], right: [-thighX, -ankle[0]] },
  }
  let surface = surfaceOf(posed, bodyIndex(body))
  const meshes: ClothMesh[] = []
  const failed: string[] = []
  for (const item of [...items].sort((a, b) => LAYER[a.info.category] - LAYER[b.info.category])) {
    let pattern: Pattern
    try {
      pattern = buildPattern(item.image, item.info, fitted.measured, marks)
      if (pattern.triangles.length < 300) throw new Error('empty-photo')
    } catch {
      // Ảnh không cắt được thành rập (mờ, chỉ thấy một góc…): bỏ qua món này, vẫn mặc các món còn lại.
      failed.push(item.id)
      continue
    }
    const stiff = item.info.category === 'outerwear' ? 1 : ['jeans', 'trousers'].includes(item.info.itemType ?? '') ? 0.9 : 0.45
    const draped = drape(pattern, surface, { ...place, waistY: marks.waistY - (pattern.kind === 'skirt' ? 1 : 4) }, { thickness: 0.6, stiffness: stiff })
    const mesh = refine(draped, pattern.uv, pattern.triangles, pattern.frontTriangles, pattern.side)
    const result: ClothMesh = { id: item.id, ...mesh, normals: vertexNormals(mesh.positions, mesh.index), photo: pattern.photo, kind: pattern.kind }
    surface = joined([surface, surfaceOf(mesh.positions, bodyOnly(result))])
    meshes.push(result)
  }
  // Áo trong nằm dưới áo khoác cũng thu vào; tay áo trong đã bị tay áo khoác che thì bỏ hẳn, để không lòi ra ngoài.
  meshes.forEach((mesh, i) => {
    const outer = meshes.slice(i + 1).filter(other => other.kind === 'top')
    if (mesh.kind !== 'top' || outer.length === 0) return
    mesh.positions = tuck(mesh.positions, mesh.index, outer)
    for (const cover of outer) hideSleeves(mesh, cover)
  })
  return { posed: tuck(posed, bodyIndex(body), meshes), meshes, failed }
}

/** Thu lớp trong (da, áo trong) nằm sát dưới vải vào một chút, để không lòi qua kẽ vải. */
function tuck(posed: Float32Array, index: Uint32Array, meshes: ClothMesh[]) {
  if (meshes.length === 0) return posed
  const skin = vertexNormals(posed, index)
  const out = posed.slice()
  for (const mesh of meshes) {
    const near = new NearestPoint(mesh.positions)
    for (const v of new Set(index)) {
      const p = v * 3
      const c = near.find(posed[p], posed[p + 1], posed[p + 2]) * 3
      if (c < 0) continue
      const gap = [0, 1, 2].map(k => mesh.positions[c + k] - posed[p + k])
      const above = gap[0] * skin[p] + gap[1] * skin[p + 1] + gap[2] * skin[p + 2]
      if (above > 0.9 || above < -2.5 || Math.hypot(...gap) > Math.abs(above) + 1.1) continue
      const sink = Math.min(1.6, 0.9 - above)
      for (let k = 0; k < 3; k += 1) out[p + k] = Math.abs(out[p + k] - posed[p + k]) > Math.abs(skin[p + k] * sink) ? out[p + k] : posed[p + k] - skin[p + k] * sink
    }
  }
  return out
}

/** Phần thân của món đồ. Áo khoác ở ngoài chỉ tựa vào thân áo trong; tựa cả vào gấu tay áo trong thì tay áo khoác bị mắc và cuộn lên. */
function bodyOnly(mesh: ClothMesh) {
  if (mesh.kind !== 'top') return mesh.index
  const { center, half } = mesh.photo
  const sleeve = (v: number) => Math.abs(mesh.uvs[v * 2] - center) > half * 0.98
  const kept: number[] = []
  for (let i = 0; i < mesh.index.length; i += 3) {
    const triangle = [mesh.index[i], mesh.index[i + 1], mesh.index[i + 2]]
    if (!triangle.every(sleeve)) kept.push(...triangle)
  }
  return kept
}

function hideSleeves(mesh: ClothMesh, cover: ClothMesh) {
  const near = new NearestPoint(cover.positions)
  const { center, half } = mesh.photo
  const covered = (v: number) => {
    if (Math.abs(mesh.uvs[v * 2] - center) < half * 0.98) return false
    const p = [mesh.positions[v * 3], mesh.positions[v * 3 + 1], mesh.positions[v * 3 + 2]]
    const c = near.find(p[0], p[1], p[2]) * 3
    return c >= 0 && Math.hypot(...p.map((value, k) => value - cover.positions[c + k])) < 4
  }
  const kept: number[] = []
  let front = 0
  for (let i = 0; i < mesh.index.length; i += 3) {
    const triangle = [mesh.index[i], mesh.index[i + 1], mesh.index[i + 2]]
    if (triangle.every(covered)) continue
    kept.push(...triangle)
    if (i < mesh.frontCount) front += 3
  }
  mesh.index = Uint32Array.from(kept)
  mesh.frontCount = front
}
