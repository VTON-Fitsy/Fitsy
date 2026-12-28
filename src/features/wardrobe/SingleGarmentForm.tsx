import { GarmentCatalogFields } from './GarmentCatalogFields'
import { garmentTypeFor, type GarmentTypeId, type GarmentTagId } from '../../shared/wardrobe/garment-catalog'
import { LoaderCircle } from 'lucide-react'
import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react'
import { normalizeBlob, type Category } from '../../lib/garment-normalizer'
import { createPortal } from 'react-dom'
import { useObjectUrl } from '../../shared/hooks/useObjectUrl'
import { removeImageBackground, validateGarmentImage } from '../../services/background-removal'
import { ExtractReadInterrupted, garmentApi, type AiExtractResponse } from '../../services/garment-api'
import { extractPhotoCopy, intakeCopy } from '../../shared/wardrobe/intake-copy'
import { readWebWardrobeLanguage } from '../../shared/wardrobe/ui-language'
import type { Garment, GarmentAttributes, GarmentCategory } from '../../types/fitting-room'
import { garmentCategoryLabels } from '../../types/fitting-room'
import { GarmentPreviewLightbox } from './upload-garment/GarmentPreviewLightbox'
import { ExtractCreditsLine, useExtractCredits } from './upload-garment/useExtractCredits'
import { readPhotoDraft, writePhotoDraft, type PendingExtract, type PhotoDraft } from './upload-garment/photo-drafts'
import { PhotoBox } from './upload-garment/PhotoBox'
import { GarmentCategoryPicker } from './upload-garment/GarmentCategoryPicker'
import type { GarmentZoomImage } from './upload-garment/types'
import { t } from '../../i18n'

type SingleGarmentFormProps = {
  /** Nhóm đồ đang xem trong tủ: dùng làm loại mặc định khi chưa chọn ảnh. */
  defaultCategory: GarmentCategory
  /** Loại và ảnh mang từ "Thêm tất cả" sang (bỏ qua nếu bản nháp có món đã tách nền chưa lưu). */
  requestedCategory?: GarmentCategory
  initialPhoto?: File | null
  /** Lời báo hiện lúc mở (vd. vừa "Thêm tất cả" xong). */
  initialNotice?: string
  /** Chuyển sang "Thêm tất cả", mang theo ảnh đang chọn. */
  onAddAll: (photo: File | null) => void
  isFull?: boolean
  userId?: string
  onSaved: (garment: Garment) => void
}

type Side = 'front' | 'back'

const normalizerCategoryMap: Record<GarmentCategory, Category> = {
  tops: 'top',
  outerwear: 'outerwear',
  bottoms: 'bottom',
  // Đồ một mảnh dáng dài: căn khung như áo khoác.
  onepiece: 'outerwear',
  shoes: 'shoes',
  accessories: 'accessory',
}

const categoryExamples: Record<GarmentCategory, string> = {
  tops: t('Ví dụ: Áo cộc trắng'),
  outerwear: t('Ví dụ: Áo khoác denim'),
  bottoms: t('Ví dụ: Quần jeans xanh'),
  onepiece: t('Ví dụ: Váy liền hoa nhí'),
  shoes: t('Ví dụ: Sneaker trắng'),
  accessories: t('Ví dụ: Túi da nâu'),
}

/** Tải ảnh studio do AI tạo; phản hồi lỗi (HTML/JSON) không được coi là ảnh món đồ. */
const fetchStudioImage = async (url: string): Promise<Blob> => {
  const resp = await fetch(url + (url.includes('?') ? '&proxy=1' : '?proxy=1'))
  if (!resp.ok) throw new Error(`studio image HTTP ${resp.status}`)
  const blob = await resp.blob()
  if (!blob.type.startsWith('image/')) throw new Error('studio image is not an image')
  return blob
}

const extractKey = (job: PendingExtract) => `${job.id ?? ''}|${job.backId ?? ''}`

/** Chỉ giữ món đã tốn lượt (đang tách hoặc đã tách nền); ảnh mới chọn thì đóng khung là bỏ. */
const isWorthKeeping = (draft: PhotoDraft) => Boolean(draft.form?.frontProcessed || draft.form?.pendingJob)

