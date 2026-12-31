import {
  ACESFilmicToneMapping, BufferAttribute, BufferGeometry, CanvasTexture, Color, DirectionalLight, DoubleSide, Group, Mesh, MeshPhysicalMaterial, MeshStandardMaterial,
  PCFShadowMap, PerspectiveCamera, PlaneGeometry, PMREMGenerator, Raycaster, RepeatWrapping, Scene, ShadowMaterial, SphereGeometry, SRGBColorSpace, Texture, TextureLoader, Vector2, Vector3, WebGLRenderer, type Material,
} from 'three'
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js'
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js'
import { ease, type BodyData, type Gender } from './body-model'
import { vertexNormals } from './cloth'
import type { ClothMesh } from './dress'
import { handleAt, pull, type Handle } from './sculpt'

const CM = 0.01

/** Sợi vải dệt rất nhỏ, chỉ để bề mặt bắt sáng như vải chứ không bóng phẳng như nhựa. */
function weave() {
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = 64
  const pen = canvas.getContext('2d')!
  const pixels = pen.createImageData(64, 64)
  for (let y = 0; y < 64; y += 1) for (let x = 0; x < 64; x += 1) {
    const over = (Math.floor(x / 4) + Math.floor(y / 4)) % 2 === 0
    const value = 120 + 70 * Math.sin((((over ? x : y) % 4) + 0.5) / 4 * Math.PI) + ((x * 31 + y * 17) % 13)
    pixels.data.set([value, value, value, 255], (y * 64 + x) * 4)
  }
  pen.putImageData(pixels, 0, 0)
  const map = new CanvasTexture(canvas)
  map.wrapS = map.wrapT = RepeatWrapping
  map.repeat.set(26, 26)
  return map
}

/** Màu da ở cổ trong ảnh da, để đầu trơn liền màu với thân. */
const SKIN = { female: '#e6bba0', male: '#d6a892' } as const

/** Đầu ma-nơ-canh: hình trứng trơn trùm kín mặt, tính từ đỉnh đầu xuống theo chiều cao người (cm). */
function headShape(gender: Gender, height: number) {
  const k = height / (gender === 'female' ? 158 : 169)
  const male = gender === 'male'
  return { center: [0, height - 11.4 * k, (male ? 4.9 : 5.4) * k], radius: [(male ? 8.4 : 7.9) * k, 11.6 * k, (male ? 10.2 : 9.3) * k], chin: height - 20 * k }
}

/** Đầu thuôn dần về cằm: y từ -1 (cằm) tới 1 (đỉnh đầu). */
const slim = (y: number) => 1 - 0.14 * Math.max(0, -y) ** 1.5

/** Vùng đang chạm, để trang hiện nhãn cạnh con trỏ. */
export type Touch = { key: Handle['key']; value: number; x: number; y: number; dragging: boolean }
type Listeners = {
  onTouch: (touch: Touch | null) => void
  onCommit: (key: Handle['key'], value: number) => void
  limits: (key: Handle['key']) => [number, number]
}
type Drag = { handle: Handle; start: number; value: number; x: number; y: number; side: number; meshes: Array<{ attribute: BufferAttribute; from: Float32Array }> }

/** Sân khấu 3D: người mẫu, quần áo, ánh sáng studio. */
export class BodyScene {
  private readonly renderer: WebGLRenderer
  private readonly scene = new Scene()
  private readonly camera = new PerspectiveCamera(26, 1, 0.1, 30)
  private readonly controls: OrbitControls
  private readonly person = new Group()
  private readonly clothes = new Group()
  private readonly loader = new TextureLoader()
  private readonly fabric = weave()
  private readonly resizing: ResizeObserver
  private readonly materials = new Map<string, Material>()
  private shoes: Mesh | null = null
  private frame = 0
  private height = 0
  private handles: Handle[] = []
  private drag: Drag | null = null
  /** Màn cảm ứng: chạm một lần để chọn vùng, kéo từ vùng đã chọn mới chỉnh, để vuốt xoay không làm đổi số đo. */
  private picked: Handle['key'] | null = null
  private readonly glow = { uTouch: { value: new Vector3() }, uGlow: { value: 0 } }

