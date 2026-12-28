// @vitest-environment node
import express, { type ErrorRequestHandler } from 'express'
import multer from 'multer'
import type { Server } from 'node:http'
import type { AddressInfo } from 'node:net'
import sharp from 'sharp'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { AuthError } from '../auth/auth-service.js'
import type { PublicUser } from '../auth/auth-store.js'
import { CreditService } from '../credits/credit-service.js'
import { MemoryCreditRepository } from '../credits/memory-credit-repository.js'
import { PlanService } from '../plans/plan-service.js'
import type { SocialService } from '../social/social-service.js'
import { MemoryGenerationRequestStore } from '../services/generation-requests.js'
import type { ImageStorage } from '../storage/image-storage.js'
import type { ExtractedGarment, ExtractTargetsOptions, GarmentExtractorService } from './garment-extractor.js'
import type { GarmentRecord } from './garment.js'
import { sanitizeGarmentAttributes } from './garment-attributes.js'
import { createGarmentRouter } from './router.js'
import { SqliteGarmentRepository } from './sqlite-garment-repository.js'

const user: PublicUser = { id: 'user-1', email: 'u@example.com', displayName: 'Lan', createdAt: '2026-01-01T00:00:00.000Z', role: 'user', status: 'active' }

const extracted = (key: string): ExtractedGarment => ({
  id: key, category: 'tops', name: `Áo ${key}`, description: '', studioImageUrl: `/uploads/${key}`, isAiGenerated: true,
  attributes: sanitizeGarmentAttributes(null, 'tops', 'inferred'),
})

type ExtractStub = (options: ExtractTargetsOptions) => ExtractedGarment[]

