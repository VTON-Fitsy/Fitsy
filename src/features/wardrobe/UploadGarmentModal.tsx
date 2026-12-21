import {
  Check,
  ImagePlus,
  LoaderCircle,
  Upload,
  X,
} from 'lucide-react'
import { useCallback, useEffect, useRef, useState, type ChangeEvent, type FormEvent } from 'react'
import { normalizeBlob, type Category } from '../../lib/garment-normalizer'
import { useObjectUrl } from '../../shared/hooks/useObjectUrl'
import { removeImageBackground, validateGarmentImage } from '../../services/background-removal'
import { garmentApi, type AiExtractedGarment, type AiExtractResponse } from '../../services/garment-api'
import { extractPhotoCopy, intakeCopy } from '../../shared/wardrobe/intake-copy'
import { collectWardrobePhotos, wardrobePhotoBatchLimit } from '../../shared/wardrobe/photo-intake'
import { readWebWardrobeLanguage } from '../../shared/wardrobe/ui-language'
import type { Garment, GarmentAttributes, GarmentCategory } from '../../types/fitting-room'
import { garmentCategoryLabels } from '../../types/fitting-room'
import { ExtractedGarmentGrid } from './upload-garment/ExtractedGarmentGrid'
import { GarmentPreviewLightbox } from './upload-garment/GarmentPreviewLightbox'
import { MultiPhotoPicker } from './upload-garment/MultiPhotoPicker'
import { ExtractCreditsLine, useExtractCredits } from './upload-garment/useExtractCredits'
import { readPhotoDraft, writePhotoDraft, type PhotoDraft } from './upload-garment/photo-drafts'
import { saveExtractedItems } from './upload-garment/save-extracted'
import { PreviewCard } from './upload-garment/PreviewCard'
import type { ExtractedGarmentCard, GarmentZoomImage } from './upload-garment/types'
import { t } from '../../i18n'

