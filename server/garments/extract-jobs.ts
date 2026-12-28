import { randomUUID } from 'node:crypto'
import { AuthError } from '../auth/auth-service.js'
import { AiQueueBusyError } from '../providers/ai-concurrency.js'
import { ImageProviderError } from '../providers/image-provider-error.js'
import { reportError } from '../observability.js'
import type { GenerationRequestStore } from '../services/generation-requests.js'

export type ExtractJobView<T> =
  | { status: 'running' }
  | { status: 'done'; result: T }
  | { status: 'failed'; statusCode: number; message: string }

/** Kết quả giữ lại sau khi xong, đủ để người dùng mở lại cửa sổ hoặc tải lại trang rồi nhận về. */
const FINISHED_TTL_MS = 60 * 60 * 1000
const SAVE_RETRY_DELAYS_MS = [500, 2_000]
const FAILED_MESSAGE = 'Máy chủ gặp lỗi. Vui lòng thử lại.'
const INTERRUPTED_MESSAGE = 'Máy chủ vừa khởi động lại khi đang tách đồ. Lượt sẽ được hoàn sau ít phút. Vui lòng tách lại.'

/** Tiền tố riêng để không lẫn với Idempotency-Key của thử đồ, và để job dọn biết đây không phải lượt thử đồ. */
export const EXTRACT_JOB_KEY_PREFIX = 'extract:'

type StoredBody<T> = { result?: T; message?: string; expiresAt?: number } | null

/** Lượt của tiến trình này chưa ghi xong kết quả, kèm hàm đóng lượt thành lỗi. */
const unfinished = new Map<string, () => Promise<void>>()

/**
 * Gọi khi tắt máy chủ, trước khi đóng database: chờ các lượt đang chạy ghi xong kết quả, tối đa `maxWaitMs`.
 * Lượt nào vẫn chưa xong thì đóng thành lỗi ngay, để web báo tách lại thay vì chờ job dọn sau 15 phút.
 */
export async function drainExtractJobs(maxWaitMs: number): Promise<void> {
  const deadline = Date.now() + maxWaitMs
  while (unfinished.size && Date.now() < deadline) await new Promise(resolve => setTimeout(resolve, 200))
  await Promise.all([...unfinished.values()].map(interrupt => interrupt()))
}

const failure = (error: unknown): { statusCode: number; message: string } => {
  if (error instanceof ImageProviderError) return { statusCode: error.statusCode, message: error.publicMessage }
  if (error instanceof AuthError) return { statusCode: error.statusCode, message: error.publicMessage }
  if (error instanceof AiQueueBusyError) return { statusCode: 503, message: error.message }
  reportError(error, { source: 'ai-extract-job' })
  return { statusCode: 500, message: FAILED_MESSAGE }
}

/**
 * Lượt tách đồ chạy nền trong tiến trình máy chủ: request trả mã lượt ngay, client hỏi lại trạng thái.
 * Trạng thái nằm trong generation_requests nên hỏi máy nào cũng được, và kết quả đã xong không mất khi khởi động lại.
 * Lượt bị ngắt khi deploy do `drainExtractJobs` đóng thành lỗi; máy chủ chết đột ngột thì `failStale` (server/index.ts) đóng.
 */
export class ExtractJobRegistry<T> {
  constructor(
    private readonly store: GenerationRequestStore,
    private readonly now: () => number = Date.now,
  ) {}

  /** Ném lỗi khi chưa ghi được lượt vào kho; lúc đó `run` chưa hề chạy. */
  async start(userId: string, run: () => Promise<T>): Promise<string> {
    const id = randomUUID()
    await this.store.claim(userId, EXTRACT_JOB_KEY_PREFIX + id, 'extract')
    unfinished.set(id, () => this.save(userId, id, 503, { message: INTERRUPTED_MESSAGE, expiresAt: this.now() + FINISHED_TTL_MS }))
    void run().then(
      (result) => this.save(userId, id, 200, { result, expiresAt: this.now() + FINISHED_TTL_MS }),
      (error: unknown) => {
        const { statusCode, message } = failure(error)
        return this.save(userId, id, statusCode, { message, expiresAt: this.now() + FINISHED_TTL_MS })
      },
    ).finally(() => unfinished.delete(id))
    return id
  }

  /** Chỉ chủ lượt mới xem được; lượt lạ, của người khác hoặc đã hết hạn đều trả null. */
  async get(userId: string, id: string): Promise<ExtractJobView<T> | null> {
    const job = await this.store.find(userId, EXTRACT_JOB_KEY_PREFIX + id)
    if (!job) return null
    if (job.status === null) return { status: 'running' }
    const body = job.body as StoredBody<T>
    if (body?.expiresAt !== undefined && body.expiresAt <= this.now()) return null
    return job.status === 200
      ? { status: 'done', result: body?.result as T }
      : { status: 'failed', statusCode: job.status, message: body?.message ?? FAILED_MESSAGE }
  }

  /** AI đã chạy và đã tính lượt, nên database chập chờn thì thử lại thay vì bỏ kết quả. */
  private async save(userId: string, id: string, status: number, body: StoredBody<T>): Promise<void> {
    for (let attempt = 0; ; attempt += 1) {
      try {
        await this.store.complete(userId, EXTRACT_JOB_KEY_PREFIX + id, status, body)
        return
      } catch (error) {
        const delay = SAVE_RETRY_DELAYS_MS[attempt]
        if (delay === undefined) {
          reportError(error, { source: 'ai-extract-job-save' })
          return
        }
        await new Promise((resolve) => setTimeout(resolve, delay))
      }
    }
  }
}