describe('garment router', () => {
  let server: Server | null = null
  let repository: SqliteGarmentRepository | null = null
  afterEach(async () => {
    if (server) await new Promise<void>(resolve => server!.close(() => resolve()))
    server = null
    repository?.close()
    repository = null
  })

  const start = async (extract: ExtractStub, trackTemporaryImage = vi.fn(async () => undefined)) => {
    const garments = new SqliteGarmentRepository(':memory:')
    repository = garments
    const images = { save: async () => 'photo.png', publicUrl: (key: string) => `/uploads/${key}` } as unknown as ImageStorage
    const requested: ExtractTargetsOptions[] = []
    const extractor = {
      extractWithReport: async (_buffer: Buffer, _mimeType: string, _category: string, options: ExtractTargetsOptions) => {
        requested.push(options)
        return { items: extract(options), failed: [] }
      },
    } as unknown as GarmentExtractorService
    const plans = new PlanService({ getPlan: () => 'pro', close: () => undefined })
    const credits = new CreditService(new MemoryCreditRepository(), plans)
    const enqueue = vi.fn(async (_keys: Iterable<string>, _reason: string) => undefined)
    const app = express()
    app.use(express.json())
    app.use((request, _response, next) => { request.authUser = user; next() })
    app.use('/api/garments', createGarmentRouter(garments, images, extractor, { trackTemporaryImage } as unknown as SocialService, plans, undefined, credits, { enqueue }))
    const errorHandler: ErrorRequestHandler = (error, _request, response, _next) => {
      response.status(error instanceof AuthError ? error.statusCode : error instanceof multer.MulterError ? 400 : 500).json({ message: 'error' })
    }
    app.use(errorHandler)
    server = app.listen(0)
    await new Promise<void>(resolve => server!.once('listening', () => resolve()))
    const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}/api/garments`
    const send = async (path: string, fields: Record<string, string> = {}, file?: Blob, key?: string) => {
      const form = new FormData()
      for (const [name, value] of Object.entries(fields)) form.set(name, value)
      const photo = await sharp({ create: { width: 40, height: 60, channels: 3, background: '#336699' } }).png().toBuffer()
      form.set('file', file ?? new Blob([new Uint8Array(photo)], { type: 'image/png' }), 'photo.png')
      return fetch(base + path, { method: 'POST', body: form, headers: key ? { 'Idempotency-Key': key } : {} })
    }
    const remaining = async () => (await credits.status(user)).remaining
    return { base, garments, images, send, requested, enqueue, credits, remaining, trackTemporaryImage }
  }

  it('từ chối đọc ảnh, kiểm tra ảnh trùng hoặc sửa tủ đồ từ phiên tài khoản cũ', async () => {
    const app = await start(() => [])
    const headers = { 'X-Fitsy-Account': 'old-user' }
    for (const [method, path] of [
      ['GET', '/ai-extract/jobs/job1'], ['POST', '/duplicate-check'],
      ['POST', '/ai-extract'], ['PATCH', '/garment1'], ['DELETE', '/garment1'],
    ] as const) {
      expect((await fetch(app.base + path, { method, headers })).status).toBe(409)
    }
    expect(app.requested).toHaveLength(0)
    expect(await app.remaining()).toBe(5)
  })

  it('giữ nhãn theo từng món, lọc nhãn không hợp lệ và bỏ kiểu đồ không khớp khi đổi nhóm', async () => {
    const { base, garments } = await start(() => [])
    const form = new FormData()
    const buffer = await sharp({ create: { width: 128, height: 128, channels: 3, background: '#333333' } }).png().toBuffer()
    const image = new Blob([new Uint8Array(buffer)], { type: 'image/png' })
    form.set('frontOriginal', image, 'photo.png')
    form.set('frontProcessed', image, 'photo.png')
    form.set('category', 'tops')
    form.set('name', 'Áo')
    form.set('itemType', 'polo')
    form.set('tags', JSON.stringify(['work', 'work', 'wrong', 'cotton', 'evening', 'silk', 'linen', 'sport', 'travel']))
    form.set('attributes', JSON.stringify({ setId: 'set-1', colors: ['black'] }))
    const created = await fetch(base, { method: 'POST', body: form })
    expect(created.status).toBe(201)
    const { id } = await created.json() as { id: string }
    expect(garments.findById(user.id, id)?.attributes).toMatchObject({
      setId: 'set-1', colors: ['black'], itemType: 'polo', tags: ['work', 'cotton', 'evening', 'silk', 'linen', 'sport'],
    })
    const patch = (changes: object) => fetch(base + '/' + id, {
      method: 'PATCH', headers: { 'content-type': 'application/json' }, body: JSON.stringify(changes),
    })
    expect((await patch({ tags: ['travel'] })).status).toBe(200)
    expect(garments.findById(user.id, id)?.attributes).toMatchObject({ itemType: 'polo', tags: ['travel'] })
    expect((await patch({ category: 'shoes' })).status).toBe(200)
    const updated = garments.findById(user.id, id)?.attributes
    expect(updated).toMatchObject({ tags: ['travel'], setId: 'set-1' })
    expect(updated?.itemType).toBeUndefined()
    expect((await patch({ itemType: 'shirt', tags: [] })).status).toBe(200)
    expect(garments.findById(user.id, id)?.attributes?.itemType).toBeUndefined()
    expect(garments.findById(user.id, id)?.attributes?.tags).toBeUndefined()
  })

  const stored = (id: string, changes: Partial<GarmentRecord> = {}): GarmentRecord => ({
    id, userId: user.id, name: id, category: 'tops', frontOriginalKey: `${id}-goc.jpg`, frontProcessedKey: `${id}.png`,
    backOriginalKey: null, backProcessedKey: null, createdAt: '2026-01-01T00:00:00.000Z', ...changes,
  })

  it('lấy màu từ bảng màu đã lưu, chỉ đọc ảnh của món chưa có bảng màu', async () => {
    const app = await start(() => [])
    const red = await sharp({ create: { width: 40, height: 40, channels: 3, background: '#c81e28' } }).png().toBuffer()
    const read = vi.fn(async (_key: string) => ({ buffer: red, mimeType: 'image/png' }))
    Object.assign(app.images, { read })
    app.garments.create(stored('co-mau', { attributes: { ...sanitizeGarmentAttributes(null, 'tops', 'inferred'), palette: [{ hex: '#1e3caa', share: 1 }] } }))
    app.garments.create(stored('chua-co'))

    const response = await fetch(app.base + '/colors')
    expect(response.status).toBe(200)
    const { items } = await response.json() as { items: Array<{ id: string; hex: string; name: string }> }
    expect(items.find((item) => item.id === 'co-mau')).toEqual({ id: 'co-mau', hex: '#1e3caa', name: 'Xanh dương' })
    expect(items.find((item) => item.id === 'chua-co')?.name).toBe('Đỏ')
    expect(read).toHaveBeenCalled()
    expect(read.mock.calls.every(([key]) => key.includes('chua-co'))).toBe(true)
  })

  it('xoá nhiều món: bỏ qua món của người khác, trả theo thứ tự gửi và dọn ảnh một lần', async () => {
    const app = await start(() => [])
    app.garments.create(stored('a', { backOriginalKey: 'a-sau-goc.jpg', backProcessedKey: 'a-sau.png' }))
    app.garments.create(stored('b', { frontOriginalKey: 'b.png' }))
    app.garments.create(stored('giu-lai'))
    app.garments.create(stored('cua-nguoi-khac', { userId: 'user-2' }))

    const response = await fetch(app.base + '/delete-many', {
      method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ ids: ['b', 'khong-co', 'cua-nguoi-khac', 'a', 'b'] }),
    })
    expect(response.status).toBe(200)
    expect(await response.json()).toEqual({ deleted: ['b', 'a'] })
    expect(app.garments.list(user.id).map((item) => item.id)).toEqual(['giu-lai'])
    expect(app.garments.list('user-2')).toHaveLength(1)
    expect(app.enqueue).toHaveBeenCalledTimes(1)
    const [keys, reason] = app.enqueue.mock.calls[0]!
    expect([...keys].sort()).toEqual(['a-goc.jpg', 'a-sau-goc.jpg', 'a-sau.png', 'a.png', 'b.png'])
    expect(reason).toBe('garment_deleted')
  })

  it('gửi lại cùng mã ảnh không tạo món trùng hay trừ lượt lần nữa', async () => {
    const app = await start(() => [extracted('shirt.webp'), extracted('jeans.webp')])
    const key = 'draft-001'
    const receipt = () => fetch(app.base + '/ai-extract/receipt', { headers: { 'Idempotency-Key': key } })
    expect(await (await receipt()).json()).toEqual({ status: 'missing' })
    const send = (count = '2') => app.send('/ai-extract', { persist: 'true', maxItems: count }, undefined, key)
    const original = await send()
    expect(original.status).toBe(200)
    expect(await (await receipt()).json()).toEqual({ status: 'saved' })
    const replay = await send()
    expect(replay.headers.get('Idempotency-Replayed')).toBe('true')
    expect(await replay.json()).toEqual(await original.json())
    expect((await send('1')).status).toBe(409)
    expect((await app.send('/ai-extract', { persist: 'true', maxItems: '2', output: 'crop' }, undefined, key)).status).toBe(409)
    expect(app.garments.count(user.id)).toBe(2)
    expect(await app.remaining()).toBe(3)
    expect(app.requested).toHaveLength(1)
  })

  it('chỉ cắt ảnh theo yêu cầu rõ ràng và vẫn áp dụng giới hạn của gói', async () => {
    const app = await start(() => [extracted('crop.webp')])
    expect((await app.send('/ai-extract', { output: 'unknown' })).status).toBe(400)
    expect((await app.send('/ai-extract', { output: 'crop', mode: 'single' })).status).toBe(400)
    expect((await app.send('/ai-extract', { output: 'crop', maxItems: '2' })).status).toBe(200)
    expect(app.requested).toHaveLength(1)
    expect(app.requested[0]).toMatchObject({ output: 'crop', maxItems: 2 })
    expect(await app.remaining()).toBe(4)
  })

  it('chỉ nhận ảnh mặt sau ở luồng một món, mỗi mặt trừ một lượt', async () => {
    const app = await start(() => [extracted('shirt.webp')])
    expect((await app.send('/ai-extract', { mode: 'single' })).status).toBe(200)
    expect((await app.send('/ai-extract', { mode: 'single', side: 'back' })).status).toBe(200)
    expect(app.requested.map(options => options.back)).toEqual([undefined, true])
    expect(await app.remaining()).toBe(3)
    expect((await app.send('/ai-extract', { maxItems: '1', side: 'back' })).status).toBe(200)
    expect(app.requested[2]!.back).toBeUndefined()
  })

  it('cho phép sửa tùy chọn ảnh chưa nhận diện được mà không làm mất lượt', async () => {
    const app = await start(options => options.maxItems === 1 ? [] : [extracted('shirt.webp')])
    const send = (count: string) => app.send('/ai-extract', { persist: 'true', maxItems: count }, undefined, 'draft-002')
    expect((await send('1')).status).toBe(200)
    expect(await app.remaining()).toBe(5)
    expect((await send('2')).status).toBe(200)
    expect(app.garments.count(user.id)).toBe(1)
    expect(await app.remaining()).toBe(4)
  })

  it('tách đồ xong chỉ trừ số món nhận được và ghi ảnh tạm để client lưu sau', async () => {
    const app = await start(() => [extracted('a.webp'), extracted('b.webp')])
    expect((await app.send('/ai-extract', { maxItems: '3' })).status).toBe(200)
    expect(app.requested[0]?.maxItems).toBe(3)
    expect(await app.remaining()).toBe(3)
    expect(app.trackTemporaryImage).toHaveBeenCalledTimes(2)
    expect(app.enqueue).not.toHaveBeenCalled()
  })

  it('lượt chạy nền trả kết quả qua mã lượt và chỉ trừ số món nhận được', async () => {
    const app = await start(() => [extracted('a.webp'), extracted('b.webp')])
    const response = await app.send('/ai-extract', { background: 'true' })
    expect(response.status).toBe(202)
    const { jobId } = await response.json() as { jobId: string }
    await app.credits.waitForExtractions(5_000)
    await vi.waitFor(async () => {
      const job = await (await fetch(`${app.base}/ai-extract/jobs/${jobId}`)).json() as { status: string; result: { items: unknown[] } }
      expect(job.status).toBe('done')
      expect(job.result.items).toHaveLength(2)
    })
    expect(await app.remaining()).toBe(3)
  })

  it('không ghi được lượt chạy nền thì không gọi AI và hoàn credit', async () => {
    const app = await start(() => [extracted('a.webp')])
    vi.spyOn(MemoryGenerationRequestStore.prototype, 'claim').mockRejectedValueOnce(new Error('database down'))
    expect((await app.send('/ai-extract', { background: 'true' })).status).toBe(500)
    expect(app.requested).toHaveLength(0)
    expect(await app.remaining()).toBe(5)
  })

  it('không ghi được món vào tủ thì xoá ảnh chưa ai dùng và hoàn credit', async () => {
    const app = await start(() => [extracted('a.webp'), extracted('b.webp')])
    const create = app.garments.createIfBelowLimit.bind(app.garments)
    vi.spyOn(app.garments, 'createIfBelowLimit')
      .mockImplementationOnce(create)
      .mockImplementationOnce(() => { throw new Error('foreign key') })
    expect((await app.send('/ai-extract', { persist: 'true' })).status).toBe(500)
    expect(app.enqueue).toHaveBeenCalledWith(['b.webp'], 'extraction_failed')
    expect(await app.remaining()).toBe(5)
  })

  it('lượt tách bị huỷ giữa chừng thì xoá các ảnh đã vẽ', async () => {
    const app = await start((options) => {
      options.onAbandoned?.([extracted('a.webp')])
      throw new Error('quota')
    })
    expect((await app.send('/ai-extract')).status).toBe(500)
    expect(app.enqueue).toHaveBeenCalledWith(['a.webp'], 'extraction_failed')
    expect(await app.remaining()).toBe(5)
  })

  it('kiểm tra trùng từ chối tệp không phải ảnh thật trước khi giải mã', async () => {
    const app = await start(() => [])
    const svg = new Blob(['<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10"/>'], { type: 'image/png' })
    expect((await app.send('/duplicate-check', {}, svg)).status).toBe(400)
    expect((await app.send('/duplicate-check')).status).toBe(200)
  })
})
