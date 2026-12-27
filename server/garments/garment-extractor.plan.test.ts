import sharp from 'sharp'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { isPaidUser } from '../providers/ai-provider-switch.js'
import type { ImageStorage } from '../storage/image-storage.js'
import { GarmentExtractorService } from './garment-extractor.js'

describe('gói trả phí dùng OpenRouter khi AI_PROVIDER=vilao', () => {
  beforeEach(() => {
    vi.spyOn(console, 'info').mockImplementation(() => undefined)
    vi.spyOn(console, 'warn').mockImplementation(() => undefined)
    vi.stubEnv('AI_PROVIDER', 'vilao')
  })
  afterEach(() => {
    vi.unstubAllEnvs()
    vi.restoreAllMocks()
  })

  /** Các máy chủ được gọi khi nhận diện + vẽ (một món, cả bộ) và đọc thuộc tính. */
  const hostsCalled = async (paidPlan: boolean) => {
    const photo = await sharp({ create: { width: 300, height: 300, channels: 3, background: '#888' } }).png().toBuffer()
    const urls: string[] = []
    const fetchImpl = (async (url: string) => {
      urls.push(url)
      return Response.json(url.includes('/chat/')
        ? { choices: [{ message: { content: JSON.stringify({ items: [{ category: 'tops', name: 'Áo', description: 'white shirt', box_2d: [0, 0, 900, 900] }] }) } }] }
        : { data: [{ b64_json: photo.toString('base64'), media_type: 'image/png' }] })
    }) as unknown as typeof fetch
    const images = { save: async () => ({ key: 'k', url: '/k' }), getPublicUrl: () => '/k' } as unknown as ImageStorage
    const extractor = new GarmentExtractorService(images, {
      openrouterApiKey: 'or', fluxModel: 'or-image', visionModel: 'or-vision', taggingModel: 'or-tag',
      vilaoApiKey: 'vi', vilaoTaggingModel: 'vi-tag', vilaoVisionModel: 'vi-vision',
      vilaoSingleItemImageModel: 'vi-single', vilaoOutfitItemImageModel: 'vi-outfit', fetchImpl,
    })
    await extractor.extractWithReport(photo, 'image/png', 'tops', { single: true, paidPlan })
    await extractor.extractWithReport(photo, 'image/png', 'tops', { paidPlan })
    await extractor.analyzeGarments([{ buffer: photo, mimeType: 'image/png', category: 'tops', fields: ['fit'] }], paidPlan)
    expect(urls).toHaveLength(5)
    return [...new Set(urls.map((url) => new URL(url).host))]
  }

  it('gói trả phí: mọi lời gọi đi OpenRouter', async () => {
    expect(await hostsCalled(true)).toEqual(['openrouter.ai'])
  })

  it('gói Free và admin: mọi lời gọi đi Vilao', async () => {
    expect(await hostsCalled(false)).toEqual(['api.vilao.ai'])
  })

  it('công tắc để trống: gói trả phí vẫn theo biến VILAO_* như cũ', async () => {
    vi.stubEnv('AI_PROVIDER', '')
    expect(await hostsCalled(true)).toEqual(['api.vilao.ai'])
  })

  it('admin không tính là gói trả phí', () => {
    expect([isPaidUser('max', 'admin'), isPaidUser('free', 'user'), isPaidUser('plus', 'user')]).toEqual([false, false, true])
  })
})
