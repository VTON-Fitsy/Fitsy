import { describe, expect, it, vi } from 'vitest'
import sharp from 'sharp'
import { cropGarmentBox, GarmentExtractorService } from './garment-extractor.js'
import type { ImageStorage } from '../storage/image-storage.js'

const makePhoto = async () => {
  const patches = Array.from({ length: 4 }, (_, index) => ({
    input: { create: { width: 100, height: 100, channels: 3 as const, background: ['#ff0000', '#0000ff', '#00ff00', '#ff00ff'][index]! } },
    left: index % 2 * 100,
    top: Math.floor(index / 2) * 100,
  }))
  return sharp({ create: { width: 200, height: 200, channels: 3, background: '#ffffff' } })
    .composite(patches).png().toBuffer()
}

function testStorage() {
  const files: Buffer[] = []
  const storage: ImageStorage = {
    async save(bytes) { files.push(bytes); return String(files.length) },
    publicUrl: key => '/uploads/' + key,
    read: vi.fn(),
    delete: vi.fn(),
  }
  return { files, storage }
}

function visionResponse(items: unknown[]) {
  return Response.json({ choices: [{ message: { content: JSON.stringify({ items }) } }] })
}

describe('Tách nhiều món từ cùng một ảnh', () => {
  it('giữ từng vùng màu, hai món cùng loại và nhãn riêng, không gọi model tạo ảnh', async () => {
    const { storage, files } = testStorage()
    const shirt = { category: 'tops', name: 'Áo sơ mi cotton', box_2d: [20, 20, 480, 480] }
    const fetchImpl = vi.fn(async () => visionResponse([
      shirt, shirt,
      { category: 'tops', name: 'Polo shirt', box_2d: [0.02, 0.52, 0.48, 0.98] },
      { category: 'bottoms', name: 'Quần jeans denim', box_2d: [520, 20, 980, 480] },
      { category: 'accessories', name: 'Túi', box_2d: [520, 520, 980, 980] },
      { category: 'shoes', name: 'Giày', box_2d: [100, 100, 'Infinity', 500] },
    ]))
    const service = new GarmentExtractorService(storage, { openrouterApiKey: 'test', visionModel: 'test', fetchImpl })
    const { items, failed } = await service.extractWithReport(await makePhoto(), 'image/png', 'tops', { output: 'crop' })
    expect(fetchImpl).toHaveBeenCalledTimes(1)
    expect(items).toHaveLength(4)
    expect(items.every(item => item.isAiGenerated === false && item.attributes.setId === items[0]!.attributes.setId)).toBe(true)
    expect(items[0]!.attributes).toMatchObject({ itemType: 'shirt', tags: ['cotton'], setId: expect.any(String) })
    expect(items[1]!.attributes.itemType).toBe('polo')
    expect(items[1]!.attributes.tags).toBeUndefined()
    expect(items[2]!.attributes).toMatchObject({ itemType: 'jeans', tags: ['denim'] })
    expect(failed).toEqual([{ category: 'shoes', name: 'Giày', reason: 'failed' }])
    expect(files).toHaveLength(4)
    const colors = await Promise.all(files.map(async bytes => {
      const { channels } = await sharp(bytes).stats()
      return channels.map(c => c.mean > 128 ? 1 : 0).join('')
    }))
    expect(colors.sort()).toEqual(['001', '010', '100', '101'])
  })

  it('không lấy cả món bên cạnh để bù kích thước, kể cả ở mép ảnh', async () => {
    const source = await makePhoto()
    const bytes = await cropGarmentBox(source, [950, 950, 1000, 1000])
    expect(await sharp(bytes).metadata()).toMatchObject({ width: 256, height: 256 })
    const region = await cropGarmentBox(source, [950, 950, 1050, 1050], false)
    expect(await sharp(region).metadata()).toMatchObject({ width: 10, height: 10 })
    await expect(cropGarmentBox(source, [0, 1200, 50, 1300])).rejects.toThrow('Empty crop')
  })
})
