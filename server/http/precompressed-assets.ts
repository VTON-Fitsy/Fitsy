import { existsSync, readdirSync } from 'node:fs'
import path from 'node:path'
import type { RequestHandler } from 'express'

const ENCODINGS = [{ name: 'br', extension: '.br' }, { name: 'gzip', extension: '.gz' }] as const

/**
 * Trả bản .br/.gz do scripts/optimize-dist.mjs nén sẵn cho /assets/*, thay vì nén lại ở mỗi lượt tải.
 * Không có bản nén sẵn thì để express.static xử lý như cũ.
 */
export const precompressedAssets = (frontendDirectory: string): RequestHandler => {
  const directory = path.join(frontendDirectory, 'assets')
  const files = new Set(existsSync(directory) ? readdirSync(directory) : [])
  return (request, response, next) => {
    if ((request.method !== 'GET' && request.method !== 'HEAD') || !request.path.startsWith('/assets/')) { next(); return }
    // Chỉ nhận tên có trong danh sách file thật, nên đường dẫn kiểu ../ không khớp.
    const file = request.path.slice('/assets/'.length)
    const available = files.has(file) ? ENCODINGS.filter(({ extension }) => files.has(file + extension)) : []
    if (!available.length) { next(); return }
    response.vary('Accept-Encoding')
    // Hỏi từng kiểu theo thứ tự của mình: trình duyệt thường ghi gzip trước br dù nhận cả hai.
    const encoding = available.find(({ name }) => request.acceptsEncodings(name))
    if (!encoding) { next(); return }
    response.type(path.extname(file))
    response.setHeader('Content-Encoding', encoding.name)
    response.setHeader('Cache-Control', 'public, max-age=31536000, immutable')
    response.sendFile(file + encoding.extension, { root: directory, cacheControl: false }, (error) => { if (error) next(error) })
  }
}