/** Thêm từng món ngay trong khung "Thêm món": chọn loại, ảnh trước/sau, tách nền rồi thêm vào tủ. */
export function SingleGarmentForm({ defaultCategory, requestedCategory, initialPhoto, initialNotice = '', onAddAll, isFull = false, userId, onSaved }: SingleGarmentFormProps) {
  const [language] = useState(readWebWardrobeLanguage)
  const photoCopy = intakeCopy[language]
  // Một bản nháp cho mỗi người dùng (loại đồ chọn trong form), để mở lại từ tab nào cũng thấy món đang làm dở.
  const draftKey = userId && typeof indexedDB !== 'undefined' ? JSON.stringify([userId, 'upload-form']) : null
  const [draftLoaded, setDraftLoaded] = useState(!draftKey)
  const [storageFailed, setStorageFailed] = useState(false)
  const lastWrite = useRef<Promise<void>>(Promise.resolve())
  const [name, setName] = useState('')
  // Loại món chọn ngay trong form; mặc định theo tab tủ đồ đang mở.
  const [category, setCategory] = useState<GarmentCategory>(defaultCategory)
  // Tên đang gõ hiện tại: tách đồ bằng AI mất 10–30 giây, không được ghi đè tên người dùng gõ trong lúc chờ.
  const nameRef = useRef(name)
  nameRef.current = name
  const [frontFile, setFrontFile] = useState<File | null>(null)
  const [notice, setNotice] = useState(initialNotice)
  const [backFile, setBackFile] = useState<File | null>(null)
  const [frontProcessed, setFrontProcessed] = useState<Blob | null>(null)
  const [backProcessed, setBackProcessed] = useState<Blob | null>(null)
  const [isRemoving, setIsRemoving] = useState(false)
  const [isSaving, setIsSaving] = useState(false)
  const [isFluxRegenerated, setIsFluxRegenerated] = useState(false)
  // Thuộc tính AI của món vừa tách (gửi kèm khi lưu để bộ máy gợi ý dùng).
  const [itemType, setItemType] = useState<GarmentTypeId | null>(null)
  const [tags, setTags] = useState<GarmentTagId[]>([])
  const [aiAttributes, setAiAttributes] = useState<GarmentAttributes | null>(null)
  // Cặp tên AI đặt (vi/en): máy chủ chỉ giữ khi tên lúc lưu vẫn là một trong hai.
  const [aiNames, setAiNames] = useState<{ vi: string; en: string } | null>(null)
  // Lượt tách đang chạy ở máy chủ (lưu trong bản nháp): đóng form hay tải lại trang rồi mở lại vẫn chờ tiếp.
  const [pendingJob, setPendingJob] = useState<PendingExtract | null>(null)
  const waitingJobId = useRef<string | null>(null)
  const waitAbort = useRef<AbortController | null>(null)
  const awaitJobRef = useRef<((job: PendingExtract) => Promise<void>) | null>(null)
  const { credits, noCredits, refresh: refreshCredits } = useExtractCredits()
  const [zoomImage, setZoomImage] = useState<GarmentZoomImage | null>(null)
  const [error, setError] = useState<string | null>(null)
  const nameInput = useRef<HTMLInputElement>(null)

  useEffect(() => {
    if (!draftKey) return
    let active = true
    void readPhotoDraft(draftKey).then(draft => {
      if (!active || !draft || !isWorthKeeping(draft)) return
      setFrontFile(draft.front)
      setBackFile(draft.back)
      setNotice(t('Đã mở lại món đang làm dở.'))
      const form = draft.form
      if (form) {
        setName(form.name)
        setCategory(form.category)
        setFrontProcessed(form.frontProcessed)
        setBackProcessed(form.backProcessed)
        setIsFluxRegenerated(form.isFluxRegenerated)
        setAiAttributes(form.aiAttributes)
        setItemType(form.itemType ?? null)
        setTags(form.tags ?? [])
        setAiNames(form.aiNames)
        setPendingJob(form.pendingJob ?? null)
      }
    }).catch(() => {
      if (active) setStorageFailed(true)
    }).finally(() => { if (active) setDraftLoaded(true) })
    return () => { active = false }
  }, [draftKey])

  const persistPhotos = useCallback((draft: PhotoDraft) => {
    if (!draftKey) return Promise.resolve()
    lastWrite.current = lastWrite.current.then(() => writePhotoDraft(draftKey, isWorthKeeping(draft) ? draft : { front: null, back: null }))
      .catch(() => setStorageFailed(true))
    return lastWrite.current
  }, [draftKey])

  // Món đang tách hoặc đã tách (ảnh gốc, ảnh đã tách, tên, loại) được giữ trong bản nháp
  // tới khi người dùng bấm lưu hoặc xoá, kể cả khi đóng form hay tải lại trang.
  const latestDraft = useRef<PhotoDraft>({ front: null, back: null })
  latestDraft.current = {
    front: frontFile,
    back: backFile,
    form: {
      name,
      category,
      frontProcessed,
      backProcessed,
      isFluxRegenerated,
      aiAttributes,
      itemType,
      tags,
      aiNames,
      extracted: [],
      pendingJob,
    },
  }
  const saveTimer = useRef<number | null>(null)
  const flushDraft = useCallback(() => {
    if (saveTimer.current === null) return lastWrite.current
    window.clearTimeout(saveTimer.current)
    saveTimer.current = null
    return persistPhotos(latestDraft.current)
  }, [persistPhotos])

  // Ảnh và kết quả tách ghi ngay: nếu chờ, đóng form rồi tải lại trang (hoặc đóng tab) ngay sau đó
  // sẽ huỷ lần ghi đang dở và mất ảnh. Bản ghi mang theo cả tên/loại hiện tại nên huỷ hẹn giờ đang chờ.
  useEffect(() => {
    if (!draftLoaded || !draftKey) return
    if (saveTimer.current !== null) {
      window.clearTimeout(saveTimer.current)
      saveTimer.current = null
    }
    void persistPhotos(latestDraft.current)
  }, [draftLoaded, draftKey, persistPhotos, frontFile, backFile, frontProcessed, backProcessed, isFluxRegenerated, aiAttributes, aiNames, pendingJob])

  // Mở lại form khi bản nháp còn lượt tách đang chạy: chờ tiếp lượt đó. Đóng form thì chỉ dừng chờ,
  // lượt ở máy chủ vẫn chạy và mã lượt vẫn nằm trong bản nháp.
  useEffect(() => {
    if (!draftLoaded || !pendingJob || waitingJobId.current === extractKey(pendingJob)) return
    void awaitJobRef.current?.(pendingJob)
  }, [draftLoaded, pendingJob])
  const mounted = useRef(false)
  useEffect(() => {
    mounted.current = true
    return () => {
      mounted.current = false
      waitingJobId.current = null
      waitAbort.current?.abort()
    }
  }, [])

  const requestHandled = useRef(false)
  const takePhotoRef = useRef<((file: File) => void) | null>(null)
  useEffect(() => {
    if (!draftLoaded || requestHandled.current) return
    requestHandled.current = true
    if (requestedCategory && !frontFile) setCategory(requestedCategory)
    if (initialPhoto) takePhotoRef.current?.(initialPhoto)
  }, [draftLoaded, frontFile, initialPhoto, requestedCategory])

  // Đổi nhóm đồ đang xem khi chưa chọn ảnh thì loại đổi theo; đã có ảnh thì giữ loại đã chọn.
  const lastDefault = useRef(defaultCategory)
  useEffect(() => {
    if (lastDefault.current === defaultCategory) return
    lastDefault.current = defaultCategory
    if (!frontFile) setCategory(defaultCategory)
  }, [defaultCategory, frontFile])

  // Tên và loại đổi theo từng phím/lần bấm: gộp lại, ghi sau 300ms (đóng form thì flushDraft ghi ngay).
  useEffect(() => {
    if (!draftLoaded || !draftKey) return
    if (saveTimer.current !== null) window.clearTimeout(saveTimer.current)
    saveTimer.current = window.setTimeout(() => {
      saveTimer.current = null
      void persistPhotos(latestDraft.current)
    }, 300)
  }, [draftLoaded, draftKey, persistPhotos, name, category, itemType, tags])

  const flushDraftRef = useRef(flushDraft)
  flushDraftRef.current = flushDraft
  useEffect(() => () => { void flushDraftRef.current() }, [])

  const frontOriginalUrl = useObjectUrl(frontFile)
  // Báo trước khi tách nền (bước tốn lượt) nếu ảnh này đã từng được thêm vào tủ.
  const [duplicateOf, setDuplicateOf] = useState<Array<{ id: string; name: string }>>([])
  useEffect(() => {
    setDuplicateOf([])
    if (!frontFile) return
    const controller = new AbortController()
    garmentApi.checkDuplicate(frontFile, controller.signal, userId).then(matches => {
      if (!controller.signal.aborted) setDuplicateOf(matches)
    }).catch(() => undefined)
    return () => controller.abort()
  }, [frontFile, userId])
  const backOriginalUrl = useObjectUrl(backFile)
  const frontProcessedUrl = useObjectUrl(frontProcessed)
  const backProcessedUrl = useObjectUrl(backProcessed)

  const reset = useCallback(() => {
    setName('')
    setFrontFile(null)
    setBackFile(null)
    setFrontProcessed(null)
    setBackProcessed(null)
    setIsFluxRegenerated(false)
    setAiAttributes(null)
    setItemType(null)
    setTags([])
    setAiNames(null)
    setZoomImage(null)
    setError(null)
  }, [])

  useEffect(() => {
    if (!zoomImage) return
    const handleEscape = (event: KeyboardEvent) => { if (event.key === 'Escape') setZoomImage(null) }
    window.addEventListener('keydown', handleEscape)
    return () => window.removeEventListener('keydown', handleEscape)
  }, [zoomImage])

  // Ctrl+V ở bất kỳ đâu khi khung đang mở (trừ khi đang có hộp thoại khác): thêm ảnh trong bộ nhớ tạm.
  useEffect(() => {
    const onPaste = (event: ClipboardEvent) => {
      if (document.querySelector('[aria-modal="true"]')) return
      const image = Array.from(event.clipboardData?.files ?? []).find((file) => file.type.startsWith('image/'))
      if (!image) return
      event.preventDefault()
      takePhotoRef.current?.(image)
    }
    window.addEventListener('paste', onPaste)
    return () => window.removeEventListener('paste', onPaste)
  }, [])

  /** Đưa khung về trạng thái ban đầu và xoá bản nháp. */
  const clearForm = () => {
    reset()
    setNotice('')
    return persistPhotos({ front: null, back: null })
  }

  // Ảnh dán hoặc mang từ "Thêm tất cả" sang: vào ô mặt trước, không ghi đè món đã tách nền chưa lưu.
  takePhotoRef.current = (file) => {
    if (frontProcessed) setNotice(t('Thêm món đang làm vào tủ trước rồi chọn ảnh mới.'))
    else replacePhoto('front', file)
  }

  // Ảnh chưa tách nền thì chuyển hẳn sang "Thêm tất cả"; đã có kết quả thì vẫn giữ trong bản nháp.
  const addAll = () => {
    const photo = frontFile
    const untouched = photo && !frontProcessed
    void (untouched ? clearForm() : flushDraft()).then(() => onAddAll(photo))
  }

  /** Đổi ảnh của một mặt. Mặt sau thêm sau khi đã tách mặt trước thì gửi AI ngay (tốn thêm 1 lượt). */
  const replacePhoto = (side: Side, file: File) => {
    if (!draftLoaded || isRemoving || isSaving || pendingJob) return
    const validationError = validateGarmentImage(file)
    if (validationError) {
      setError(validationError)
      return
    }
    setError(null)
    setNotice('')
    if (side === 'front') {
      setFrontFile(file)
      setFrontProcessed(null)
      setIsFluxRegenerated(false)
      setAiAttributes(null)
      setItemType(null)
      setTags([])
      setAiNames(null)
    } else {
      setBackFile(file)
      setBackProcessed(null)
      if (frontProcessed) void extractBack(file)
    }
  }

  /** Giữ mã lượt trong bản nháp cả khi máy chủ phản hồi sau lúc đóng khung. */
  const trackJob = (job: PendingExtract) => {
    const draft = latestDraft.current
    if (draft.form) {
      latestDraft.current = { ...draft, form: { ...draft.form, pendingJob: job } }
      void persistPhotos(latestDraft.current)
    }
    if (!mounted.current) return
    waitingJobId.current = extractKey(job)
    setPendingJob(job)
  }

  const startBackExtract = (file: File) =>
    garmentApi.startAiExtract(file, category, { single: true, back: true, expectedUserId: userId })

  const finish = async (work: () => Promise<void>) => {
    try {
      await work()
    } catch (processingError) {
      console.error(
        'Background removal failed:',
        processingError instanceof Error ? processingError.message : 'Unknown error',
      )
      setError(t('Không thể tách nền. Kiểm tra kết nối rồi thử lại.'))
    } finally {
      setIsRemoving(false)
    }
  }

  const normalized = async (image: Blob, category: GarmentCategory): Promise<Blob> => {
    try {
      return (await normalizeBlob(image, { category: normalizerCategoryMap[category] ?? 'top', scaleMode: 'fit' })).item
    } catch {
      return image
    }
  }

  // Bấm "Thêm": giữ lượt ở máy chủ và chạy nền, mỗi mặt một lượt, lưu mã lượt vào bản nháp rồi chờ kết quả.
  const removeBackgrounds = async () => {
    if (!frontFile) {
      setError(t('Tải ảnh mặt trước trước khi tách nền.'))
      return
    }
    const back = backFile && !backProcessed ? backFile : null
    const withoutAi = () => finish(async () => {
      await finishFront(frontFile, null, category)
      if (back) await finishBack(back, null, category)
    })
    setError(null)
    setIsRemoving(true)
    // Hết lượt: không gọi AI (máy chủ sẽ báo 402); ảnh vẫn được tách nền trên trình duyệt để tự lưu.
    if (noCredits) {
      setError(extractPhotoCopy[language].noCredits)
      await withoutAi()
      return
    }
    let job: PendingExtract
    try {
      job = { id: await garmentApi.startAiExtract(frontFile, category, { single: true, expectedUserId: userId }), category }
    } catch (startError) {
      setError(startError instanceof Error && startError.message ? startError.message : t('Chưa tạo được ảnh sản phẩm lúc này. Vui lòng thử lại.'))
      await withoutAi()
      return
    }
    trackJob(job)
    if (back) {
      try {
        job = { ...job, backId: await startBackExtract(back) }
        trackJob(job)
      } catch (startError) {
        // Vd. chỉ còn đúng 1 lượt cho mặt trước: mặt sau tách trên trình duyệt sau khi mặt trước xong.
        console.warn('AI back extraction failed to start:', startError)
      }
    }
    if (mounted.current) await awaitJob(job, { front: frontFile, back })
  }

  const extractBack = async (file: File) => {
    setIsRemoving(true)
    if (noCredits) {
      setError(extractPhotoCopy[language].noCredits)
      await finish(() => finishBack(file, null, category))
      return
    }
    let job: PendingExtract
    try {
      job = { id: null, backId: await startBackExtract(file), category }
    } catch (startError) {
      setError(startError instanceof Error && startError.message ? startError.message : t('Chưa tạo được ảnh sản phẩm lúc này. Vui lòng thử lại.'))
      await finish(() => finishBack(file, null, category))
      return
    }
    trackJob(job)
    if (mounted.current) await awaitJob(job, { front: null, back: file })
  }

  const awaitJob = async (
    job: PendingExtract,
    files: { front: File | null; back: File | null } = { front: frontFile, back: backProcessed ? null : backFile },
  ) => {
    waitingJobId.current = extractKey(job)
    const controller = new AbortController()
    waitAbort.current = controller
    setError(null)
    setIsRemoving(true)
    const read = async (id: string | null | undefined): Promise<AiExtractResponse | null> =>
      id ? garmentApi.waitAiExtract(id, { signal: controller.signal, expectedUserId: userId }) : null
    const [front, back] = await Promise.allSettled([read(job.id), read(job.backId)])
    // Đóng form: chỉ dừng chờ, giữ mã lượt trong bản nháp để mở lại thì chờ tiếp.
    if (controller.signal.aborted) return
    if ([front, back].some((side) => side.status === 'rejected' && side.reason instanceof ExtractReadInterrupted)) {
      setIsRemoving(false)
      return
    }
    if (front.status === 'rejected') {
      console.warn('AI FLUX extraction failed:', front.reason)
      // Thông báo máy chủ đã viết cho người dùng (vd. "Chưa nhận diện được ảnh lúc này…"), không gắn tên kỹ thuật.
      setError(front.reason instanceof Error && front.reason.message ? front.reason.message : t('Chưa tạo được ảnh sản phẩm lúc này. Vui lòng thử lại.'))
    }
    if (back.status === 'rejected') console.warn('AI back extraction failed:', back.reason)
    refreshCredits()
    await finish(async () => {
      if (job.id && files.front) await finishFront(files.front, front.status === 'fulfilled' ? front.value : null, job.category)
      if (files.back) await finishBack(files.back, back.status === 'fulfilled' ? back.value : null, job.category, true)
    })
    setPendingJob(null)
  }
  awaitJobRef.current = awaitJob

  /** Xử lý kết quả AI của mặt trước (null = không có: hết lượt hoặc lỗi). */
  const finishFront = async (file: File, aiResponse: AiExtractResponse | null, category: GarmentCategory) => {
    // Tách nền trên trình duyệt (chậm, chạy WASM) chỉ cần khi AI không trả được ảnh sản phẩm.
    const localForeground = async (): Promise<Blob> => {
      try {
        return await removeImageBackground(file)
      } catch (clientRemError) {
        console.warn('Client background removal error:', clientRemError)
        return file
      }
    }

    const aiItems = aiResponse?.items ?? []
    const skipped = aiResponse?.failed ?? []
    if (aiResponse && aiItems.length === 0 && skipped.some((item) => item.reason === 'not_detected')) {
      // Ảnh không có món đúng loại (vd. ảnh phòng, đồ của thú bông): báo rõ thay vì "chưa tạo được ảnh".
      setError(t('AI chưa thấy món đồ thuộc loại này trong ảnh, lượt đã được hoàn lại. Thử ảnh rõ hơn hoặc chọn đúng loại món.'))
    } else if (aiResponse && aiItems.length === 0 && skipped.some((item) => item.reason === 'moderated')) {
      setError(t('Bộ lọc nội dung đã chặn ảnh này, lượt đã được hoàn lại. Thử ảnh chỉ có món đồ, không lộ người.'))
    } else if (skipped.length > 0) {
      setError(t('Chưa tạo được ảnh cho: {0}. Lượt của các món này đã được hoàn lại.', skipped.map((item) => item.name).join(', ')))
    }

    // Luồng từng món chỉ xin 1 món; lỡ có nhiều thì lấy món đúng loại đã chọn.
    const single = aiItems.find((item) => item.category === category) ?? aiItems[0]
    let studio: Blob | null = null
    if (single) {
      if (!frontProcessed) {
        setItemType(single.attributes?.itemType ?? null)
        setTags(single.attributes?.tags ?? [])
      }
      setAiAttributes(single.attributes ?? null)
      setAiNames(single.names ?? null)
      studio = await fetchStudioImage(single.studioImageUrl).catch(() => null)
    }
    setFrontProcessed(await normalized(studio ?? await localForeground(), category))
    if (single && studio) {
      if (!nameRef.current.trim()) setName(single.name)
      setIsFluxRegenerated(true)
    }
  }

  /** Mặt sau chỉ lấy ảnh AI; tên và thuộc tính vẫn theo mặt trước. `notify`: báo khi phải tách trên trình duyệt. */
  const finishBack = async (file: File, aiResponse: AiExtractResponse | null, category: GarmentCategory, notify = false) => {
    const item = aiResponse?.items.find((entry) => entry.category === category) ?? aiResponse?.items[0]
    const studio = item ? await fetchStudioImage(item.studioImageUrl).catch(() => null) : null
    if (!studio && notify) {
      const message = t('AI chưa tạo được ảnh mặt sau nên Fitsy tách nền ngay trên trình duyệt.')
      setError((current) => (current ? `${current} ${message}` : message))
    }
    setBackProcessed(await normalized(studio ?? await removeImageBackground(file), category))
  }

  const saveGarment = async (event: FormEvent) => {
    event.preventDefault()
    if (!draftLoaded || isSaving || isRemoving || pendingJob || isFull) return
    if (!name.trim()) {
      setError(t('Vui lòng đặt tên cho món đồ.'))
      nameInput.current?.focus()
      return
    }
    if (!frontFile || !frontProcessed) {
      setError(t('Cần ảnh mặt trước đã được tách nền.'))
      return
    }
    if (backFile && !backProcessed) {
      setError(t('Ảnh mặt sau chưa được tách nền.'))
      return
    }

    setError(null)
    setIsSaving(true)
    try {
      const garment = await garmentApi.create({
        name: name.trim(),
        category,
        itemType: garmentTypeFor(category, itemType)?.id ?? null,
        tags,
        frontOriginal: frontFile,
        frontProcessed,
        backOriginal: backFile,
        backProcessed,
        expectedUserId: userId,
        attributes: aiAttributes,
        names: aiNames,
      })
      // Dọn khung và bản nháp trước khi tủ đồ vẽ lại, để ảnh vừa thêm không hiện lại.
      await clearForm()
      onSaved(garment)
      setNotice(t('Đã thêm “{0}” vào tủ đồ.', garment.name))
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : t('Không thể lưu món đồ.'))
    } finally {
      setIsSaving(false)
    }
  }

  const categoryLabel = garmentCategoryLabels[category]
  const busy = !draftLoaded || isRemoving || isSaving || Boolean(pendingJob)
  const status = [notice, storageFailed ? photoCopy.cacheFailed : ''].filter(Boolean).join(' ')
  const primaryClass = 'inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-full bg-[#111114] px-4 text-sm font-bold text-white transition hover:bg-black focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sage-500 focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-40 dark:bg-white dark:text-black dark:hover:bg-neutral-200'
  const zoom = (url: string | null, title: string) => (url ? () => setZoomImage({ url, title }) : undefined)

  return (
    <form onSubmit={(event) => void saveGarment(event)} className="space-y-3.5">
      <GarmentCategoryPicker
        narrow
        value={category}
        onChange={(value) => (value === 'all' ? addAll() : setCategory(value))}
        disabled={busy}
        guideId={frontFile && !frontProcessed && !isRemoving ? 'add-category' : undefined}
      />

      <div className="grid grid-cols-2 gap-2.5">
        <PhotoBox
          label={t('Mặt trước')}
          url={frontProcessedUrl ?? frontOriginalUrl}
          processed={Boolean(frontProcessed)}
          original={frontProcessed === frontFile}
          busy={isRemoving && Boolean(frontFile) && !(frontProcessed && backFile && !backProcessed)}
          disabled={busy || isFull}
          guideId={frontFile ? undefined : 'add-photo'}
          onFiles={(files) => replacePhoto('front', files[0]!)}
          onZoom={zoom(frontProcessedUrl ?? frontOriginalUrl, t('Mặt trước'))}
          onRedo={frontProcessed ? () => void removeBackgrounds() : undefined}
        />
        <PhotoBox
          label={t('Mặt sau')}
          hint={t('Không bắt buộc, tốn thêm 1 lượt')}
          url={backProcessedUrl ?? backOriginalUrl}
          processed={Boolean(backProcessed)}
          original={backProcessed === backFile}
          busy={isRemoving && Boolean(backFile) && !backProcessed}
          disabled={busy || isFull}
          onFiles={(files) => replacePhoto('back', files[0]!)}
          onZoom={zoom(backProcessedUrl ?? backOriginalUrl, t('Mặt sau'))}
        />
      </div>

      {duplicateOf.length > 0 && !frontProcessed && (
        <p role="status" className="rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-xs leading-4 text-amber-900 dark:border-amber-300/25 dark:bg-amber-300/10 dark:text-amber-100">
          {t('Ảnh này giống món “{0}” đã có trong tủ. Bạn vẫn có thể thêm tiếp.', duplicateOf.map((item) => item.name).join('”, “'))}
        </p>
      )}

      {frontProcessed && (
        <label className="block text-xs font-bold text-ink/75">
          {t('Tên món đồ')}
          <input
            ref={nameInput}
            value={name}
            data-guide={name.trim() ? 'add-name' : 'add-name-empty'}
            onChange={(event) => {
              setName(event.target.value)
              setError(null)
            }}
            maxLength={80}
            placeholder={categoryExamples[category]}
            className="mt-1.5 w-full rounded-xl border border-black/10 bg-white px-3.5 py-2.5 text-sm font-normal text-ink outline-none transition placeholder:text-ink/60 focus:border-sage-500 focus:ring-4 focus:ring-sage-100"
          />
        </label>
      )}

      {frontProcessed && <GarmentCatalogFields category={category} itemType={garmentTypeFor(category, itemType)?.id ?? null}
        tags={tags} language={language} onType={setItemType} onTags={setTags} />}

      {error && <p role="alert" className="rounded-xl border border-red-100 bg-red-50 px-3 py-2 text-xs font-medium leading-5 text-red-700">{error}</p>}
      {status && <p role="status" className="text-xs leading-5 text-ink/75">{status}</p>}
      {isRemoving && <p role="status" className="text-xs leading-5 text-ink/75">{t('Đang tách nền, có thể mất nửa phút. Đóng khung thì lượt này vẫn chạy tiếp.')}</p>}
      {!frontProcessed && !busy && <ExtractCreditsLine credits={credits} />}
      {frontFile && !frontProcessed && !busy && !isFull && (
        <button type="button" className="min-h-11 text-sm font-semibold text-ink underline" onClick={() => {
          setError(null)
          setFrontProcessed(frontFile)
          setBackProcessed(backFile)
          setIsFluxRegenerated(false)
          setAiAttributes(null)
          setAiNames(null)
        }}>{photoCopy.original}</button>
      )}

      <div className="add-garment-submit">
      {pendingJob && !isRemoving ? (
        <div className="space-y-2 text-sm">
          <p role="alert">{photoCopy.interrupted}</p>
          <button type="button" className={primaryClass} onClick={() => void awaitJob(pendingJob)}>{photoCopy.resume}</button>
          <button type="button" className="min-h-11 underline" onClick={() => {
            // Không có nút xoá riêng ảnh mặt sau: bỏ luôn ảnh để món vẫn lưu được với mặt trước.
            if (frontProcessed && !backProcessed) setBackFile(null)
            setPendingJob(null)
          }}>{t('Bỏ kết quả')}</button>
        </div>
      ) : frontProcessed ? (
        <button
          key="save"
          type="submit"
          data-guide={name.trim() ? 'add-save' : undefined}
          disabled={busy || isFull}
          className={primaryClass}
        >
          {isSaving && <LoaderCircle size={15} className="animate-spin" aria-hidden="true" />}
          {isFull ? t('Tủ đồ đã đầy') : isSaving ? t('Đang lưu') : t('Thêm vào tủ')}
        </button>
      ) : (
        <button
          key="extract"
          type="button"
          onClick={() => void removeBackgrounds()}
          data-guide="add-extract"
          disabled={!frontFile || busy || isFull}
          className={primaryClass}
        >
          {isRemoving && <LoaderCircle size={15} className="animate-spin" aria-hidden="true" />}
          {isFull ? t('Tủ đồ đã đầy') : isRemoving ? t('Đang tách nền…') : t('Thêm')}
        </button>
      )}
      </div>

      {/* Đưa ra body: khung Thêm món nằm dưới header nên lớp phóng to sẽ bị header đè. */}
      {zoomImage && createPortal(
        <GarmentPreviewLightbox image={zoomImage} garmentName={name} categoryLabel={categoryLabel} onClose={() => setZoomImage(null)} />,
        document.body,
      )}
    </form>
  )
}
