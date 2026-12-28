import { afterEach, describe, expect, it, vi } from 'vitest'
import { ExtractReadInterrupted, garmentApi } from './garment-api'

describe('Theo dõi lượt tách ảnh', () => {
  afterEach(() => { vi.unstubAllGlobals(); vi.useRealTimers() })

  it('chỉ gửi tùy chọn cắt khi người dùng chủ động chọn, không đổi chế độ một món', async () => {
    const fetch = vi.fn().mockImplementation(async () => Response.json({ jobId: 'job' }))
    vi.stubGlobal('fetch', fetch)
    const file = new File(['test'], 'a.png', { type: 'image/png' })
    await garmentApi.startAiExtract(file, 'tops', { crop: true, maxItems: 3, expectedUserId: 'u1' })
    await garmentApi.startAiExtract(file, 'tops', { crop: true, single: true })
    await garmentApi.startAiExtract(file, 'tops')
    await garmentApi.startAiExtract(file, 'tops', { single: true, back: true })
    const bodies = fetch.mock.calls.map(([, request]) => request.body as FormData)
    expect(bodies.map(form => form.get('output'))).toEqual(['crop', null, null, null])
    expect(bodies.map(form => form.get('side'))).toEqual([null, null, null, 'back'])
    expect(bodies[0]!.get('maxItems')).toBe('3')
    expect(bodies[1]!.get('mode')).toBe('single')
    expect(fetch.mock.calls[0]![1].headers.get('X-Fitsy-Account')).toBe('u1')
  })

  it('đọc lại cùng mã lượt sau lỗi mạng và lỗi máy chủ, không gửi lại ảnh', async () => {
    vi.useFakeTimers()
    const fetch = vi.fn().mockRejectedValueOnce(new TypeError('offline'))
      .mockResolvedValueOnce(new Response(null, { status: 503 }))
      .mockResolvedValueOnce(Response.json({ status: 'done', result: { items: [] } }))
    vi.stubGlobal('fetch', fetch)
    const result = garmentApi.waitAiExtract('old/job', { expectedUserId: 'u1' })
    await vi.advanceTimersByTimeAsync(3500)
    expect(await result).toEqual({ items: [] })
    expect(fetch).toHaveBeenCalledTimes(3)
    for (const [url, init] of fetch.mock.calls) {
      expect(url).toBe('/api/garments/ai-extract/jobs/old%2Fjob')
      expect(init.method ?? 'GET').toBe('GET')
      expect(init.headers.get('X-Fitsy-Account')).toBe('u1')
    }
  })

  it('tạm dừng khi mất kết nối kéo dài', async () => {
    vi.useFakeTimers()
    const fetch = vi.fn().mockRejectedValue(new TypeError('offline'))
    vi.stubGlobal('fetch', fetch)
    const stopped = expect(garmentApi.waitAiExtract('prev')).rejects.toBeInstanceOf(ExtractReadInterrupted)
    await vi.advanceTimersByTimeAsync(10_000)
    await stopped
    expect(fetch).toHaveBeenCalledTimes(3)
  })

  it.each([401, 403, 404, 409])('không thử lại lỗi %i', async status => {
    const fetch = vi.fn().mockResolvedValue(Response.json({ message: 'closed' }, { status }))
    vi.stubGlobal('fetch', fetch)
    await expect(garmentApi.waitAiExtract('prev')).rejects.toThrow()
    expect(fetch).toHaveBeenCalledTimes(1)
  })

  it('dừng ngay khi đóng khung trong lúc chờ', async () => {
    vi.useFakeTimers()
    const fetch = vi.fn().mockRejectedValue(new TypeError('offline'))
    vi.stubGlobal('fetch', fetch)
    const controller = new AbortController()
    const result = garmentApi.waitAiExtract('prev', { signal: controller.signal })
    await vi.advanceTimersByTimeAsync(100)
    controller.abort()
    await expect(result).rejects.toBe(controller.signal.reason)
    expect(fetch).toHaveBeenCalledTimes(1)
  })
})