  constructor(private readonly host: HTMLElement, private readonly assets: string, private readonly listeners: Listeners) {
    this.renderer = new WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: false })
    this.renderer.setPixelRatio(Math.min(2, window.devicePixelRatio))
    this.renderer.toneMapping = ACESFilmicToneMapping
    this.renderer.toneMappingExposure = 0.92
    this.renderer.shadowMap.enabled = true
    this.renderer.shadowMap.type = PCFShadowMap
    this.renderer.domElement.style.cssText = 'display:block;width:100%;height:100%;touch-action:none'
    host.append(this.renderer.domElement)

    const studio = new PMREMGenerator(this.renderer)
    this.scene.environment = studio.fromScene(new RoomEnvironment(), 0.04).texture
    this.scene.environmentIntensity = 0.4
    studio.dispose()
    const key = new DirectionalLight('#fff3e4', 2.7)
    key.position.set(1.2, 3.9, 2.3)
    key.target.position.set(0, 0.9, 0)
    key.castShadow = true
    key.shadow.mapSize.set(2048, 2048)
    Object.assign(key.shadow.camera, { left: -1.1, right: 1.1, top: 1.3, bottom: -1.1, near: 1, far: 8 })
    key.shadow.bias = -0.0004
    key.shadow.normalBias = 0.012
    key.shadow.radius = 7
    const rim = new DirectionalLight('#dfe9ff', 1.5)
    rim.position.set(-2.2, 2.4, -2.4)
    const fill = new DirectionalLight('#ffffff', 0.45)
    fill.position.set(-2.5, 1.2, 2.2)
    const floor = new Mesh(new PlaneGeometry(8, 8), new ShadowMaterial({ opacity: 0.16 }))
    floor.rotation.x = -Math.PI / 2
    floor.receiveShadow = true
    this.scene.add(key, key.target, rim, fill, floor, this.person, this.clothes)

    this.controls = new OrbitControls(this.camera, this.renderer.domElement)
    this.controls.enablePan = false
    this.controls.enableDamping = true
    this.controls.minDistance = 1
    this.controls.maxDistance = 6
    this.controls.minPolarAngle = 0.5
    this.controls.maxPolarAngle = Math.PI / 2 + 0.05
    this.frameHeight(160)
    // Bắt trước OrbitControls: chạm vào người thì chỉnh dáng, chạm ra ngoài thì xoay.
    host.addEventListener('pointerdown', this.press, true)
    host.addEventListener('pointermove', this.move, true)
    host.addEventListener('pointerup', this.release, true)
    host.addEventListener('pointercancel', this.release, true)
    host.addEventListener('pointerleave', this.leave)
    this.resizing = new ResizeObserver(() => this.resize())
    this.resizing.observe(host)
    this.resize()
    const tick = () => {
      this.frame = requestAnimationFrame(tick)
      this.controls.update()
      this.renderer.render(this.scene, this.camera)
    }
    tick()
  }

  private resize() {
    const { clientWidth: w, clientHeight: h } = this.host
    if (!w || !h) return
    this.renderer.setSize(w, h, false)
    this.camera.aspect = w / h
    this.camera.updateProjectionMatrix()
  }

  setHandles(handles: Handle[]) {
    this.handles = handles
  }

  /** Điểm trên người hoặc trên vải dưới con trỏ, và vùng số đo của nó. */
  private hit(event: PointerEvent) {
    const box = this.host.getBoundingClientRect()
    const ray = new Raycaster()
    ray.setFromCamera(new Vector2(((event.clientX - box.left) / box.width) * 2 - 1, 1 - ((event.clientY - box.top) / box.height) * 2), this.camera)
    const found = ray.intersectObjects([...this.person.children, ...this.clothes.children].filter(mesh => mesh.visible), false)[0]
    if (!found) return null
    const { x, y, z } = found.point
    const at = handleAt(this.handles, [x / CM, y / CM, z / CM])
    return at && { ...at, point: found.point }
  }

  private tell(event: PointerEvent, key: Handle['key'], value: number) {
    const box = this.host.getBoundingClientRect()
    this.listeners.onTouch({ key, value, x: event.clientX - box.left, y: event.clientY - box.top, dragging: this.drag !== null })
  }

  private readonly leave = () => {
    if (this.drag) return
    this.glow.uGlow.value = 0
    this.listeners.onTouch(null)
  }

  private readonly press = (event: PointerEvent) => {
    if (event.button !== 0 || !event.isPrimary) return
    const found = this.hit(event)
    if (!found) { this.picked = null; this.leave(); return }
    const { handle, spot, point } = found
    const first = event.pointerType === 'touch' && this.picked !== handle.key
    this.picked = handle.key
    this.glow.uTouch.value.copy(point)
    this.glow.uGlow.value = 1
    if (first) { this.tell(event, handle.key, handle.value); return }
    event.stopPropagation()
    this.host.setPointerCapture(event.pointerId)
    // Kéo ra xa trục là to lên, dù đang nắm bên trái hay bên phải, nhìn từ trước hay từ sau.
    const { center } = handle.spots[spot]
    const middle = new Vector3(center[0] * CM, center[1] * CM, center[2] * CM).project(this.camera)
    const attributes = new Set([...this.person.children, ...this.clothes.children].map(mesh => (mesh as Mesh).geometry.getAttribute('position') as BufferAttribute))
    this.drag = {
      handle, start: handle.value, value: handle.value, x: event.clientX, y: event.clientY,
      side: point.clone().project(this.camera).x < middle.x ? -1 : 1,
      meshes: [...attributes].map(attribute => ({ attribute, from: (attribute.array as Float32Array).slice() })),
    }
    this.tell(event, handle.key, handle.value)
  }

  private readonly move = (event: PointerEvent) => {
    const { drag } = this
    if (!drag) {
      if (event.pointerType === 'touch' || event.buttons) return
      const found = this.hit(event)
      this.host.style.cursor = found ? (found.handle.key === 'height' ? 'ns-resize' : 'ew-resize') : 'grab'
      if (!found) { this.leave(); return }
      this.glow.uTouch.value.copy(found.point)
      this.glow.uGlow.value = 0.7
      this.tell(event, found.handle.key, found.handle.value)
      return
    }
    event.stopPropagation()
    const cmPerPixel = (2 * this.camera.position.distanceTo(this.controls.target) * Math.tan((this.camera.fov * Math.PI) / 360)) / this.host.clientHeight / CM
    const tall = drag.handle.key === 'height'
    // Chu vi đổi 2π lần bán kính; lấy một nửa để tay kéo chỉnh được từng cm.
    const change = tall ? (drag.y - event.clientY) * cmPerPixel : (event.clientX - drag.x) * drag.side * cmPerPixel * Math.PI
    const [low, high] = this.listeners.limits(drag.handle.key)
    drag.value = Math.round(Math.max(Math.min(low, drag.start), Math.min(Math.max(high, drag.start), drag.start + change)) * 2) / 2
    for (const { attribute, from } of drag.meshes) {
      pull(from, attribute.array as Float32Array, drag.handle, drag.value / drag.start, CM)
      attribute.needsUpdate = true
    }
    this.tell(event, drag.handle.key, drag.value)
  }

  private readonly release = (event: PointerEvent) => {
    const { drag } = this
    if (!drag) return
    event.stopPropagation()
    this.drag = null
    if (Math.abs(drag.value - drag.start) >= 0.5) {
      // Giữ hình vừa nắn trong lúc chờ dựng lại; lần kéo kế tiếp tính từ số mới.
      drag.handle.value = drag.value
      drag.handle.spots.forEach((spot) => { spot.radius *= drag.value / drag.start })
      this.clothes.children.concat(this.person.children).forEach(mesh => (mesh as Mesh).geometry.computeBoundingSphere())
      this.listeners.onCommit(drag.handle.key, drag.value)
    }
    if (event.pointerType !== 'touch') this.tell(event, drag.handle.key, drag.value)
  }

  /** Thêm quầng sáng quanh chỗ chạm (và chỗ đối xứng bên kia) vào vật liệu có sẵn. */
  private touchable<T extends Material>(material: T) {
    material.onBeforeCompile = (shader) => {
      Object.assign(shader.uniforms, this.glow)
      shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vTouch;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvTouch = position;')
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', '#include <common>\nvarying vec3 vTouch;\nuniform vec3 uTouch;\nuniform float uGlow;')
        .replace('#include <map_fragment>', '#include <map_fragment>\nfloat touchAt = min(distance(vTouch, uTouch), distance(vTouch, vec3(-uTouch.x, uTouch.yz)));\ndiffuseColor.rgb = mix(diffuseColor.rgb, vec3(1.0, 0.3, 0.05), uGlow * 0.7 * (1.0 - smoothstep(0.01, 0.09, touchAt)));')
    }
    return material
  }

  /** Đứng vừa khung theo chiều cao người (cm); cao như cũ thì giữ nguyên góc và độ phóng người dùng đang xem. */
  frameHeight(height: number) {
    if (Math.abs(height - this.height) < 0.5) return
    this.height = height
    const h = height * CM
    this.controls.target.set(0, h * 0.5, 0)
    const direction = this.camera.position.lengthSq() ? this.camera.position.clone().sub(this.controls.target).setY(0.12).normalize() : new Vector3(0, 0.05, 1)
    this.camera.position.copy(this.controls.target).addScaledVector(direction, (h * 0.58) / Math.tan((this.camera.fov * Math.PI) / 360))
  }

  /** Quay người mẫu: 0 là nhìn từ trước, π là từ sau. */
  look(angle: number) {
    const distance = this.camera.position.distanceTo(this.controls.target)
    this.camera.position.set(this.controls.target.x + Math.sin(angle) * distance, this.controls.target.y + distance * 0.05, this.controls.target.z + Math.cos(angle) * distance)
  }

  private texture(name: string) {
    const map = this.loader.load(`${this.assets}/${name}.webp`)
    map.colorSpace = SRGBColorSpace
    map.anisotropy = 8
    return map
  }

  private material(gender: Gender, part: string) {
    const name = `${gender}-${part === 'body' ? 'skin' : part}`
    const known = this.materials.get(name)
    if (known) return known
    const skin = { roughness: 0.52, sheen: 0.35, sheenRoughness: 0.45, sheenColor: new Color('#ff9d80'), specularIntensity: 0.55 }
    const made = part === 'body' ? new MeshPhysicalMaterial({ map: this.texture(name), ...skin })
      : part === 'head' ? new MeshPhysicalMaterial({ color: SKIN[gender], ...skin })
      : new MeshStandardMaterial({ map: this.texture(name), roughness: 0.6 })
    this.touchable(made)
    this.materials.set(name, made)
    return made
  }

  setPerson(body: BodyData, gender: Gender, posed: Float32Array, height: number) {
    this.drag = null
    const head = headShape(gender, height)
    // Thu mặt mũi vào trong hình trứng; phần cổ giữ nguyên.
    const shaped = posed.slice()
    for (const v of new Set(body.parts[0].verts)) {
      const d = head.center.map((c, k) => (posed[v * 3 + k] - c) / head.radius[k])
      const away = Math.hypot(...d)
      const [y, z] = [posed[v * 3 + 1], posed[v * 3 + 2]]
      // Cằm thấp hơn gáy: phía trước thu từ thấp hơn, chuyển dần xuống cổ để không gãy nếp.
      const share = Math.max(ease((y - head.chin + 1) / 3), ease((y - head.chin + 8) / 3) * ease((z - head.center[2] + 2) / 4))
      const fit = 0.9 * slim(d[1] / away)
      if (away > fit) for (let k = 0; k < 3; k += 1) {
        const inside = head.center[k] + (d[k] / away) * (k === 1 ? 0.9 : fit) * head.radius[k]
        shaped[v * 3 + k] += (inside - shaped[v * 3 + k]) * share
      }
    }
    this.person.children.forEach(child => (child as Mesh).geometry.dispose())
    this.person.clear()
    for (const part of body.parts) {
      const positions = new Float32Array(part.verts.length * 3)
      const uvs = new Float32Array(part.verts.length * 2)
      // Pháp tuyến tính trên lưới gốc để đường nối ảnh da không lộ vệt.
      const normals = vertexNormals(shaped, Uint32Array.from(part.index, i => part.verts[i]))
      const spread = new Float32Array(positions.length)
      part.verts.forEach((v, i) => {
        for (let k = 0; k < 3; k += 1) { positions[i * 3 + k] = shaped[v * 3 + k] * CM; spread[i * 3 + k] = normals[v * 3 + k] }
        uvs[i * 2] = part.uvs[i * 2] / 65535
        uvs[i * 2 + 1] = part.uvs[i * 2 + 1] / 65535
      })
      const geometry = new BufferGeometry()
      geometry.setAttribute('position', new BufferAttribute(positions, 3))
      geometry.setAttribute('normal', new BufferAttribute(spread, 3))
      geometry.setAttribute('uv', new BufferAttribute(uvs, 2))
      geometry.setIndex(new BufferAttribute(part.index, 1))
      const mesh = new Mesh(geometry, this.material(gender, part.name))
      mesh.castShadow = mesh.receiveShadow = true
      if (part.name === 'shoes') { this.shoes = mesh; mesh.visible = false }
      this.person.add(mesh)
    }
    const egg = new SphereGeometry(1, 48, 32)
    const at = egg.getAttribute('position')
    for (let i = 0; i < at.count; i += 1) {
      const narrow = slim(at.getY(i))
      at.setXYZ(i, (head.center[0] + at.getX(i) * narrow * head.radius[0]) * CM, (head.center[1] + at.getY(i) * head.radius[1]) * CM, (head.center[2] + at.getZ(i) * narrow * head.radius[2]) * CM)
    }
    egg.computeVertexNormals()
    const headMesh = new Mesh(egg, this.material(gender, 'head'))
    headMesh.castShadow = headMesh.receiveShadow = true
    this.person.add(headMesh)
  }

  showShoes(show: boolean, tint?: string) {
    if (!this.shoes) return
    this.shoes.visible = show
    ;(this.shoes.material as MeshStandardMaterial).color.set(tint ?? '#ffffff')
  }

  clearClothes() {
    this.clothes.children.forEach(child => {
      const mesh = child as Mesh<BufferGeometry, MeshPhysicalMaterial>
      mesh.geometry.dispose()
      mesh.material.map?.dispose()
      mesh.material.dispose()
    })
    this.clothes.clear()
  }

  addCloth(cloth: ClothMesh, front: HTMLCanvasElement, back: HTMLCanvasElement, look: { roughness: number; sheen: number }) {
    const positions = new BufferAttribute(cloth.positions.map(value => value * CM), 3)
    const normals = new BufferAttribute(cloth.normals, 3)
    for (const [canvas, index] of [[front, cloth.index.slice(0, cloth.frontCount)], [back, cloth.index.slice(cloth.frontCount)]] as const) {
      const uvs = new Float32Array(cloth.uvs.length)
      for (let i = 0; i < uvs.length; i += 2) { uvs[i] = cloth.uvs[i] / canvas.width; uvs[i + 1] = 1 - cloth.uvs[i + 1] / canvas.height }
      const geometry = new BufferGeometry()
      geometry.setAttribute('position', positions)
      geometry.setAttribute('normal', normals)
      geometry.setAttribute('uv', new BufferAttribute(uvs, 2))
      geometry.setIndex(new BufferAttribute(index, 1))
      const map: Texture = new CanvasTexture(canvas)
      map.colorSpace = SRGBColorSpace
      map.anisotropy = 8
      const material = this.touchable(new MeshPhysicalMaterial({ map, side: DoubleSide, roughness: look.roughness, sheen: look.sheen, sheenRoughness: 0.6, sheenColor: new Color('#ffffff').multiplyScalar(0.25), bumpMap: this.fabric, bumpScale: 0.35 }))
      const mesh = new Mesh(geometry, material)
      mesh.castShadow = mesh.receiveShadow = true
      this.clothes.add(mesh)
    }
  }

  dispose() {
    cancelAnimationFrame(this.frame)
    this.host.removeEventListener('pointerdown', this.press, true)
    this.host.removeEventListener('pointermove', this.move, true)
    this.host.removeEventListener('pointerup', this.release, true)
    this.host.removeEventListener('pointercancel', this.release, true)
    this.host.removeEventListener('pointerleave', this.leave)
    this.resizing.disconnect()
    this.controls.dispose()
    this.clearClothes()
    this.person.children.forEach(child => (child as Mesh).geometry.dispose())
    this.materials.forEach(material => { (material as MeshStandardMaterial).map?.dispose(); material.dispose() })
    this.fabric.dispose()
    this.renderer.dispose()
    this.renderer.domElement.remove()
  }
}
