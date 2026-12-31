import { Check, Layers2, LoaderCircle, Plus, Rotate3d, Undo2 } from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { t } from '../../i18n'
import { readStoredValue, storageKeys, writeStoredValue } from '../../services/local-storage-keys'
import { thumbnailUrl } from '../../services/image-url'
import { useFittingRoomStore } from '../../store/useFittingRoomStore'
import type { Garment, GarmentCategory } from '../../types/fitting-room'
import { loadBody, loadHead, type BodyData, type Gender, type HeadData, type MeasureKey, type Measurements } from './body-model'
import { BodyScene, type Touch } from './body-scene'
import type { BodyReply, BodyRequest } from './body-worker'
import type { ClothMesh, DressItem } from './dress'
import { alignBack, averageColor, bleed, guessBack, pixelsOf, readPhoto } from './garment-photo'
import { bodyHandles } from './sculpt'

const ASSETS = '/body3d'

type Field = { key: MeasureKey; label: string; unit: 'cm' | 'kg'; min: number; max: number }
const MAIN_FIELDS: Field[] = [
  { key: 'height', label: t('Chiều cao'), unit: 'cm', min: 135, max: 205 },
  { key: 'weight', label: t('Cân nặng'), unit: 'kg', min: 32, max: 150 },
  { key: 'chest', label: t('Vòng ngực'), unit: 'cm', min: 68, max: 135 },
  { key: 'waist', label: t('Vòng eo'), unit: 'cm', min: 50, max: 130 },
  { key: 'hips', label: t('Vòng mông'), unit: 'cm', min: 72, max: 140 },
]
const MORE_FIELDS: Field[] = [
  { key: 'shoulder', label: t('Rộng vai'), unit: 'cm', min: 30, max: 56 },
  { key: 'neck', label: t('Vòng cổ'), unit: 'cm', min: 26, max: 50 },
  { key: 'upperArm', label: t('Vòng bắp tay'), unit: 'cm', min: 18, max: 50 },
  { key: 'armLength', label: t('Dài tay'), unit: 'cm', min: 38, max: 70 },
  { key: 'thigh', label: t('Vòng đùi'), unit: 'cm', min: 38, max: 85 },
  { key: 'calf', label: t('Vòng bắp chân'), unit: 'cm', min: 26, max: 55 },
  { key: 'inseam', label: t('Dài chân (từ đũng)'), unit: 'cm', min: 58, max: 100 },
]
const ALL_FIELDS = [...MAIN_FIELDS, ...MORE_FIELDS]

type Form = { gender: Gender; values: Partial<Record<MeasureKey, string>> }

function readForm(userId: string): Form {
  try {
    const saved = JSON.parse(readStoredValue(storageKeys.bodyMeasurements(userId)) ?? '') as Form
    if (saved.gender === 'female' || saved.gender === 'male') return { gender: saved.gender, values: saved.values ?? {} }
  } catch {
    // Chưa lưu lần nào hoặc dữ liệu hỏng: bắt đầu với ô trống.
  }
  return { gender: 'female', values: {} }
}

const parse = (text: string | undefined) => (text?.trim() ? Number(text.replace(',', '.')) : undefined)
const invalid = (field: Field, text: string | undefined) => {
  const value = parse(text)
  return value !== undefined && !(value >= field.min && value <= field.max)
}

function toMeasurements(form: Form): Measurements {
  const result: Measurements = { gender: form.gender }
  for (const field of ALL_FIELDS) {
    const value = parse(form.values[field.key])
    if (value !== undefined && !invalid(field, form.values[field.key])) result[field.key] = value
  }
  return result
}

type Outfit = Record<Exclude<GarmentCategory, 'accessories'>, string | null>

type Photo = { front: HTMLCanvasElement; back: HTMLCanvasElement | null }
/** Lấy ảnh qua chính máy chủ Fitsy, vì ảnh ở kho lưu trữ khác tên miền không cho đọc điểm ảnh. */
const sameOrigin = (url: string) => (url.startsWith('/uploads/') ? `${url}${url.includes('?') ? '&' : '?'}proxy=1` : url)

async function loadPhoto(garment: Garment): Promise<Photo> {
  const front = await readPhoto(sameOrigin(garment.frontProcessedUrl))
  const back = garment.backProcessedUrl ? await readPhoto(sameOrigin(garment.backProcessedUrl)).catch(() => null) : null
  return { front, back }
}

