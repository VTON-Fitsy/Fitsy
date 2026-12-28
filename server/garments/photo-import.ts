import { createHash } from 'node:crypto'
import type { Request, Response } from 'express'
import { AuthError } from '../auth/auth-service.js'
import type { GenerationRequestStore } from '../services/generation-requests.js'

export function photoRequestKey(request: Request) {
  const supplied = request.get('Idempotency-Key')
  if (!supplied || !/^[a-zA-Z0-9_-]{8,122}$/.test(supplied)) throw new AuthError(400, 'Mã yêu cầu nhập ảnh không hợp lệ.')
  return 'photo:' + supplied
}

/** Mỗi bản nháp có một mã riêng. Chỉ luồng lưu thẳng (ứng dụng di động) cần biên nhận này. */
export async function claimPhotoImport(store: GenerationRequestStore, request: Request, response: Response, image: Buffer) {
  const userId = request.authUser.id
  const key = photoRequestKey(request)
  const { mode, category, language, maxItems, extractOutfit, extractAccessories, output } = request.body
  const fingerprint = createHash('sha256')
    .update(JSON.stringify({ mode, category, language, maxItems, extractOutfit, extractAccessories, output }))
    .update('\0').update(image).digest('hex')
  const claim = await store.claim(userId, key, fingerprint)
  if (!claim.claimed) {
    const previous = claim.previous
    if (previous.fingerprint !== fingerprint) {
      response.status(409).json({ code: 'idempotency_conflict', message: 'Mã yêu cầu đã dùng cho ảnh hoặc tùy chọn khác.' })
    } else if (previous.status === null) {
      response.setHeader('Retry-After', '3')
      response.status(409).json({ code: 'photo_import_in_progress', message: 'Ảnh này đang được xử lý. Vui lòng kiểm tra lại Tủ đồ.' })
    } else {
      response.setHeader('Idempotency-Replayed', 'true')
      response.status(previous.status).json(previous.body)
    }
    return null
  }
  return {
    complete: (body: unknown) => store.complete(userId, key, 200, body),
    abandon: () => store.abandon(userId, key, fingerprint),
  }
}
