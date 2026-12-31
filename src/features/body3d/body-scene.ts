import {
  AdditiveBlending, BufferAttribute, BufferGeometry, CanvasTexture, Color, CustomBlending, DirectionalLight, DoubleSide, Group, LoadingManager, Mesh, MeshBasicMaterial, MeshPhysicalMaterial, MeshStandardMaterial, NeutralToneMapping, OneFactor,
  PCFShadowMap, PerspectiveCamera, PlaneGeometry, PMREMGenerator, Raycaster, RepeatWrapping, Scene, ShaderChunk, ShadowMaterial, SRGBColorSpace, Texture, TextureLoader, Vector2, Vector3, WebGLRenderer, ZeroFactor, type Material,
} from 'three'
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js'
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js'
import { fitHead, type BodyData, type Gender, type HeadData } from './body-model'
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

/** Lỗ chân lông và nếp da li ti cho phần thân, lặp lại theo ô. */
function pores() {
  const size = 256
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = size
  const pen = canvas.getContext('2d')!
  pen.fillStyle = '#909090'
  pen.fillRect(0, 0, size, size)
  let seed = 7
  const random = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647 }
  for (let i = 0; i < 2600; i += 1) {
    const [x, y, r] = [random() * size, random() * size, 0.7 + random() * 1.5]
    pen.fillStyle = random() < 0.6 ? 'rgba(40,40,40,0.22)' : 'rgba(255,255,255,0.14)'
    for (const dx of [-size, 0, size]) for (const dy of [-size, 0, size]) { pen.beginPath(); pen.arc(x + dx, y + dy, r, 0, Math.PI * 2); pen.fill() }
  }
  const map = new CanvasTexture(canvas)
  map.wrapS = map.wrapT = RepeatWrapping
  map.repeat.set(34, 34)
  return map
}

const DIFFUSE = 'reflectedLight.directDiffuse += irradiance * diffuseBRDF * ( 1.0 - F );'
/** Da người: ánh sáng ngấm qua lớp da nên ranh giới sáng tối mềm và ửng đỏ, không gắt như nhựa. */
const SKIN_LIGHT = ShaderChunk.lights_physical_pars_fragment.replace(DIFFUSE, `
  vec3 soak = vec3( 0.34, 0.14, 0.08 ) * smoothstep( 0.02, 0.16, material.diffuseColor.r );
  vec3 softNL = saturate( ( dot( geometryNormal, directLight.direction ) + soak ) / ( 1.0 + soak ) );
  reflectedLight.directDiffuse += softNL * directLight.color * diffuseBRDF * ( 1.0 - F );`)
/** Tóc: vệt sáng chạy ngang sợi (hai lớp, lớp dưới lệch và ngả nâu). */
const HAIR_LIGHT = ShaderChunk.lights_physical_pars_fragment.replace(DIFFUSE, `
  vec3 strand = normalize( cross( geometryNormal, normalize( cross( hairDirection, geometryNormal ) ) ) );
  vec3 between = normalize( directLight.direction + geometryViewDir );
  float lit = saturate( dot( geometryNormal, directLight.direction ) * 0.7 + 0.3 );
  float first = pow( max( 0.0, 1.0 - pow2( dot( normalize( strand + geometryNormal * 0.10 ), between ) ) ), 90.0 );
  float second = pow( max( 0.0, 1.0 - pow2( dot( normalize( strand - geometryNormal * 0.14 ), between ) ) ), 22.0 );
  reflectedLight.directSpecular += lit * hairGloss * directLight.color * ( first * 0.05 + second * material.diffuseColor * 0.6 );
  reflectedLight.directDiffuse += lit * directLight.color * diffuseBRDF;`)

