// @vitest-environment node
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { get, type IncomingMessage } from 'node:http'
import type { AddressInfo } from 'node:net'
import { tmpdir } from 'node:os'
import path from 'node:path'
import express from 'express'
import { afterEach, describe, expect, it } from 'vitest'
import { precompressedAssets } from './precompressed-assets.js'

const cleanups: Array<() => void> = []
afterEach(() => { for (const cleanup of cleanups.splice(0)) cleanup() })

const request = async (url: string, acceptEncoding: string) => {
  const directory = mkdtempSync(path.join(tmpdir(), 'fitsy-assets-'))
  mkdirSync(path.join(directory, 'assets'))
  writeFileSync(path.join(directory, 'assets/a.js'), 'raw')
  writeFileSync(path.join(directory, 'assets/a.js.br'), 'brotli')
  writeFileSync(path.join(directory, 'assets/a.js.gz'), 'gzip')
  writeFileSync(path.join(directory, 'assets/b.js'), 'raw-b')
  const app = express()
  app.use(precompressedAssets(directory))
  app.use(express.static(directory))
  const server = app.listen(0)
  cleanups.push(() => { server.close(); rmSync(directory, { recursive: true, force: true }) })
  const { port } = server.address() as AddressInfo
  return new Promise<{ headers: IncomingMessage['headers']; status?: number; body: string }>((resolve, reject) => {
    get({ port, path: url, headers: { 'accept-encoding': acceptEncoding } }, (response) => {
      let body = ''
      response.on('data', (chunk: Buffer) => { body += chunk.toString() })
      response.on('end', () => resolve({ headers: response.headers, status: response.statusCode, body }))
    }).on('error', reject)
  })
}

describe('precompressedAssets', () => {
  it('ưu tiên brotli và giữ đúng kiểu nội dung', async () => {
    const { headers, body } = await request('/assets/a.js', 'gzip, deflate, br')
    expect(body).toBe('brotli')
    expect(headers['content-encoding']).toBe('br')
    expect(headers['content-type']).toContain('javascript')
    expect(headers['cache-control']).toContain('immutable')
    expect(headers.vary).toContain('Accept-Encoding')
  })

  it('dùng gzip khi trình duyệt không nhận brotli', async () => {
    expect((await request('/assets/a.js', 'gzip')).headers['content-encoding']).toBe('gzip')
  })

  it.each([['/assets/a.js', 'identity', 'raw'], ['/assets/b.js', 'br', 'raw-b']])('trả file gốc khi không có bản phù hợp: %s %s', async (url, encoding, expected) => {
    const { headers, body } = await request(url, encoding)
    expect(headers['content-encoding']).toBeUndefined()
    expect(body).toBe(expected)
  })
})
