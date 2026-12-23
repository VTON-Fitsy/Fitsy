import { resolve } from 'node:path'
import { Worker } from 'node:worker_threads'
import sharp from 'sharp'
import { judgeFaces, type DetectedFace, type PhotoIssue } from './photo-issue.js'

export interface PhotoCheck {
  /** Vấn đề của ảnh toàn thân; null khi ảnh ổn hoặc không kiểm tra được. Không bao giờ ném lỗi. */
  check(image: Buffer): Promise<PhotoIssue | null>
}

// Bản build chỉ có .js nên file model đọc theo thư mục gốc dự án.
const MODEL_PATH = resolve(process.cwd(), 'server/photo-check/face_detection_yunet_2023mar.onnx')
const WORKER_URL = new URL(import.meta.url.endsWith('.ts') ? './face-worker.ts' : './face-worker.js', import.meta.url)
const SIDE = 640
const IDLE_MS = 5 * 60_000
/** CPU của gói miễn phí rất yếu: lần đầu phải nạp WASM nên chờ rộng tay. */
const TIMEOUT_MS = 30_000

type Reply = { id: number; faces?: DetectedFace[]; error?: string }

/**
 * Tìm khuôn mặt trong ảnh toàn thân bằng YuNet chạy ngay trên máy chủ: không gửi ảnh đi đâu, không tốn phí.
 * Thêm khoảng 100 MB RAM (cao điểm 140 MB) khi đang chạy, nên bỏ qua khi tiến trình đã dùng quá `maxRssMb`.
 */
export class FacePhotoCheck implements PhotoCheck {
  private worker: Worker | null = null
  private idleTimer: NodeJS.Timeout | undefined
  private nextId = 0
  private readonly waiting = new Map<number, { done: (faces: DetectedFace[]) => void; fail: (error: Error) => void }>()

  constructor(private readonly maxRssMb = 300) {}

  async check(image: Buffer): Promise<PhotoIssue | null> {
    if (process.memoryUsage.rss() > this.maxRssMb * 1024 * 1024) return null
    try {
      const pixels = await sharp(image)
        .flatten({ background: '#ffffff' })
        .resize(SIDE, SIDE, { fit: 'contain', position: 'left top', background: '#000000' })
        .toColourspace('srgb')
        .removeAlpha()
        .raw()
        .toBuffer()
      return judgeFaces(await this.detect(new Uint8Array(pixels)))
    } catch (error) {
      console.warn(`[photo-check] Bỏ qua kiểm tra ảnh: ${error instanceof Error ? error.message : 'unknown'}`)
      return null
    }
  }

  stop(reason = 'stopped') {
    clearTimeout(this.idleTimer)
    const worker = this.worker
    this.worker = null
    for (const { fail } of this.waiting.values()) fail(new Error(reason))
    this.waiting.clear()
    void worker?.terminate()
  }

  private detect(pixels: Uint8Array): Promise<DetectedFace[]> {
    clearTimeout(this.idleTimer)
    const worker = this.worker ??= this.start()
    const id = this.nextId++
    return new Promise((resolveFaces, reject) => {
      const timer = setTimeout(() => this.stop('timeout'), TIMEOUT_MS)
      const settle = () => {
        clearTimeout(timer)
        this.waiting.delete(id)
        if (this.waiting.size === 0) {
          this.idleTimer = setTimeout(() => this.stop('idle'), IDLE_MS)
          this.idleTimer.unref()
        }
      }
      this.waiting.set(id, {
        done: (faces) => { settle(); resolveFaces(faces) },
        fail: (error) => { settle(); reject(error) },
      })
      worker.postMessage({ id, pixels }, [pixels.buffer as ArrayBuffer])
    })
  }

  private start(): Worker {
    const worker = new Worker(WORKER_URL, { workerData: { modelPath: MODEL_PATH, side: SIDE } })
    worker.unref()
    worker.on('message', (reply: Reply) => {
      const task = this.waiting.get(reply.id)
      if (reply.faces) task?.done(reply.faces)
      else task?.fail(new Error(reply.error ?? 'unknown'))
    })
    worker.on('error', (error) => { if (this.worker === worker) this.stop(error instanceof Error ? error.message : 'worker error') })
    return worker
  }
}
