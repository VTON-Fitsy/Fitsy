import sharp from 'sharp'
import type { ImageStorage } from './image-storage.js'

/** Chiều rộng ảnh thu nhỏ được phép xin qua `/uploads/:key?w=`. */
export const THUMBNAIL_WIDTHS = [160, 320, 640] as const
export type ThumbnailWidth = (typeof THUMBNAIL_WIDTHS)[number]

export const isThumbnailWidth = (value: unknown): value is ThumbnailWidth =>
  THUMBNAIL_WIDTHS.includes(Number(value) as ThumbnailWidth)

/** Khoá ảnh thu nhỏ suy ra từ khoá gốc, nên không cần thêm cột nào trong database. */
export const thumbnailKey = (key: string, width: ThumbnailWidth) =>
  `${key.replace(/\.[a-z0-9]+$/i, '')}__w${width}.webp`

export const isThumbnailKey = (key: string) => /__w\d+\.webp$/.test(key)

/** Mọi biến thể thu nhỏ có thể có của một ảnh gốc (để xoá kèm khi xoá ảnh gốc). */
export const thumbnailKeysOf = (key: string) => (isThumbnailKey(key) ? [] : THUMBNAIL_WIDTHS.map(width => thumbnailKey(key, width)))

/**
 * Ảnh thu nhỏ WebP tạo lần đầu có người xem rồi lưu cạnh ảnh gốc. Màn lưới (tủ đồ, outfit)
 * tải ảnh vài chục KB thay vì ảnh gốc hàng trăm KB. Giới hạn số ảnh resize cùng lúc để
 * một trang đầy thumbnail không chiếm hết CPU của máy chủ nhỏ.
 */
export class ThumbnailService {
  private readonly known = new Set<string>()
  private readonly inflight = new Map<string, Promise<string>>()
  private active = 0
  private readonly waiting: Array<() => void> = []

  constructor(
    private readonly images: ImageStorage,
    private readonly maxConcurrent = 2,
    private readonly maxKnown = 50_000,
  ) {}

  get supported() {
    return Boolean(this.images.saveWithKey && this.images.exists)
  }

  /** Trả khoá ảnh thu nhỏ, tạo nếu chưa có. Lỗi (ảnh gốc hỏng, storage lỗi) thì ném ra để nơi gọi dùng ảnh gốc. */
  ensure(key: string, width: ThumbnailWidth): Promise<string> {
    const target = thumbnailKey(key, width)
    if (this.known.has(target)) return Promise.resolve(target)
    const pending = this.inflight.get(target)
    if (pending) return pending
    const job = this.create(key, target, width).finally(() => this.inflight.delete(target))
    this.inflight.set(target, job)
    return job
  }

  private async create(key: string, target: string, width: ThumbnailWidth): Promise<string> {
    if (!this.images.saveWithKey || !this.images.exists) throw new Error('Storage không hỗ trợ ảnh thu nhỏ.')
    if (!(await this.images.exists(target))) {
      await this.acquire()
      try {
        const original = await this.images.read(key)
        const buffer = await sharp(original.buffer, { limitInputPixels: 40_000_000 })
          .rotate()
          .resize({ width, withoutEnlargement: true })
          .webp({ quality: 74, alphaQuality: 80, effort: 3 })
          .toBuffer()
        await this.images.saveWithKey(target, buffer, 'image/webp')
      } finally {
        this.release()
      }
    }
    if (this.known.size >= this.maxKnown) this.known.delete(this.known.values().next().value as string)
    this.known.add(target)
    return target
  }

  private acquire(): Promise<void> {
    if (this.active < this.maxConcurrent) {
      this.active += 1
      return Promise.resolve()
    }
    return new Promise(resolve => this.waiting.push(() => { this.active += 1; resolve() }))
  }

  private release() {
    this.active -= 1
    this.waiting.shift()?.()
  }
}