type UploadGarmentModalProps = {
  open: boolean
  defaultCategory: GarmentCategory
  userId?: string
  onClose: () => void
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

export function UploadGarmentModal({ open, defaultCategory, userId, onClose, onSaved }: UploadGarmentModalProps) {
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
  const [queuedPhotos, setQueuedPhotos] = useState<File[]>([])
  const [queueNotice, setQueueNotice] = useState('')
  const [backFile, setBackFile] = useState<File | null>(null)
  const [frontProcessed, setFrontProcessed] = useState<Blob | null>(null)
  const [backProcessed, setBackProcessed] = useState<Blob | null>(null)
  const [isRemoving, setIsRemoving] = useState(false)
  const [isSaving, setIsSaving] = useState(false)
  const [progress, setProgress] = useState(0)
  const [stepMessage, setStepMessage] = useState<string>('')
  const [isFluxRegenerated, setIsFluxRegenerated] = useState(false)
  // Thuộc tính AI của món vừa tách (gửi kèm khi lưu để bộ máy gợi ý dùng).
  const [aiAttributes, setAiAttributes] = useState<GarmentAttributes | null>(null)
  // Cặp tên AI đặt (vi/en): máy chủ chỉ giữ khi tên lúc lưu vẫn là một trong hai.
  const [aiNames, setAiNames] = useState<{ vi: string; en: string } | null>(null)
  const [extractedItems, setExtractedItems] = useState<ExtractedGarmentCard[]>([])
  // Lượt tách đang chạy ở máy chủ (lưu trong bản nháp): đóng form hay tải lại trang rồi mở lại vẫn chờ tiếp.
  const [pendingJob, setPendingJob] = useState<{ id: string; category: GarmentCategory } | null>(null)
  const waitingJobId = useRef<string | null>(null)
  const waitAbort = useRef<AbortController | null>(null)
  const awaitJobRef = useRef<((job: { id: string; category: GarmentCategory }) => Promise<void>) | null>(null)
  const { credits, noCredits, refresh: refreshCredits } = useExtractCredits()
  const [zoomImage, setZoomImage] = useState<GarmentZoomImage | null>(null)
  const [error, setError] = useState<string | null>(null)
  const extractedItemsRef = useRef<ExtractedGarmentCard[]>([])
  const frontInput = useRef<HTMLInputElement>(null)
  const backInput = useRef<HTMLInputElement>(null)
  const nameInput = useRef<HTMLInputElement>(null)

  const replaceExtractedItems = useCallback((nextItems: ExtractedGarmentCard[]) => {
    setExtractedItems((currentItems) => {
      const retainedUrls = new Set(nextItems.map((item) => item.previewUrl))
      currentItems.forEach((item) => {
        if (!retainedUrls.has(item.previewUrl)) URL.revokeObjectURL(item.previewUrl)
      })
      return nextItems
    })
  }, [])

  useEffect(() => {
    if (!open || !draftKey) return
    let active = true
    void readPhotoDraft(draftKey).then(draft => {
      if (!active || !draft) return
      setFrontFile(draft.front)
      setBackFile(draft.back)
      setQueuedPhotos(draft.pending)
      setQueueNotice(photoCopy.restored)
      const form = draft.form
      if (form) {
        setName(form.name)
        setCategory(form.category)
        setFrontProcessed(form.frontProcessed)
        setBackProcessed(form.backProcessed)
        setIsFluxRegenerated(form.isFluxRegenerated)
        setAiAttributes(form.aiAttributes)
        setAiNames(form.aiNames)
        replaceExtractedItems(form.extracted.map((item) => ({ ...item, previewUrl: URL.createObjectURL(item.blob) })))
        setPendingJob(form.pendingJob ?? null)
      }
    }).catch(() => {
      if (active) setStorageFailed(true)
    }).finally(() => { if (active) setDraftLoaded(true) })
    return () => { active = false }
  }, [draftKey, open, photoCopy.restored, replaceExtractedItems])

  const persistPhotos = useCallback((draft: PhotoDraft) => {
    if (!draftKey) return Promise.resolve()
    lastWrite.current = lastWrite.current.then(() => writePhotoDraft(draftKey, draft))
      .catch(() => setStorageFailed(true))
    return lastWrite.current
  }, [draftKey])

  // Toàn bộ form (ảnh gốc, ảnh đã tách, tên, loại, các món AI tách) được giữ trong bản nháp
  // tới khi người dùng bấm lưu hoặc xoá, kể cả khi đóng form hay tải lại trang.
  const latestDraft = useRef<PhotoDraft>({ front: null, back: null, pending: [] })
  latestDraft.current = {
    front: frontFile,
    back: backFile,
    pending: queuedPhotos,
    form: {
      name,
      category,
      frontProcessed,
      backProcessed,
      isFluxRegenerated,
      aiAttributes,
      aiNames,
      extracted: extractedItems.map(({ previewUrl: _previewUrl, ...item }) => item),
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
  // sẽ huỷ lần ghi đang dở và mất ảnh chờ. Bản ghi mang theo cả tên/loại hiện tại nên huỷ hẹn giờ đang chờ.
  useEffect(() => {
    if (!draftLoaded || !draftKey) return
    if (saveTimer.current !== null) {
      window.clearTimeout(saveTimer.current)
      saveTimer.current = null
    }
    void persistPhotos(latestDraft.current)
  }, [draftLoaded, draftKey, persistPhotos, frontFile, backFile, queuedPhotos, frontProcessed, backProcessed, isFluxRegenerated, aiAttributes, aiNames, extractedItems, pendingJob])

  // Mở lại form khi bản nháp còn lượt tách đang chạy: chờ tiếp lượt đó. Đóng form thì chỉ dừng chờ,
  // lượt ở máy chủ vẫn chạy và mã lượt vẫn nằm trong bản nháp.
  useEffect(() => {
    if (!draftLoaded || !pendingJob || waitingJobId.current === pendingJob.id) return
    void awaitJobRef.current?.(pendingJob)
  }, [draftLoaded, pendingJob])
  useEffect(() => () => waitAbort.current?.abort(), [])

  // Tên và loại đổi theo từng phím/lần bấm: gộp lại, ghi sau 300ms (đóng form thì flushDraft ghi ngay).
  useEffect(() => {
    if (!draftLoaded || !draftKey) return
    if (saveTimer.current !== null) window.clearTimeout(saveTimer.current)
    saveTimer.current = window.setTimeout(() => {
      saveTimer.current = null
      void persistPhotos(latestDraft.current)
    }, 300)
  }, [draftLoaded, draftKey, persistPhotos, name, category])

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
    garmentApi.checkDuplicate(frontFile, controller.signal).then(setDuplicateOf).catch(() => undefined)
    return () => controller.abort()
  }, [frontFile])
  const backOriginalUrl = useObjectUrl(backFile)
  const frontProcessedUrl = useObjectUrl(frontProcessed)
  const backProcessedUrl = useObjectUrl(backProcessed)

  const reset = useCallback(() => {
    setName('')
    setFrontFile(null)
    setBackFile(null)
    setFrontProcessed(null)
    setBackProcessed(null)
    setProgress(0)
    setStepMessage('')
    setIsFluxRegenerated(false)
    setAiAttributes(null)
    setAiNames(null)
    replaceExtractedItems([])
    setZoomImage(null)
    setError(null)
  }, [replaceExtractedItems])

  // Đóng form không xoá gì: món đang làm dở (kể cả lượt tách đang chạy) được giữ lại tới khi bấm lưu hoặc xoá.
  const close = useCallback(() => {
    if (isSaving) return
    void flushDraft().then(() => onClose())
  }, [flushDraft, isSaving, onClose])

  useEffect(() => {
    extractedItemsRef.current = extractedItems
  }, [extractedItems])

  useEffect(() => () => {
    extractedItemsRef.current.forEach((item) => URL.revokeObjectURL(item.previewUrl))
  }, [])

  useEffect(() => {
    if (!open) return
    const focusTimer = window.setTimeout(() => nameInput.current?.focus(), 100)
    const handleEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        if (zoomImage) {
          setZoomImage(null)
        } else {
          close()
        }
      }
    }
    window.addEventListener('keydown', handleEscape)
    return () => {
      window.clearTimeout(focusTimer)
      window.removeEventListener('keydown', handleEscape)
    }
  }, [close, open, zoomImage])

  if (!open) return null

  const nextPhoto = () => {
    const [photo, ...pending] = queuedPhotos
    reset()
    setQueuedPhotos(pending)
    setQueueNotice('')
    if (photo) setFrontFile(photo)
    return { photo, written: persistPhotos({ front: photo ?? null, back: null, pending }) }
  }

  const addPhotos = (files: File[]) => {
    if (!draftLoaded || isRemoving || isSaving) return
    const { accepted, rejected, overflow } = collectWardrobePhotos(
      files, queuedPhotos.length + Number(Boolean(frontFile)), file => !validateGarmentImage(file),
    )
    if (accepted.length) {
      const next = frontFile ?? accepted[0]
      const pending = [...queuedPhotos, ...accepted.slice(frontFile ? 0 : 1)]
      if (!frontFile) {
        setFrontFile(next)
        setError(null)
      }
      setQueuedPhotos(pending)
    }
    setQueueNotice([
      accepted.length ? photoCopy.added(accepted.length) : '',
      rejected ? photoCopy.rejected(rejected) : '',
      overflow ? photoCopy.limit(wardrobePhotoBatchLimit) : '',
    ].filter(Boolean).join(' '))
  }

  const pickFile = (side: Side, event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0] ?? null
    event.target.value = ''
    if (!file || !draftLoaded || isRemoving || isSaving) return
    const validationError = validateGarmentImage(file)
    if (validationError) {
      setError(validationError)
      return
    }
    setError(null)
    if (side === 'front') {
      setFrontFile(file)
      setFrontProcessed(null)
      setIsFluxRegenerated(false)
      setAiAttributes(null)
      setAiNames(null)
      replaceExtractedItems([])
    } else {
      setBackFile(file)
      setBackProcessed(null)
    }
  }

  // Bấm "Tách nền": giữ lượt ở máy chủ và chạy nền, lưu mã lượt vào bản nháp rồi chờ kết quả.
  const removeBackgrounds = async () => {
    if (!frontFile) {
      setError(t('Tải ảnh mặt trước trước khi tách nền.'))
      return
    }
    setError(null)
    setIsRemoving(true)
    setProgress(10)
    // Hết lượt: không gọi AI (máy chủ sẽ báo 402); ảnh vẫn được tách nền trên trình duyệt để tự lưu.
    if (noCredits) {
      setError(extractPhotoCopy[language].noCredits)
      await finishExtraction(null, category)
      return
    }
    let jobId: string
    try {
      jobId = await garmentApi.startAiExtract(frontFile, category, { single: true, expectedUserId: userId })
    } catch (startError) {
      setError(startError instanceof Error && startError.message ? startError.message : t('Chưa tạo được ảnh sản phẩm lúc này. Vui lòng thử lại.'))
      await finishExtraction(null, category)
      return
    }
    const job = { id: jobId, category }
    waitingJobId.current = jobId
    setPendingJob(job)
    await awaitJob(job)
  }

  const awaitJob = async (job: { id: string; category: GarmentCategory }) => {
    waitingJobId.current = job.id
    const controller = new AbortController()
    waitAbort.current = controller
    setError(null)
    setIsRemoving(true)
    setProgress((value) => Math.max(value, 35))
    let aiResponse: AiExtractResponse | null = null
    try {
      aiResponse = await garmentApi.waitAiExtract(job.id, { signal: controller.signal, expectedUserId: userId })
    } catch (aiErr) {
      // Đóng form: chỉ dừng chờ, giữ mã lượt trong bản nháp để mở lại thì chờ tiếp.
      if (controller.signal.aborted) return
      console.warn('AI FLUX extraction failed:', aiErr)
      // Thông báo máy chủ đã viết cho người dùng (vd. "Chưa nhận diện được ảnh lúc này…"), không gắn tên kỹ thuật.
      setError(aiErr instanceof Error && aiErr.message ? aiErr.message : t('Chưa tạo được ảnh sản phẩm lúc này. Vui lòng thử lại.'))
    }
    setPendingJob(null)
    refreshCredits()
    await finishExtraction(aiResponse, job.category)
  }
  awaitJobRef.current = awaitJob

  /** Xử lý kết quả AI (null = không có: hết lượt hoặc lỗi), rồi tách nền mặt sau nếu có. */
  const finishExtraction = async (aiResponse: AiExtractResponse | null, category: GarmentCategory) => {
    if (!frontFile) {
      setIsRemoving(false)
      return
    }
    try {
      // Tách nền trên trình duyệt (chậm, chạy WASM) chỉ cần khi AI không trả được ảnh sản phẩm.
      const localForeground = async () => {
        try {
          return await removeImageBackground(frontFile, (value) => setProgress(Math.round(75 + value * 0.1)))
        } catch (clientRemError) {
          console.warn('Client background removal error:', clientRemError)
          return frontFile as Blob
        }
      }

      const aiItems: AiExtractedGarment[] = aiResponse?.items ?? []
      const aiFailed = !aiResponse
      const skipped = aiResponse?.failed ?? []
      if (aiResponse && aiItems.length === 0 && skipped.some((item) => item.reason === 'not_detected')) {
        // Ảnh không có món đúng loại (vd. ảnh phòng, đồ của thú bông): báo rõ thay vì "chưa tạo được ảnh".
        setError(t('AI chưa thấy món đồ thuộc loại này trong ảnh, lượt đã được hoàn lại. Thử ảnh rõ hơn hoặc chọn đúng loại món.'))
      } else if (aiResponse && aiItems.length === 0 && skipped.some((item) => item.reason === 'moderated')) {
        setError(t('Bộ lọc nội dung đã chặn ảnh này, lượt đã được hoàn lại. Thử ảnh chỉ có món đồ, không lộ người.'))
      } else if (skipped.length > 0) {
        setError(t('Chưa tạo được ảnh cho: {0}. Lượt của các món này đã được hoàn lại.', skipped.map((item) => item.name).join(', ')))
      }

      setProgress(75)

      if (aiItems.length > 1) {
        const multiCards: ExtractedGarmentCard[] = []
        // Các món xử lý song song; thứ tự kết quả giữ theo thứ tự AI trả về.
        const processed = await Promise.allSettled(aiItems.map(async (item) => {
          const rawBlob = await fetchStudioImage(item.studioImageUrl)
          let cleanedBlob = rawBlob
          try {
            const norm = await normalizeBlob(rawBlob, {
              category: normalizerCategoryMap[item.category] ?? 'top',
              scaleMode: 'fit',
            })
            cleanedBlob = norm.item
          } catch { }
          return { item, blob: cleanedBlob }
        }))
        for (const outcome of processed) {
          if (outcome.status === 'rejected') {
            console.warn('Failed to process item from multi-extract:', outcome.reason)
            continue
          }
          const { item, blob } = outcome.value
          multiCards.push({
            id: item.id,
            category: item.category,
            name: item.name,
            description: item.description,
            attributes: item.attributes,
            names: item.names,
            blob,
            previewUrl: URL.createObjectURL(blob),
            selected: true,
          })
        }

        if (multiCards.length > 0) {
          replaceExtractedItems(multiCards)
          const matched = multiCards.find((c) => c.category === category) ?? multiCards[0]
          setFrontProcessed(matched.blob)
          if (!nameRef.current.trim()) {
            setName(matched.name)
            setAiNames(matched.names ?? null)
          }
          setIsFluxRegenerated(true)
        }
      } else if (aiItems.length === 1) {
        // Chỉ có 1 món đồ: chỉ hiện đồ chính ở trên, xóa danh sách bên dưới
        replaceExtractedItems([])
        const single = aiItems[0]
        setAiAttributes(single.attributes ?? null)
        setAiNames(single.names ?? null)
        try {
          const rawBlob = await fetchStudioImage(single.studioImageUrl)
          try {
            const norm = await normalizeBlob(rawBlob, {
              category: normalizerCategoryMap[category] ?? 'top',
              scaleMode: 'fit',
            })
            setFrontProcessed(norm.item)
          } catch {
            setFrontProcessed(rawBlob)
          }
          if (!nameRef.current.trim()) setName(single.name)
          setIsFluxRegenerated(true)
        } catch {
          // Không tải được ảnh studio: dùng ảnh tách nền trên trình duyệt.
          const baseForeground = await localForeground()
          try {
            const norm = await normalizeBlob(baseForeground, {
              category: normalizerCategoryMap[category] ?? 'top',
              scaleMode: 'fit',
            })
            setFrontProcessed(norm.item)
          } catch {
            setFrontProcessed(baseForeground)
          }
        }
      } else {
        // AI không trả món nào (hết lượt, lỗi, không nhận ra): tách nền trên trình duyệt để vẫn tự lưu được.
        const baseForeground = await localForeground()
        try {
          const normFront = await normalizeBlob(baseForeground, {
            category: normalizerCategoryMap[category] ?? 'top',
            scaleMode: 'fit',
          })
          setFrontProcessed(normFront.item)
        } catch {
          setFrontProcessed(baseForeground)
        }
      }

      if (backFile) {
        const rawBack = await removeImageBackground(backFile, (value) =>
          setProgress(85 + Math.round(value * 0.1)),
        )
        try {
          const normBack = await normalizeBlob(rawBack, {
            category: normalizerCategoryMap[category] ?? 'top',
            scaleMode: 'fit',
          })
          setBackProcessed(normBack.item)
        } catch {
          setBackProcessed(rawBack)
        }
      }

      setProgress(100)
      setStepMessage(aiFailed ? t('Lỗi') : t('Thành công'))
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

  const saveGarment = async (event: FormEvent) => {
    event.preventDefault()
    if (!name.trim()) {
      setError(t('Vui lòng đặt tên cho món đồ.'))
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
        category: category,
        frontOriginal: frontFile,
        frontProcessed,
        backOriginal: backFile,
        backProcessed,
        expectedUserId: userId,
        attributes: aiAttributes,
        names: aiNames,
      })
      onSaved(garment)
      const next = nextPhoto()
      await next.written
      if (!next.photo) onClose()
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : t('Không thể lưu món đồ.'))
    } finally {
      setIsSaving(false)
    }
  }

  const saveAllExtracted = async () => {
    const selected = extractedItems.filter((i) => i.selected)
    if (selected.length === 0) {
      setError(t('Vui lòng chọn ít nhất 1 món đồ để lưu.'))
      return
    }
    if (!frontFile) {
      setError(t('Không tìm thấy ảnh gốc.'))
      return
    }

    setError(null)
    setIsSaving(true)
    try {
      const { saved, error: saveAllErr } = await saveExtractedItems(selected, userId)
      saved.forEach((entry) => onSaved(entry.garment))
      if (saveAllErr) {
        const savedIds = new Set(saved.map((entry) => entry.id))
        if (savedIds.size) replaceExtractedItems(extractedItems.filter(item => !savedIds.has(item.id)))
        setError(saveAllErr instanceof Error ? saveAllErr.message : t('Không thể lưu các món đồ.'))
        return
      }
      const next = nextPhoto()
      await next.written
      if (!next.photo) onClose()
    } finally {
      setIsSaving(false)
    }
  }

  const toggleSelectCard = (id: string) => {
    setExtractedItems((prev) =>
      prev.map((item) => (item.id === id ? { ...item, selected: !item.selected } : item)),
    )
  }

  const updateCardName = (id: string, newName: string) => {
    setExtractedItems((prev) =>
      prev.map((item) => (item.id === id ? { ...item, name: newName } : item)),
    )
  }

  const updateCardCategory = (id: string, newCat: GarmentCategory) => {
    setExtractedItems((prev) =>
      prev.map((item) => (item.id === id ? { ...item, category: newCat } : item)),
    )
  }

  const applyCardToForm = (item: ExtractedGarmentCard) => {
    setName(item.name)
    setAiNames(item.names ?? null)
    setFrontProcessed(item.blob)
  }

  const categoryLabel = garmentCategoryLabels[category]

  return (
    <div
      className="fixed inset-0 z-[100] flex items-end justify-center bg-black/60 p-0 backdrop-blur-md sm:items-center sm:p-6"
      role="presentation"
      onMouseDown={(event) => event.target === event.currentTarget && close()}
    >
      <section
        role="dialog"
        aria-modal="true"
        aria-labelledby="upload-title"
        className="flex h-[100dvh] max-h-[100dvh] w-full max-w-5xl flex-col overflow-hidden border-0 bg-white/95 shadow-[0_30px_90px_rgba(23,33,29,0.28)] backdrop-blur-2xl sm:h-[840px] sm:max-h-[92dvh] sm:rounded-[36px] sm:border sm:border-white/60"
      >
        <form onSubmit={(event) => void saveGarment(event)} className="flex h-full flex-col overflow-hidden">
          <header className="flex shrink-0 items-center justify-between border-b border-black/[0.055] bg-white/90 px-4 py-3 backdrop-blur-xl sm:px-8 sm:py-5">
            <div className="flex min-w-0 items-center gap-3.5">
              <span className="grid size-10 shrink-0 place-items-center rounded-2xl bg-sage-100 text-sage-800 shadow-[inset_0_0_0_1px_rgba(64,86,60,0.08)] sm:size-11">
                <ImagePlus size={20} />
              </span>
              <div className="min-w-0">
                <div className="mb-0.5 flex items-center gap-2">
                  <span className="text-[10px] font-bold uppercase tracking-[0.2em] text-sage-800">{t('Tủ đồ ·')}{' '}{categoryLabel}
                  </span>
                </div>
                <h2 id="upload-title" className="font-display text-xl font-bold leading-tight text-ink sm:text-2xl">{t('Thêm món đồ')}
                </h2>
                <p className="mt-1 hidden text-xs text-ink/45 sm:block">{t('Ảnh rõ nét, phẳng và đủ sáng sẽ cho kết quả thử đồ studio chân thực nhất.')}</p>
              </div>
            </div>
            <button
              type="button"
              onClick={close}
              disabled={isSaving}
              className="grid size-10 shrink-0 place-items-center rounded-full border border-black/[0.06] bg-black/[0.02] text-ink/45 transition hover:bg-black/5 hover:text-ink disabled:opacity-30"
              aria-label={t('Đóng')}
            >
              <X size={18} />
            </button>
          </header>

          <div className="grid min-h-0 flex-1 items-stretch gap-4 overflow-y-auto overscroll-contain p-3 pb-6 sm:p-5 lg:grid-cols-[330px_minmax(0,1fr)] lg:gap-6 lg:overflow-hidden">
            {/* Cột trái cố định, không cuộn */}
            <div className="flex h-auto shrink-0 flex-col justify-between space-y-3.5 overflow-visible rounded-3xl border border-black/[0.06] bg-[#faf9f6] p-4 shadow-[0_12px_34px_rgba(40,54,47,0.04)] sm:p-4.5 lg:h-full lg:overflow-hidden">
              <div className="space-y-3">
                <div>
                  <div className="mb-1.5 flex items-center justify-between">
                    <label htmlFor="garment-name" className="text-xs font-bold text-ink/75">{t('Tên món đồ')}
                    </label>
                    <span className="text-[10px] text-ink/35">{name.length}/80</span>
                  </div>
                  <input
                    ref={nameInput}
                    id="garment-name"
                    value={name}
                    onChange={(event) => setName(event.target.value)}
                    maxLength={80}
                    placeholder={categoryExamples[category]}
                    className="w-full rounded-xl border border-black/10 bg-white px-3.5 py-2 text-xs outline-none transition placeholder:text-ink/25 focus:border-sage-500 focus:ring-4 focus:ring-sage-100"
                  />
                </div>

                <div className="space-y-2">
                  <input
                    ref={frontInput}
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    className="sr-only"
                    onChange={(event) => pickFile('front', event)}
                  />
                  <input
                    ref={backInput}
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    className="sr-only"
                    onChange={(event) => pickFile('back', event)}
                  />
                  <p className="text-xs font-bold text-ink/75">{t('Ảnh món đồ')}</p>
                  <ExtractCreditsLine credits={credits} />
                  <button
                    type="button"
                    onClick={() => frontInput.current?.click()}
                    className={
                      'flex w-full items-center justify-between rounded-xl border p-2.5 text-left transition focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-sage-100 ' +
                      (frontFile
                        ? 'border-sage-400 bg-sage-50/70'
                        : 'border-black/10 bg-white hover:border-black/25')
                    }
                  >
                    <span className="flex min-w-0 items-center gap-2.5 text-xs font-semibold text-ink">
                      <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-sage-100 text-sage-700">
                        {frontFile ? <Check size={15} /> : <Upload size={14} />}
                      </span>
                      <span>{t('Mặt trước / Ảnh phối')}{' '}<span className="text-coral">*</span>
                        <span className="mt-0.5 block max-w-[145px] truncate text-[9px] font-normal text-ink/40">
                          {frontFile?.name ?? t('JPG, PNG hoặc WebP')}
                        </span>
                      </span>
                    </span>
                    <span className="shrink-0 text-[10px] font-semibold text-sage-700">
                      {frontFile ? t('Đổi ảnh') : t('Chọn ảnh')}
                    </span>
                  </button>
                  {duplicateOf.length > 0 && (
                    <p role="status" className="rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-[11px] leading-4 text-amber-900 dark:border-amber-300/25 dark:bg-amber-300/10 dark:text-amber-100">
                      {t('Ảnh này giống món “{0}” đã có trong tủ. Bạn vẫn có thể thêm tiếp.', duplicateOf.map(item => item.name).join('”, “'))}
                    </p>
                  )}
                  <button
                    type="button"
                    onClick={() => backInput.current?.click()}
                    className={
                      'flex w-full items-center justify-between rounded-xl border p-2.5 text-left transition focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-sage-100 ' +
                      (backFile
                        ? 'border-sage-400 bg-sage-50/70'
                        : 'border-black/10 bg-white hover:border-black/25')
                    }
                  >
                    <span className="flex min-w-0 items-center gap-2.5 text-xs font-semibold text-ink">
                      <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-black/[0.04] text-ink/55">
                        {backFile ? <Check size={15} /> : <Upload size={14} />}
                      </span>
                      <span>{t('Mặt sau')}<span className="mt-0.5 block max-w-[145px] truncate text-[9px] font-normal text-ink/40">
                          {backFile?.name ?? t('Không bắt buộc')}
                        </span>
                      </span>
                    </span>
                    <span className="shrink-0 text-[10px] font-semibold text-sage-700">
                      {backFile ? t('Đổi ảnh') : t('Chọn ảnh')}
                    </span>
                  </button>
                </div>

                <div role="radiogroup" aria-labelledby="garment-category-label">
                  <p id="garment-category-label" className="mb-1.5 text-xs font-bold text-ink/75">{t('Loại đồ')}</p>
                  <div className="grid grid-cols-3 gap-1.5">
                    {(Object.keys(garmentCategoryLabels) as GarmentCategory[]).map((value) => (
                      <button
                        key={value}
                        type="button"
                        role="radio"
                        aria-checked={category === value}
                        disabled={isRemoving || isSaving}
                        onClick={() => setCategory(value)}
                        className={
                          'truncate rounded-lg border px-2 py-1.5 text-[11px] font-semibold transition focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-sage-100 disabled:opacity-50 ' +
                          (category === value
                            ? 'border-sage-500 bg-sage-100 text-sage-800'
                            : 'border-black/10 bg-white text-ink/65 hover:border-black/25')
                        }
                      >
                        {garmentCategoryLabels[value]}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              <div className="pt-2">
                <button
                  type="button"
                  onClick={() => void removeBackgrounds()}
                  disabled={!frontFile || isRemoving || isSaving}
                  className={
                    'group relative flex w-full items-center justify-center gap-2 overflow-hidden rounded-2xl px-4 py-3 text-xs font-bold text-white transition focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-violet-200 disabled:cursor-not-allowed disabled:opacity-40 disabled:shadow-none ' +
                    (isRemoving
                      ? 'bg-gradient-to-r from-violet-600 via-indigo-600 to-violet-600 shadow-md cursor-wait before:absolute before:inset-0 before:-translate-x-full before:animate-[shimmer_1.8s_infinite] before:bg-gradient-to-r before:from-transparent before:via-white/20 before:to-transparent'
                      : 'bg-gradient-to-r from-violet-600 to-indigo-600 shadow-[0_8px_20px_rgba(99,102,241,0.22)] hover:opacity-95 hover:shadow-[0_10px_24px_rgba(99,102,241,0.32)]')
                  }
                >
                  {isRemoving ? (
                    <div className="flex items-center gap-2.5">
                      <span className="flex items-center gap-1">
                        <span className="size-1.5 rounded-full bg-white animate-bounce [animation-delay:-0.3s]" />
                        <span className="size-1.5 rounded-full bg-white animate-bounce [animation-delay:-0.15s]" />
                        <span className="size-1.5 rounded-full bg-white animate-bounce" />
                      </span>
                      <span className="tracking-wide">{t('Đang tách nền…')}</span>
                    </div>
                  ) : (
                    <>
                      <span>{frontProcessed ? t('Tách nền lại') : t('Tách nền')}</span>
                    </>
                  )}
                </button>
                {isRemoving && <p className="mt-2 text-center text-[10.5px] leading-4 text-ink/50">{t('Có thể đóng cửa sổ hoặc tải lại trang, kết quả vẫn được giữ lại ở đây.')}</p>}
              </div>
            </div>

            {/* Cột phải: 4 thẻ xem trước, chỉ cột này cuộn */}
            <div className="flex h-auto min-w-0 flex-col space-y-4 overflow-visible pr-0 lg:h-full lg:overflow-y-auto lg:pr-1 scrollbar-thin">
              <MultiPhotoPicker
                disabled={!draftLoaded || isRemoving || isSaving}
                remaining={wardrobePhotoBatchLimit - queuedPhotos.length - Number(Boolean(frontFile))}
                current={Boolean(frontFile || backFile)}
                pending={queuedPhotos}
                notice={[queueNotice, storageFailed ? photoCopy.cacheFailed : ''].filter(Boolean).join(' ')}
                language={language}
                restore={Boolean(draftKey) && !storageFailed}
                onFiles={addPhotos}
                onSkip={() => { nextPhoto() }}
                onClear={() => {
                  reset()
                  setQueuedPhotos([])
                  setQueueNotice('')
                  void persistPhotos({ front: null, back: null, pending: [] })
                }}
              />
              <div className="grid min-h-0 flex-1 grid-cols-2 gap-3 sm:min-h-[360px] sm:gap-4">
                <PreviewCard
                  label={t('Trước · Gốc')}
                  url={frontOriginalUrl}
                  emptyText={t('Chưa có ảnh')}
                  onZoom={() => frontOriginalUrl && setZoomImage({ url: frontOriginalUrl, title: t('Trước · Gốc') })}
                />
                <PreviewCard
                  label={t('Trước · Đã tách')}
                  url={frontProcessedUrl}
                  emptyText={t('Bấm “Tách nền”')}
                  onZoom={() => frontProcessedUrl && setZoomImage({ url: frontProcessedUrl, title: t('Trước · Đã tách') })}
                />
                <PreviewCard
                  label={t('Sau · Gốc')}
                  url={backOriginalUrl}
                  emptyText={t('Không bắt buộc')}
                  onZoom={() => backOriginalUrl && setZoomImage({ url: backOriginalUrl, title: t('Sau · Gốc') })}
                />
                <PreviewCard
                  label={t('Sau · Đã tách')}
                  url={backProcessedUrl}
                  emptyText={t('Không bắt buộc')}
                  onZoom={() => backProcessedUrl && setZoomImage({ url: backProcessedUrl, title: t('Sau · Đã tách') })}
                />
              </div>

              <ExtractedGarmentGrid
                items={extractedItems}
                primaryBlob={frontProcessed}
                defaultCategory={category}
                isSaving={isSaving}
                onSaveAll={() => void saveAllExtracted()}
                onToggle={toggleSelectCard}
                onNameChange={updateCardName}
                onCategoryChange={updateCardCategory}
                onMakePrimary={applyCardToForm}
                onZoom={setZoomImage}
              />

              {error && (
                <div
                  className="rounded-2xl border border-red-100 bg-red-50 px-4 py-3 text-xs leading-5 text-red-700"
                  role="alert"
                >
                  {error}
                </div>
              )}
            </div>
          </div>

          <footer className="flex shrink-0 items-center justify-between gap-3 border-t border-black/[0.055] bg-white/95 px-4 pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-3 backdrop-blur-xl sm:px-8 sm:py-4">
            <div className="ml-auto flex w-full items-center gap-2 sm:w-auto sm:gap-3">
              <button
                type="submit"
                disabled={!frontProcessed || isRemoving || isSaving}
                className="flex min-w-0 flex-1 items-center justify-center gap-2 rounded-full bg-ink px-5 py-3 text-xs font-bold text-white shadow-[0_10px_24px_rgba(23,33,29,0.18)] transition hover:-translate-y-0.5 hover:bg-sage-800 disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:translate-y-0 sm:min-w-36 sm:flex-none sm:px-6"
              >
                {isSaving && <LoaderCircle size={15} className="animate-spin" />}
                <span>{isSaving ? t('Đang lưu') : t('Lưu món đồ')}</span>
              </button>
            </div>
          </footer>
        </form>
      </section>

      {zoomImage && (
        <GarmentPreviewLightbox
          image={zoomImage}
          garmentName={name}
          categoryLabel={categoryLabel}
          onClose={() => setZoomImage(null)}
        />
      )}
    </div>
  )
}
