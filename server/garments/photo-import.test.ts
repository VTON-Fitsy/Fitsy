// @vitest-environment node
import type { Request, Response } from 'express'
import { describe, expect, it } from 'vitest'
import { MemoryGenerationRequestStore } from '../services/generation-requests.js'
import { claimPhotoImport } from './photo-import.js'

const image = Buffer.from('photo')
const request = (body: object = { mode: 'single', category: 'tops' }) => ({
  authUser: { id: 'user-1' }, body, get: () => 'draft-0001',
}) as unknown as Request

const reply = () => {
  const sent = { statusCode: 200, body: undefined as unknown }
  const response = {
    setHeader: () => response,
    status: (code: number) => { sent.statusCode = code; return response },
    json: (body: unknown) => { sent.body = body; return response },
  }
  return { sent, response: response as unknown as Response }
}

describe('claimPhotoImport', () => {
  it('lượt trước bị ngắt thì tách lại được đúng ảnh đó, hai lần bấm sát nhau chỉ một lần chạy', async () => {
    const store = new MemoryGenerationRequestStore()
    expect(await claimPhotoImport(store, request(), reply().response, image)).not.toBeNull()
    await store.failStale(0, 503, { code: 'generation_interrupted' })
    const [first, second] = [reply(), reply()]
    const claims = await Promise.all([first, second].map(({ response }) => claimPhotoImport(store, request(), response, image)))
    expect(claims.filter(Boolean)).toHaveLength(1)
    expect([first, second].filter(({ sent }) => sent.statusCode === 409)).toHaveLength(1)
  })

  it('đổi tuỳ chọn sau lượt bị ngắt cũng nhận lượt mới', async () => {
    const store = new MemoryGenerationRequestStore()
    await claimPhotoImport(store, request(), reply().response, image)
    await store.failStale(0, 503, { code: 'generation_interrupted' })
    expect(await claimPhotoImport(store, request({ mode: 'single', category: 'shoes' }), reply().response, image)).not.toBeNull()
  })

  it('lượt đang chạy hoặc đã xong thì không chạy lại', async () => {
    const store = new MemoryGenerationRequestStore()
    const claim = await claimPhotoImport(store, request(), reply().response, image)
    const pending = reply()
    expect(await claimPhotoImport(store, request(), pending.response, image)).toBeNull()
    expect(pending.sent.statusCode).toBe(409)
    await claim!.complete({ garments: ['áo'] })
    const replayed = reply()
    expect(await claimPhotoImport(store, request(), replayed.response, image)).toBeNull()
    expect(replayed.sent).toEqual({ statusCode: 200, body: { garments: ['áo'] } })
  })
})
