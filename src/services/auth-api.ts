import type { AuthUser } from '../types/auth'

/** Cách đăng nhập xã hội máy chủ có thể bật. */
export type SocialProvider = 'google'
export type SocialProviders = Record<SocialProvider, boolean>
import { apiFetch, shareInflight } from './api-client'
import { t, tServer } from '../i18n'

const parseError = async (response: Response) => {
  try {
    const data = await response.json() as { message?: string }
    return tServer(data.message) ?? t('Yêu cầu không thành công.')
  } catch {
    return t('Yêu cầu không thành công.')
  }
}

let prefetchedMe: Promise<AuthUser | null> | null = null
const fetchMe = (): Promise<AuthUser | null> => shareInflight('/api/auth/me', async () => {
  const response = await apiFetch('/api/auth/me')
  if (response.status === 401) return null
  if (!response.ok) throw new Error(await parseError(response))
  return ((await response.json()) as { user: AuthUser }).user
})

export const authApi = {
  /** Sign-in methods the server has enabled (Google needs GOOGLE_CLIENT_ID/SECRET). */
  async providers(): Promise<SocialProviders> {
    const none: SocialProviders = { google: false }
    try {
      const response = await apiFetch('/api/auth/providers')
      if (!response.ok) return none
      return { ...none, ...(await response.json() as Partial<SocialProviders>) }
    } catch {
      return none
    }
  },

  /** Full-page redirect to the provider; the server sets the session cookies on the way back. */
  startSocialSignIn(provider: SocialProvider, nextPath = '/bang-tin') {
    window.location.assign('/api/auth/oauth/' + provider + '?next=' + encodeURIComponent(nextPath))
  },

  /**
   * Bắt đầu kiểm tra phiên ngay khi trang mở (main.tsx), song song với tải App và cờ tính năng.
   * Lần gọi me() đầu tiên dùng lại kết quả này thay vì chờ thêm một vòng mạng.
   */
  prefetchMe() {
    if (!prefetchedMe) {
      prefetchedMe = fetchMe()
      prefetchedMe.catch(() => undefined)
    }
  },

  async me(): Promise<AuthUser | null> {
    const prefetched = prefetchedMe
    prefetchedMe = null
    return prefetched ?? fetchMe()
  },

  async register(input: { displayName: string; email: string; password: string }): Promise<AuthUser> {
    const response = await apiFetch('/api/auth/register', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(input),
    })
    if (!response.ok) throw new Error(await parseError(response))
    return ((await response.json()) as { user: AuthUser }).user
  },

  async login(input: { email: string; password: string }): Promise<AuthUser> {
    const response = await apiFetch('/api/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(input),
    })
    if (!response.ok) throw new Error(await parseError(response))
    return ((await response.json()) as { user: AuthUser }).user
  },

  async resendSignupConfirmation(email: string): Promise<string> {
    const response = await apiFetch('/api/auth/resend-confirmation', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email }),
    })
    if (!response.ok) throw new Error(await parseError(response))
    return t(((await response.json()) as { message: string }).message)
  },

  async requestPasswordReset(email: string): Promise<string> {
    const response = await apiFetch('/api/auth/forgot-password', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email }),
    })
    if (!response.ok) throw new Error(await parseError(response))
    return t(((await response.json()) as { message: string }).message)
  },

  async resetPassword(input: {
    accessToken: string
    refreshToken: string
    password: string
  }): Promise<AuthUser> {
    const response = await apiFetch('/api/auth/reset-password', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(input),
    })
    if (!response.ok) throw new Error(await parseError(response))
    return ((await response.json()) as { user: AuthUser }).user
  },

  async updateProfile(input: { displayName: string }): Promise<AuthUser> {
    const response = await apiFetch('/api/auth/profile', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(input),
    })
    if (!response.ok) throw new Error(await parseError(response))
    return ((await response.json()) as { user: AuthUser }).user
  },

  async changePassword(input: { currentPassword: string; newPassword: string }): Promise<string> {
    const response = await apiFetch('/api/auth/change-password', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(input),
    })
    if (!response.ok) throw new Error(await parseError(response))
    return t(((await response.json()) as { message: string }).message)
  },

  async changeEmail(input: { newEmail: string; password: string }): Promise<AuthUser> {
    const response = await apiFetch('/api/auth/change-email', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(input),
    })
    if (!response.ok) throw new Error(await parseError(response))
    return ((await response.json()) as { user: AuthUser }).user
  },

  /** everywhere: đăng xuất mọi thiết bị (L23). */
  async logout(everywhere = false): Promise<void> {
    const response = await apiFetch('/api/auth/logout', everywhere
      ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ everywhere: true }) }
      : { method: 'POST' })
    if (!response.ok) throw new Error(await parseError(response))
  },

  /** Xoá tài khoản; tài khoản có mật khẩu phải gửi kèm mật khẩu (T4). */
  async deleteAccount(password = ''): Promise<void> {
    const response = await apiFetch('/api/auth/account', {
      method: 'DELETE',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ confirmation: 'DELETE', password }),
    })
    if (!response.ok) throw new Error(await parseError(response))
  },
}
