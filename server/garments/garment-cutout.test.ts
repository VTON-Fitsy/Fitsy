import sharp from 'sharp'
import { describe, expect, it } from 'vitest'
import { cutoutUniformBackground, flatlayBackdrop } from './garment-cutout.js'

const flatlay = (backdrop: string, item: string) =>
  sharp({ create: { width: 100, height: 100, channels: 3, background: backdrop } })
    .composite([{
      input: { create: { width: 50, height: 60, channels: 3, background: item } },
      left: 25,
      top: 20,
    }])
    .png()
    .toBuffer()

const alphaAt = async (png: Buffer, x: number, y: number) => {
  const { data, info } = await sharp(png).ensureAlpha().raw().toBuffer({ resolveWithObject: true })
  return data[(y * info.width + x) * 4 + 3]
}

describe('cutoutUniformBackground', () => {
  it('xoá nền một màu, giữ nguyên món đồ', async () => {
    const result = await cutoutUniformBackground(await flatlay('#e4e4e4', '#1a2a5a'))
    expect(result).not.toBeNull()
    expect(await alphaAt(result!, 2, 2)).toBe(0)
    expect(await alphaAt(result!, 50, 50)).toBe(255)
  })

  it('món trùng màu nền thì giữ ảnh gốc', async () => {
    expect(await cutoutUniformBackground(await flatlay('#e4e4e4', '#e6e6e6'))).toBeNull()
  })

  it('viền không đồng màu (ảnh chụp thật) thì không tách', async () => {
    const noisy = await sharp(Buffer.from(Array.from({ length: 100 * 100 * 3 }, (_, i) => (i * 97) % 256)), {
      raw: { width: 100, height: 100, channels: 3 },
    }).png().toBuffer()
    expect(await cutoutUniformBackground(noisy)).toBeNull()
  })
})

describe('flatlayBackdrop', () => {
  it('món sáng màu dùng nền đậm, còn lại nền xám nhạt', () => {
    expect(flatlayBackdrop('white cotton t-shirt').hex).toBe('#3a3a3a')
    expect(flatlayBackdrop('black denim jacket').hex).toBe('#e4e4e4')
  })
})
