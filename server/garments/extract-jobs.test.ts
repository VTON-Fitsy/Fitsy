import { describe, expect, it, vi } from 'vitest'
import { AuthError } from '../auth/auth-service.js'
import { MemoryGenerationRequestStore } from '../services/generation-requests.js'
import { drainExtractJobs, ExtractJobRegistry } from './extract-jobs.js'

const settle = () => new Promise((resolve) => setTimeout(resolve, 0))

describe('ExtractJobRegistry', () => {
  it('chạy nền, máy khác dùng chung kho cũng trả được kết quả cho đúng chủ lượt', async () => {
    const store = new MemoryGenerationRequestStore()
    const jobs = new ExtractJobRegistry<{ items: string[] }>(store)
    const otherInstance = new ExtractJobRegistry<{ items: string[] }>(store)
    let finish!: (value: { items: string[] }) => void
    const id = await jobs.start('user-1', () => new Promise((resolve) => { finish = resolve }))
    expect(await otherInstance.get('user-1', id)).toEqual({ status: 'running' })
    expect(await otherInstance.get('user-2', id)).toBeNull()
    finish({ items: ['áo'] })
    await settle()
    expect(await otherInstance.get('user-1', id)).toEqual({ status: 'done', result: { items: ['áo'] } })
  })

  it('lỗi đã biết giữ mã và lời nhắn cho người dùng', async () => {
    const jobs = new ExtractJobRegistry<object>(new MemoryGenerationRequestStore())
    const id = await jobs.start('user-1', async () => { throw new AuthError(402, 'Bạn đã dùng hết lượt tạo ảnh.') })
    await settle()
    expect(await jobs.get('user-1', id)).toEqual({ status: 'failed', statusCode: 402, message: 'Bạn đã dùng hết lượt tạo ảnh.' })
  })

  it('lượt bị ngắt thành lỗi khi job dọn đóng lại', async () => {
    const store = new MemoryGenerationRequestStore()
    const jobs = new ExtractJobRegistry<object>(store)
    let finish!: (value: object) => void
    const id = await jobs.start('user-1', () => new Promise((resolve) => { finish = resolve }))
    await store.failStale(0, 503, { message: 'Lượt bị gián đoạn.' })
    expect(await jobs.get('user-1', id)).toEqual({ status: 'failed', statusCode: 503, message: 'Lượt bị gián đoạn.' })
    finish({})
    await settle()
  })

  it('tắt máy chủ: chờ lượt đang chạy ghi xong, lượt quá hạn chờ thì đóng thành lỗi ngay', async () => {
    const store = new MemoryGenerationRequestStore()
    const jobs = new ExtractJobRegistry<{ items: string[] }>(store)
    const finishing = await jobs.start('user-1', () => new Promise((resolve) => setTimeout(() => resolve({ items: ['áo'] }), 50)))
    let finishLate!: (value: { items: string[] }) => void
    const stuck = await jobs.start('user-1', () => new Promise((resolve) => { finishLate = resolve }))
    await drainExtractJobs(300)
    const nextInstance = new ExtractJobRegistry<{ items: string[] }>(store)
    expect(await nextInstance.get('user-1', finishing)).toEqual({ status: 'done', result: { items: ['áo'] } })
    expect(await nextInstance.get('user-1', stuck)).toMatchObject({ status: 'failed', statusCode: 503 })
    finishLate({ items: ['muộn'] })
    await settle()
    expect(await nextInstance.get('user-1', stuck)).toMatchObject({ status: 'failed', statusCode: 503 })
  })

  it('kết quả hết hạn sau một giờ', async () => {
    let now = 0
    const jobs = new ExtractJobRegistry<object>(new MemoryGenerationRequestStore(), () => now)
    const id = await jobs.start('user-1', async () => ({}))
    await settle()
    now = 59 * 60 * 1000
    expect(await jobs.get('user-1', id)).toMatchObject({ status: 'done' })
    now = 61 * 60 * 1000
    expect(await jobs.get('user-1', id)).toBeNull()
  })

  it('không ghi được lượt thì không chạy AI', async () => {
    const store = new MemoryGenerationRequestStore()
    vi.spyOn(store, 'claim').mockRejectedValueOnce(new Error('database down'))
    const run = vi.fn(async () => ({}))
    await expect(new ExtractJobRegistry<object>(store).start('user-1', run)).rejects.toThrow('database down')
    expect(run).not.toHaveBeenCalled()
  })
})