type Look = Extract<BodyReply, { ok: true }>

export function Body3dPage({ userId, onChooseGarments }: { userId: string; onChooseGarments: () => void }) {
  const garments = useFittingRoomStore((state) => state.garments)
  const isLoading = useFittingRoomStore((state) => state.isLoadingGarments)
  // Bộ đang mặc trên mô hình tách khỏi bộ ở Phòng thử: mặc ở đây không gọi AI nên không theo giới hạn món của gói.
  // Lúc mở trang người mẫu chưa mặc gì.
  const [outfit, setOutfit] = useState<Outfit>({ tops: null, outerwear: null, bottoms: null, onepiece: null, shoes: null })
  const wear = (category: keyof Outfit, id: string) => setOutfit((now) => {
    if (now[category] === id) return { ...now, [category]: null }
    if (category === 'onepiece') return { ...now, onepiece: id, tops: null, bottoms: null }
    return { ...now, [category]: id, onepiece: category === 'tops' || category === 'bottoms' ? null : now.onepiece }
  })
  const [form, setForm] = useState(() => readForm(userId))
  const [settled, setSettled] = useState(form)
  const [measured, setMeasured] = useState<Record<string, number> | null>(null)
  const [busy, setBusy] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [failed, setFailed] = useState<string[]>([])
  const [fromBack, setFromBack] = useState(false)
  const [glass, setGlass] = useState(false)
  const [touch, setTouch] = useState<Touch | null>(null)
  // Các bộ số đo trước mỗi lần kéo trên mô hình, để hoàn tác.
  const [past, setPast] = useState<Form[]>([])
  const latestForm = useRef(form)
  latestForm.current = form
  const stage = useRef<HTMLDivElement>(null)
  const scene = useRef<BodyScene | null>(null)
  const submit = useRef<(request: BodyRequest) => Promise<BodyReply>>(null!)
  const job = useRef(0)
  const photos = useRef(new Map<string, Promise<Photo>>())
  const bodies = useRef(new Map<Gender, Promise<[BodyData, HeadData]>>())

  const wearable = useMemo(() => garments.filter((garment): garment is Garment & { category: keyof Outfit } => garment.category !== 'accessories'), [garments])
  const wornIds = [outfit.bottoms, outfit.onepiece, outfit.tops, outfit.outerwear, outfit.shoes].filter((id): id is string => id !== null)
  const wornKey = wornIds.join(',')

  // Sân khấu 3D và luồng tính toán sống cùng trang.
  useEffect(() => {
    if (!stage.current) return
    try {
      scene.current = new BodyScene(stage.current, ASSETS, {
        onTouch: setTouch,
        onCommit: (key, value) => {
          const before = latestForm.current
          setPast((list) => [...list.slice(-19), before])
          setForm({ ...before, values: { ...before.values, [key]: String(value) } })
        },
        limits: (key) => { const field = ALL_FIELDS.find((item) => item.key === key)!; return [field.min, field.max] },
      })
    } catch {
      setError(t('Trình duyệt này không hiển thị được 3D.'))
      setBusy(false)
      return
    }
    const thread = new Worker(new URL('./body-worker.ts', import.meta.url), { type: 'module' })
    // Mỗi lần chỉ tính một yêu cầu; yêu cầu mới đè lên yêu cầu còn đang chờ.
    let waiting: { request: BodyRequest; done: (reply: BodyReply) => void } | null = null
    let running: ((reply: BodyReply) => void) | null = null
    const send = () => {
      const next = waiting
      if (!next || running) return
      waiting = null
      running = next.done
      thread.postMessage(next.request)
    }
    const finish = (reply: BodyReply) => {
      const done = running
      running = null
      done?.(reply)
      send()
    }
    thread.onmessage = ({ data }: MessageEvent<BodyReply>) => finish(data)
    thread.onerror = () => finish({ job: job.current, ok: false, message: '' })
    submit.current = (request) => new Promise((done) => { waiting = { request, done }; send() })
    return () => {
      thread.terminate()
      scene.current?.dispose()
      scene.current = null
    }
  }, [])

  // Đang gõ thì chờ ngừng tay rồi mới dựng lại.
  useEffect(() => {
    const timer = setTimeout(() => {
      setSettled(form)
      writeStoredValue(storageKeys.bodyMeasurements(userId), JSON.stringify(form))
    }, 500)
    return () => clearTimeout(timer)
  }, [form, userId])

  useEffect(() => {
    if (!scene.current || isLoading) return
    const id = job.current + 1
    job.current = id
    const current = () => job.current === id && scene.current !== null
    const measurements = toMeasurements(settled)
    const worn = wornKey.split(',').map((key) => garments.find((garment) => garment.id === key)).filter((garment): garment is Garment => garment !== undefined)
    setBusy(true)
    setError(null)

    const run = async () => {
      if (!bodies.current.has(settled.gender)) bodies.current.set(settled.gender, Promise.all([loadBody(`${ASSETS}/${settled.gender}.bin`), loadHead(`${ASSETS}/${settled.gender}-head.bin`)]))
      const [body, head] = await bodies.current.get(settled.gender)!
      const unread: string[] = []
      const loaded = new Map<string, Photo>()
      await Promise.all(worn.map(async (garment) => {
        if (!photos.current.has(garment.id)) photos.current.set(garment.id, loadPhoto(garment))
        try {
          loaded.set(garment.id, await photos.current.get(garment.id)!)
        } catch {
          photos.current.delete(garment.id)
          unread.push(garment.id)
        }
      }))
      if (!current()) return
      const items = worn.flatMap((garment): DressItem[] => {
        const photo = loaded.get(garment.id)
        if (!photo || garment.category === 'shoes' || garment.category === 'accessories') return []
        return [{ id: garment.id, info: { category: garment.category, itemType: garment.attributes?.itemType, tags: garment.attributes?.tags }, image: pixelsOf(photo.front) }]
      })
      const reply = await submit.current({ job: id, assets: ASSETS, measurements, items })
      if (!current()) return
      if (!reply.ok) throw new Error(reply.message)
      show(body, head, settled.gender, reply, worn, loaded)
      setMeasured(reply.measured)
      setFailed([...unread, ...reply.failed])
      setBusy(false)
    }
    const show = (body: BodyData, head: HeadData, gender: Gender, look: Look, items: Garment[], loaded: Map<string, Photo>) => {
      const view = scene.current!
      view.setPerson(body, head, gender, look.posed)
      view.setHandles(bodyHandles(body, look.posed, look.measured))
      view.frameHeight(look.measured.height)
      view.clearClothes()
      look.meshes.forEach((cloth: ClothMesh) => {
        const photo = loaded.get(cloth.id)!
        const garment = items.find((item) => item.id === cloth.id)
        const tags = garment?.attributes?.tags ?? []
        const shiny = tags.includes('leather') ? { roughness: 0.42, sheen: 0 } : tags.includes('silk') ? { roughness: 0.45, sheen: 0.8 } : { roughness: 0.86, sheen: 0.4 }
        view.addCloth(cloth, bleed(photo.front), photo.back ? alignBack(photo.front, photo.back) : guessBack(photo.front, cloth), shiny)
      })
      const shoes = items.find((item) => item.category === 'shoes')
      const shoePhoto = shoes && loaded.get(shoes.id)
      view.showShoes(Boolean(shoePhoto), shoePhoto && averageColor(pixelsOf(shoePhoto.front)))
    }
    run().catch(() => {
      if (!current()) return
      bodies.current.delete(settled.gender)
      setError(t('Chưa dựng được mô hình 3D. Vui lòng thử lại.'))
      setBusy(false)
    })
    // garments chỉ đổi khi tủ đồ đổi; wornKey thay cho mảng món đang mặc.
  }, [settled, wornKey, garments, isLoading])

  const setValue = (key: MeasureKey, value: string) => setForm((now) => ({ ...now, values: { ...now.values, [key]: value } }))
  const renderField = (field: Field) => {
    const text = form.values[field.key] ?? ''
    const wrong = invalid(field, text)
    const real = measured?.[field.key]
    const typed = parse(text)
    // Các số đo nhập vào có thể mâu thuẫn nhau; nói rõ mô hình đang là bao nhiêu thay vì im lặng.
    const off = !busy && !wrong && real !== undefined && typed !== undefined && Math.abs(real - typed) > 1.5
    return (
      <label key={field.key} className="block">
        <span className="text-xs font-semibold text-ink/75">{field.label}</span>
        <span className={'mt-1 flex min-h-[44px] items-center rounded-2xl border bg-white px-3 focus-within:ring-2 focus-within:ring-sage-500 dark:bg-white/[0.06] ' + (wrong ? 'border-red-500' : 'border-black/[0.13] dark:border-white/15')}>
          <input
            type="text"
            inputMode="decimal"
            value={text}
            placeholder={real === undefined ? '' : String(Math.round(real))}
            onChange={(event) => setValue(field.key, event.target.value.replace(/[^\d.,]/g, '').slice(0, 5))}
            aria-invalid={wrong}
            className="w-full min-w-0 border-0 bg-transparent p-0 text-sm font-bold text-ink outline-none placeholder:font-medium placeholder:text-ink/40 focus:ring-0"
          />
          <span className="pl-1 text-xs text-ink/60">{field.unit}</span>
        </span>
        {wrong && <span className="mt-1 block text-[11px] text-red-700">{t('Từ {0} đến {1}', field.min, field.max)}</span>}
        {off && <span className="mt-1 block text-[11px] text-amber-800 dark:text-amber-300">{t('Mô hình: {0}', Math.round(real))}</span>}
      </label>
    )
  }

  return (
    <main className="mx-auto w-full max-w-[1500px] px-3 py-4 sm:px-6 lg:px-8 lg:py-5">
      <h2 className="sr-only">{t('Mô hình 3D')}</h2>
      <div className="flex flex-col gap-4 lg:grid lg:h-[calc(100dvh-109px)] lg:min-h-[520px] lg:grid-cols-[minmax(360px,2fr)_minmax(0,3fr)]">
        <section aria-label={t('Mô hình 3D')} className="relative h-[68dvh] overflow-hidden rounded-[28px] border border-black/[0.08] bg-[linear-gradient(#ece9e4,#cfcbc4)] dark:border-white/10 dark:bg-[linear-gradient(#3a3b40,#1d1e22)] lg:order-2 lg:h-full">
          <div ref={stage} className="absolute inset-0" role="img" aria-label={t('Người mẫu 3D theo số đo của bạn')} />
          {touch && (
            <p aria-hidden="true" className="pointer-events-none absolute z-10 -translate-y-full whitespace-nowrap rounded-full bg-ink px-3 py-1.5 text-xs font-bold text-canvas shadow-md" style={{ left: Math.max(8, touch.x + 14), top: Math.max(36, touch.y - 10) }}>
              {ALL_FIELDS.find((field) => field.key === touch.key)!.label} {touch.dragging ? touch.value : Math.round(touch.value)} cm
            </p>
          )}
          <p className="pointer-events-none absolute bottom-4 left-4 max-w-[46%] text-[11px] leading-4 text-black/60 dark:text-white/70">{t('Kéo trên người để chỉnh số đo, kéo ra ngoài nền để xoay.')}</p>
          {past.length > 0 && (
            <button
              type="button"
              onClick={() => { setForm(past[past.length - 1]); setPast(past.slice(0, -1)) }}
              className="absolute right-4 top-4 inline-flex min-h-[44px] items-center gap-2 rounded-full bg-panel/90 px-4 text-xs font-bold text-ink shadow-md transition hover:bg-panel focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sage-500"
            >
              <Undo2 size={16} aria-hidden="true" />{t('Hoàn tác')}
            </button>
          )}
          {busy && (
            <p role="status" className="absolute left-4 top-4 inline-flex items-center gap-2 rounded-full bg-panel/90 px-3.5 py-2 text-xs font-semibold text-ink shadow-md">
              <LoaderCircle size={14} className="animate-spin" aria-hidden="true" />{t('Đang dựng mô hình…')}
            </p>
          )}
          <button
            type="button"
            aria-pressed={glass}
            onClick={() => { scene.current?.setGlass(!glass); setGlass(!glass) }}
            className={'absolute bottom-[68px] right-4 inline-flex min-h-[44px] items-center gap-2 rounded-full px-4 text-xs font-bold shadow-md transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sage-500 ' + (glass ? 'bg-ink text-canvas' : 'bg-panel/90 text-ink hover:bg-panel')}
          >
            <Layers2 size={16} aria-hidden="true" />{t('Trong suốt')}
          </button>
          <button
            type="button"
            onClick={() => { scene.current?.look(fromBack ? 0 : Math.PI); setFromBack(!fromBack) }}
            className="absolute bottom-4 right-4 inline-flex min-h-[44px] items-center gap-2 rounded-full bg-panel/90 px-4 text-xs font-bold text-ink shadow-md transition hover:bg-panel focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sage-500"
          >
            <Rotate3d size={16} aria-hidden="true" />{fromBack ? t('Mặt trước') : t('Mặt sau')}
          </button>
        </section>

        <section className="rounded-[28px] border border-black/[0.08] bg-panel p-4 shadow-[0_16px_40px_rgba(23,33,29,0.1)] dark:border-white/10 lg:order-1 lg:min-h-0 lg:overflow-y-auto">
          {error && <p role="alert" className="mb-3 rounded-xl bg-red-50 px-3 py-2 text-xs text-red-700">{error}</p>}
          <div className="flex items-center justify-between gap-3">
            <h3 className="text-sm font-bold text-ink">{t('Số đo của bạn')}</h3>
            <div role="group" aria-label={t('Dáng người')} className="grid grid-cols-2 rounded-full border border-black/[0.13] p-0.5 dark:border-white/15">
              {([['female', t('Nữ')], ['male', t('Nam')]] as const).map(([gender, label]) => (
                <button
                  key={gender}
                  type="button"
                  aria-pressed={form.gender === gender}
                  onClick={() => setForm((now) => ({ ...now, gender }))}
                  className={'min-h-9 rounded-full px-4 text-xs font-bold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sage-500 ' + (form.gender === gender ? 'bg-ink text-canvas' : 'text-ink/65 hover:text-ink')}
                >{label}</button>
              ))}
            </div>
          </div>
          <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-3">{MAIN_FIELDS.map(renderField)}</div>
          <details open className="mt-3">
            <summary className="cursor-pointer py-2 text-xs font-bold text-ink/75 hover:text-ink">{t('Thêm số đo')}</summary>
            <div className="mt-1 grid grid-cols-2 gap-3 sm:grid-cols-3">{MORE_FIELDS.map(renderField)}</div>
          </details>
          <p className="mt-2 text-[11px] leading-4 text-ink/60">{t('Ô để trống được ước tính theo các số còn lại. Số đo chỉ lưu trên trình duyệt này.')}</p>

          <h3 className="mb-2.5 mt-5 text-sm font-bold text-ink">{t('Chọn đồ để mặc')}</h3>
          <div className="grid grid-cols-3 gap-2.5 sm:grid-cols-[repeat(auto-fill,minmax(96px,1fr))]">
            {wearable.map((garment) => {
              const worn = wornIds.includes(garment.id)
              return (
                <button
                  key={garment.id}
                  type="button"
                  aria-pressed={worn}
                  title={garment.name}
                  onClick={() => wear(garment.category, garment.id)}
                  className={'relative aspect-[4/5] w-full overflow-hidden rounded-2xl border-2 bg-white transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sage-500 dark:bg-white/[0.06] ' + (worn ? 'border-ink' : 'border-black/10 hover:border-black/30 dark:border-white/10')}
                >
                  <img src={thumbnailUrl(garment.frontProcessedUrl, 320)} alt={garment.name} loading="lazy" decoding="async" className="size-full object-contain p-1.5" />
                  {worn && <span className="absolute right-1 top-1 grid size-6 place-items-center rounded-full bg-ink text-canvas"><Check size={13} aria-hidden="true" /></span>}
                  {worn && failed.includes(garment.id) && <span className="absolute inset-x-0 bottom-0 bg-amber-50 px-1 py-1 text-[10px] font-semibold leading-3 text-amber-900">{t('Ảnh này chưa mặc được')}</span>}
                </button>
              )
            })}
            <button
              type="button"
              onClick={onChooseGarments}
              aria-label={t('Thêm món')}
              title={t('Thêm món')}
              className="grid aspect-[4/5] w-full place-items-center rounded-2xl border-2 border-dashed border-black/15 text-ink/60 transition hover:border-black/35 hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sage-500 dark:border-white/20"
            >
              <Plus size={24} aria-hidden="true" />
            </button>
          </div>
        </section>
      </div>
    </main>
  )
}
