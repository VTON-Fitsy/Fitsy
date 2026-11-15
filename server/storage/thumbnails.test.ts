// @vitest-environment node
import { existsSync, mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import sharp from 'sharp'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { LocalImageStorage } from './local-image-storage.js'
import { thumbnailKey, thumbnailKeysOf, ThumbnailService } from './thumbnails.js'

describe('ThumbnailService', () => {
  let directory: string
  let storage: LocalImageStorage
  beforeEach(async () => {
    directory = mkdtempSync(path.join(tmpdir(), 'fitsy-thumbs-'))
    storage = new LocalImageStorage(directory)
    await storage.ensureReady()
  })
  afterEach(() => rmSync(directory, { recursive: true, force: true }))

  const original = async () => storage.save(await sharp({ create: { width: 800, height: 1000, channels: 4, background: { r: 200, g: 40, b: 40, alpha: 1 } } }).png().toBuffer(), 'image/png')

  it('creates each thumbnail once, even for concurrent requests', async () => {
    const key = await original()
    const read = vi.spyOn(storage, 'read')
    const service = new ThumbnailService(storage)
    const [a, b] = await Promise.all([service.ensure(key, 320), service.ensure(key, 320)])
    expect(a).toBe(thumbnailKey(key, 320))
    expect(b).toBe(a)
    expect(read).toHaveBeenCalledTimes(1)
    await service.ensure(key, 320)
    expect(read).toHaveBeenCalledTimes(1)
    expect((await sharp((await storage.read(a)).buffer).metadata()).width).toBe(320)
  })

  it('reuses a thumbnail stored by an earlier process', async () => {
    const key = await original()
    await new ThumbnailService(storage).ensure(key, 160)
    const read = vi.spyOn(storage, 'read')
    await new ThumbnailService(storage).ensure(key, 160)
    expect(read).not.toHaveBeenCalled()
  })

  it('deletes thumbnails together with the original', async () => {
    const key = await original()
    const thumb = await new ThumbnailService(storage).ensure(key, 640)
    expect(existsSync(path.join(directory, thumb))).toBe(true)
    await storage.delete(key)
    expect(existsSync(path.join(directory, thumb))).toBe(false)
    expect(thumbnailKeysOf(thumb)).toEqual([])
  })
})
