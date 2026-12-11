import { useCallback, useEffect, useState } from 'react'
import { planApi } from '../../services/plan-api'
import type { PlanSnapshot } from '../../types/plans'
import { t } from '../../i18n'

/** Phát khi máy chủ cho biết gói đã khác thông tin trang đang giữ (vd. giới hạn số món). */
export const PLAN_CHANGED_EVENT = 'fitsy:plan-changed'

export const usePlanStatus = () => {
  const [snapshot, setSnapshot] = useState<PlanSnapshot | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const reload = useCallback(async () => {
    setLoading(true)
    setError(null)
    try { setSnapshot(await planApi.get()) }
    catch (cause) { setError(cause instanceof Error ? cause.message : t('Không thể tải gói đăng ký.')) }
    finally { setLoading(false) }
  }, [])

  useEffect(() => { void reload() }, [reload])
  // Gói có thể đổi khi trang đang mở (nâng cấp, hết hạn, admin đổi): tải lại khi quay lại tab hoặc khi được báo.
  useEffect(() => {
    const refresh = () => { if (document.visibilityState === 'visible') void planApi.get().then(setSnapshot).catch(() => undefined) }
    window.addEventListener(PLAN_CHANGED_EVENT, refresh)
    document.addEventListener('visibilitychange', refresh)
    return () => {
      window.removeEventListener(PLAN_CHANGED_EVENT, refresh)
      document.removeEventListener('visibilitychange', refresh)
    }
  }, [])
  return { snapshot, loading, error, reload }
}
