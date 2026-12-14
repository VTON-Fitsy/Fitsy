import { appLanguage } from '../i18n'

export const apiFetch = (input: RequestInfo | URL, init: RequestInit = {}) => {
  const method = (init.method ?? 'GET').toUpperCase()
  const headers = new Headers(init.headers)
  // Máy chủ trả tên món theo ngôn ngữ giao diện đang dùng.
  headers.set('X-App-Language', appLanguage())
  if (method !== 'GET' && method !== 'HEAD' && method !== 'OPTIONS') headers.set('X-Fitting-Room-Request', '1')
  return fetch(input, { ...init, headers })
}
