import { Router } from 'express'
import { AuthError } from '../auth/auth-service.js'
import type { AdminService } from '../admin/admin-service.js'
import { adminSwitchProblem } from '../providers/ai-provider-switch.js'
import type { FeatureFlagService } from './feature-flag-service.js'
import { isFeatureKey } from './types.js'

/** Cờ tính năng cho web/app (công khai: màn đăng nhập cũng cần biết). Không lộ ai đổi, đổi lúc nào. */
export const createFeatureConfigRouter = (flags: FeatureFlagService, available: { livePreview?: boolean } = {}) => {
  const router = Router()
  router.get('/', async (_request, response, next) => {
    try {
      response.setHeader('Cache-Control', 'no-store')
      // Nhà cung cấp AI là chuyện nội bộ, không gửi ra ngoài.
      const { vilao: _vilao, ...features } = await flags.snapshot()
      response.json({ features, livePreview: available.livePreview === true })
    } catch (error) {
      next(error)
    }
  })
  return router
}

/** Trang admin: xem và bật/tắt cờ. Chỉ quản trị viên; mỗi lần đổi ghi nhật ký quản trị. */
export const createFeatureFlagAdminRouter = (flags: FeatureFlagService, admin?: AdminService) => {
  const router = Router()
  router.use((request, _response, next) => {
    next(request.authUser.role === 'admin' ? undefined : new AuthError(403, 'Chỉ quản trị viên được đổi cờ tính năng.'))
  })
  router.get('/', async (_request, response, next) => {
    try { response.json({ items: await flags.list() }) } catch (error) { next(error) }
  })
  router.put('/:key', async (request, response, next) => {
    try {
      const key = String(request.params.key)
      if (!isFeatureKey(key)) { response.status(404).json({ message: 'Không có cờ tính năng này.' }); return }
      const enabled = request.body?.enabled
      if (typeof enabled !== 'boolean') { response.status(400).json({ message: 'enabled phải là true hoặc false.' }); return }
      const problem = key === 'vilao' ? adminSwitchProblem(enabled) : null
      if (problem) { response.status(409).json({ message: problem }); return }
      const { before, after } = await flags.set(key, enabled, request.authUser.id)
      if (before !== after) {
        // target_id là uuid nên không nhận tên cờ: đối tượng là người đổi, tên cờ nằm trong details.
        await admin?.recordAudit(request.authUser, 'feature_flag.changed', request.authUser.id, { flag: key, from: `${key}: ${before}`, to: `${key}: ${after}` })
      }
      response.json({ items: await flags.list() })
    } catch (error) {
      next(error)
    }
  })
  return router
}
