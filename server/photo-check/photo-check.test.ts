// @vitest-environment node
import express from 'express'
import { readFile } from 'node:fs/promises'
import type { AddressInfo } from 'node:net'
import sharp from 'sharp'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { ImageStorage } from '../storage/image-storage.js'
import { createUserDataRouter } from '../user-data/router.js'
import { SqliteUserDataRepository } from '../user-data/sqlite-user-data-repository.js'
import { FacePhotoCheck } from './face-photo-check.js'
import { usedMemoryMb } from './memory-usage.js'
import { judgeFaces, needsAnotherLook, type PhotoIssue } from './photo-issue.js'

const face = (score: number, height: number) => ({ score, width: height * 0.8, height })

describe('judgeFaces', () => {
  it('ảnh có một người rõ mặt thì không cảnh báo', () => {
    expect(judgeFaces([face(0.93, 0.11)])).toBeNull()
    expect(judgeFaces([face(0.93, 0.11), face(0.6, 0.1), face(0.95, 0.03)])).toBeNull()
  })
  it('điểm lưng chừng thì xem lại: mặt mèo tụt điểm, mặt người bị che vẫn giữ điểm', () => {
    expect(needsAnotherLook([face(0.93, 0.11)])).toBe(false)
    expect(needsAnotherLook([face(0.78, 0.35)])).toBe(true)
    expect(judgeFaces([face(0.78, 0.35)], [0.71, 0, 0])).toBe('face:none')
    expect(judgeFaces([face(0.61, 0.1)], [0.7, 0.59, 0.74])).toBeNull()
    expect(judgeFaces([], [0, 0, 0])).toBe('face:none')
    expect(judgeFaces([], [0.8, 0.8, 0.8])).toBeNull()
  })
  it('nhiều người và người đứng xa', () => {
    expect(judgeFaces([face(0.94, 0.11), face(0.92, 0.1)])).toBe('face:many')
    expect(judgeFaces([face(0.93, 0.04)])).toBe('face:small')
  })
})

describe('usedMemoryMb', () => {
  const MB = 1048576
  it('đọc RAM của container, trừ phần đệm tệp thu hồi được', async () => {
    const files: Record<string, string> = {
      '/sys/fs/cgroup/memory.current': `${200 * MB}\n`,
      '/sys/fs/cgroup/memory.stat': `anon ${90 * MB}\nactive_file 1\ninactive_file ${80 * MB}\n`,
    }
    expect(await usedMemoryMb(async (path) => files[path] ?? Promise.reject(new Error('ENOENT')))).toBe(120)
  })
  it('không có cgroup thì dùng RSS của tiến trình', async () => {
    expect(await usedMemoryMb(() => Promise.reject(new Error('ENOENT')))).toBeGreaterThan(10)
  })
})

describe('FacePhotoCheck', () => {
  let check: FacePhotoCheck | null = null
  beforeEach(() => { vi.spyOn(console, 'info').mockImplementation(() => undefined) })
  afterEach(() => { check?.stop(); check = null; vi.restoreAllMocks() })

  it('chạy model thật: ảnh người mẫu ổn, ảnh món đồ thì báo không có mặt', async () => {
    check = new FacePhotoCheck(10_000)
    const [person, item] = await Promise.all([
      readFile('public/showcase/runway/look-01.webp'),
      readFile('public/showcase/sneakers.webp'),
    ])
    expect(await Promise.all([check.check(person), check.check(item)])).toEqual([null, 'face:none'])
  })

  it('bộ nhớ đã vượt ngưỡng hoặc ảnh hỏng thì bỏ qua, không ném lỗi', async () => {
    check = new FacePhotoCheck(1)
    expect(await check.check(Buffer.from('x'))).toBeNull()
    vi.spyOn(console, 'warn').mockImplementationOnce(() => undefined)
    expect(await new FacePhotoCheck(10_000).check(Buffer.from('không phải ảnh'))).toBeNull()
  })
})

describe('GET /api/person-image/check', () => {
  let close: (() => void) | null = null
  afterEach(() => { close?.(); close = null })

  it('tải ảnh lên không phải chờ kiểm tra, sau đó trả ảnh kèm cảnh báo', async () => {
    const repository = new SqliteUserDataRepository(':memory:')
    const images = { save: async () => 'person.webp', publicUrl: (key: string) => `/uploads/${key}`, delete: async () => undefined } as unknown as ImageStorage
    let finish: (issue: PhotoIssue | null) => void = () => undefined
    const app = express()
    app.use((request, _response, next) => { request.authUser = { id: 'user-1' } as Express.Request['authUser']; next() })
    app.use('/api', createUserDataRouter(repository, images, undefined, { check: () => new Promise((resolve) => { finish = resolve }) }))
    const server = app.listen(0)
    close = () => { server.close(); repository.close() }
    const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}/api/person-image`

    const photo = await sharp({ create: { width: 60, height: 90, channels: 3, background: '#888888' } }).jpeg().toBuffer()
    const form = new FormData()
    form.set('personImage', new File([new Uint8Array(photo)], 'a.jpg', { type: 'image/jpeg' }))
    form.set('warnings', JSON.stringify(['Ảnh khá vuông', 'face:many']))
    const uploaded = await fetch(base, { method: 'POST', body: form })
    expect(uploaded.status).toBe(201)
    expect(await uploaded.json()).toMatchObject({ warnings: ['Ảnh khá vuông'] })

    const checking = fetch(base + '/check')
    setTimeout(() => finish('face:none'), 50)
    expect(await (await checking).json()).toMatchObject({ item: { imageUrl: '/uploads/person.webp', warnings: ['Ảnh khá vuông', 'face:none'] } })
    expect(await (await fetch(base)).json()).toMatchObject({ item: { warnings: ['Ảnh khá vuông', 'face:none'] } })
  })
})