/** Sợi tóc, lông mi: mép sợi mờ dần theo độ phủ điểm ảnh, không cần sắp thứ tự vẽ. Kênh trong suốt cộng dồn để nền trang không lọt qua tóc. */
const STRANDS = { side: DoubleSide, alphaToCoverage: true, blending: CustomBlending, blendSrc: OneFactor, blendDst: ZeroFactor, blendSrcAlpha: OneFactor, blendDstAlpha: OneFactor } as const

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
  private readonly lights = new Group()
  /** Chờ đủ ảnh da, tóc rồi mới hiện người, để không thấy mặt trắng hay lọn tóc vuông trong lúc tải. */
  private readonly loader = new TextureLoader(new LoadingManager(() => this.reveal(true)))
  private readonly fabric = weave()
  private readonly pores = pores()
  private readonly hair: Texture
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
    // Giữ đúng màu da và màu vải, chỉ nén vùng quá sáng.
    this.renderer.toneMapping = NeutralToneMapping
    this.renderer.toneMappingExposure = 0.98
    this.renderer.shadowMap.enabled = true
    this.renderer.shadowMap.type = PCFShadowMap
    this.renderer.domElement.style.cssText = 'display:block;width:100%;height:100%;touch-action:none'
    host.append(this.renderer.domElement)
    this.hair = this.texture('hair')

    const studio = new PMREMGenerator(this.renderer)
    this.scene.environment = studio.fromScene(new RoomEnvironment(), 0.04).texture
    this.scene.environmentIntensity = 0.55
    studio.dispose()
    const key = new DirectionalLight('#fff5ea', 2.05)
    key.position.set(1.2, 3.9, 2.3)
    key.target.position.set(0, 0.9, 0)
    key.castShadow = true
    key.shadow.mapSize.set(2048, 2048)
    Object.assign(key.shadow.camera, { left: -1.1, right: 1.1, top: 1.3, bottom: -1.1, near: 1, far: 8 })
    key.shadow.bias = -0.0004
    key.shadow.normalBias = 0.012
    key.shadow.radius = 7
    const rim = new DirectionalLight('#e6edff', 1.3)
    rim.position.set(-2.2, 2.4, -2.4)
    const fill = new DirectionalLight('#ffffff', 0.5)
    fill.position.set(-2.5, 1.2, 2.2)
    const floor = new Mesh(new PlaneGeometry(8, 8), new ShadowMaterial({ opacity: 0.16 }))
    floor.rotation.x = -Math.PI / 2
    floor.receiveShadow = true
    // Đèn xoay theo góc nhìn, để xem lưng cũng sáng rõ như xem mặt trước.
    this.lights.add(key, key.target, rim, fill)
    this.scene.add(this.lights, floor, this.person, this.clothes)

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
      this.lights.rotation.y = this.controls.getAzimuthalAngle()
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

  private reveal(ready: boolean) {
    this.person.visible = this.clothes.visible = ready
  }

  /** Thêm quầng sáng quanh chỗ chạm (và chỗ đối xứng bên kia) vào vật liệu có sẵn; `light` thay cách vật liệu bắt sáng. */
  private touchable<T extends Material>(material: T, light?: string) {
    material.onBeforeCompile = (shader) => {
      Object.assign(shader.uniforms, this.glow)
      shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vTouch;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvTouch = position;')
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', '#include <common>\nvarying vec3 vTouch;\nuniform vec3 uTouch;\nuniform float uGlow;')
        .replace('#include <map_fragment>', '#include <map_fragment>\nfloat touchAt = min(distance(vTouch, uTouch), distance(vTouch, vec3(-uTouch.x, uTouch.yz)));\ndiffuseColor.rgb = mix(diffuseColor.rgb, vec3(1.0, 0.3, 0.05), uGlow * 0.7 * (1.0 - smoothstep(0.01, 0.09, touchAt)));')
      if (!light) return
      shader.fragmentShader = shader.fragmentShader.replace('#include <lights_physical_pars_fragment>', () => light)
        // Chân tóc vẽ trong ảnh da thì không bóng như da.
        .replace('#include <lights_physical_fragment>', '#include <lights_physical_fragment>\nmaterial.specularColor *= smoothstep( 0.01, 0.16, material.diffuseColor.r );\nmaterial.specularF90 *= smoothstep( 0.01, 0.16, material.diffuseColor.r );\n#ifdef USE_SHEEN\nmaterial.sheenColor *= smoothstep( 0.02, 0.16, material.diffuseColor.r );\n#endif')
      if (light !== HAIR_LIGHT) return
      // Hướng sợi tóc lấy từ ảnh: trục dọc của ảnh sợi chạy từ chân tới ngọn.
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', '#include <common>\nvec3 hairDirection;\nfloat hairGloss;')
        // Vệt sáng tắt dần ở hai đầu lọn tóc và đậm nhạt theo từng sợi.
        .replace('#include <map_fragment>', '#include <map_fragment>\nhairGloss = smoothstep( 0.0, 0.3, vMapUv.y ) * ( 1.0 - smoothstep( 0.6, 1.0, vMapUv.y ) ) * smoothstep( 0.15, 0.85, sampledDiffuseColor.r ) * 1.6;')
        .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\nhairDirection = normalize( dFdx( vViewPosition ) * dFdy( vMapUv.x ) - dFdy( vViewPosition ) * dFdx( vMapUv.x ) + vec3( 1e-6 ) );')
    }
    material.customProgramCacheKey = () => (light === SKIN_LIGHT ? 'skin' : light === HAIR_LIGHT ? 'hair' : 'plain')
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

  private texture(name: string, color = true) {
    this.reveal(false)
    const map = this.loader.load(`${this.assets}/${name}.webp`)
    if (color) map.colorSpace = SRGBColorSpace
    map.anisotropy = 8
    return map
  }

  private make(gender: Gender, part: string): Material {
    const skin = { roughness: 0.5, specularIntensity: 0.6, sheen: 0.25, sheenRoughness: 0.5, sheenColor: new Color('#c98a72') }
    switch (part) {
      case 'body': return this.touchable(new MeshPhysicalMaterial({ map: this.texture(`${gender}-skin`), bumpMap: this.pores, bumpScale: 0.5, ...skin }), SKIN_LIGHT)
      // Đầu phủ lên cổ của thân một đoạn nên được vẽ đè ở chỗ chồng nhau.
      case 'face': return this.touchable(new MeshPhysicalMaterial({ map: this.texture(`${gender}-face`), normalMap: this.texture(`${gender}-face-n`, false), polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2, ...skin }), SKIN_LIGHT)
      case 'eyes': return new MeshPhysicalMaterial({ map: this.texture(`${gender}-eye`), roughness: 0.35, specularIntensity: 0.4 })
      // Giác mạc trong suốt: chỉ cộng thêm ánh phản chiếu.
      case 'cornea': return new MeshPhysicalMaterial({ color: '#000000', roughness: 0.04, transparent: true, blending: AdditiveBlending, depthWrite: false })
      case 'lashes': return new MeshBasicMaterial({ map: this.hair, color: '#120c09', ...STRANDS })
      case 'shoes': return this.touchable(new MeshStandardMaterial({ map: this.texture(`${gender}-shoes`), roughness: 0.6 }))
      default: return this.touchable(new MeshPhysicalMaterial({ map: this.hair, color: gender === 'female' ? '#30231d' : '#1d1714', roughness: 0.8, specularIntensity: 0.08, ...STRANDS }), HAIR_LIGHT)
    }
  }

  private material(gender: Gender, part: string) {
    const name = `${gender}-${part}`
    const made = this.materials.get(name) ?? this.make(gender, part)
    this.materials.set(name, made)
    return made
  }

  setPerson(body: BodyData, head: HeadData, gender: Gender, posed: Float32Array) {
    this.drag = null
    this.person.children.forEach(child => (child as Mesh).geometry.dispose())
    this.person.clear()
    for (const part of body.parts) {
      const positions = new Float32Array(part.verts.length * 3)
      // Pháp tuyến tính trên lưới gốc để đường nối ảnh da không lộ vệt.
      const normals = vertexNormals(posed, Uint32Array.from(part.index, i => part.verts[i]))
      const spread = new Float32Array(positions.length)
      part.verts.forEach((v, i) => { for (let k = 0; k < 3; k += 1) { positions[i * 3 + k] = posed[v * 3 + k]; spread[i * 3 + k] = normals[v * 3 + k] } })
      const index = part.name === 'body' ? part.index.filter((_, i) => !head.hidden.has(Math.floor(i / 3))) : part.index
      const mesh = this.addPart(gender, part.name, positions, spread, part.uvs, index)
      if (part.name === 'shoes') { this.shoes = mesh; mesh.visible = false }
    }
    for (const { part, positions, normals } of fitHead(body, head, posed)) {
      const mesh = this.addPart(gender, part.name, positions, normals, part.uvs, part.index)
      if (part.name === 'cornea' || part.name === 'lashes') mesh.castShadow = false
    }
  }

  /** `positions` tính bằng cm. */
  private addPart(gender: Gender, name: string, positions: Float32Array, normals: Float32Array, uvs: Uint16Array, index: Uint16Array) {
    const geometry = new BufferGeometry()
    geometry.setAttribute('position', new BufferAttribute(positions.map(value => value * CM), 3))
    geometry.setAttribute('normal', new BufferAttribute(normals, 3))
    geometry.setAttribute('uv', new BufferAttribute(uvs, 2, true))
    geometry.setIndex(new BufferAttribute(index, 1))
    const mesh = new Mesh(geometry, this.material(gender, name))
    mesh.castShadow = mesh.receiveShadow = true
    this.person.add(mesh)
    return mesh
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
    for (const map of [this.fabric, this.pores, this.hair]) map.dispose()
    this.renderer.dispose()
    this.renderer.domElement.remove()
  }
}
