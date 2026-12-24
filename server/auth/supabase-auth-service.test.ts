// @vitest-environment node
import { describe, expect, it } from 'vitest'
import { SupabaseAuthService } from './supabase-auth-service.js'

const authUser = (name: string, displayName = name) => ({
  id: `id-${name}`,
  aud: 'authenticated',
  email: `${name}@example.com`,
  user_metadata: { display_name: displayName },
  app_metadata: {},
  created_at: '2026-01-01T00:00:00.000Z',
})

const session = (name: string) => ({
  access_token: `access-${name}`,
  refresh_token: `next-refresh-${name}`,
  token_type: 'bearer',
  expires_in: 3600,
  expires_at: Math.floor(Date.now() / 1000) + 3600,
  user: authUser(name),
})

const base64url = (value: unknown) => Buffer.from(JSON.stringify(value)).toString('base64url')
// Unsigned-looking HS256 token: supabase-js then confirms it with GET /auth/v1/user.
const accessToken = (name: string) => [
  base64url({ alg: 'HS256', typ: 'JWT' }),
  base64url({ sub: `id-${name}`, email: `${name}@example.com`, exp: Math.floor(Date.now() / 1000) + 3600, iat: Math.floor(Date.now() / 1000), user_metadata: { display_name: name }, app_metadata: {} }),
  Buffer.from('signature').toString('base64url'),
].join('.')

type Call = { method: string; path: string; authorization: string | null; body: unknown }

const weakPassword = {
  code: 422,
  error_code: 'weak_password',
  msg: 'Password should contain at least one character of each: abcdefghijklmnopqrstuvwxyz, ABCDEFGHIJKLMNOPQRSTUVWXYZ, 0123456789, !@#$%^&*().',
  weak_password: { reasons: ['characters'] },
}

const createService = (options: { serviceRole?: boolean } = {}) => {
  const calls: Call[] = []
  const fakeFetch = (async (input: string | URL | Request, init?: RequestInit) => {
    const url = new URL(String(input))
    const headers = new Headers(init?.headers)
    const body = typeof init?.body === 'string' ? JSON.parse(init.body) as Record<string, unknown> : null
    const call = { method: init?.method ?? 'GET', path: url.pathname + url.search, authorization: headers.get('authorization'), body }
    calls.push(call)
    const json = (status: number, value: unknown) => new Response(JSON.stringify(value), { status, headers: { 'Content-Type': 'application/json' } })
    if (url.pathname === '/auth/v1/token' && url.searchParams.get('grant_type') !== 'id_token') {
      // Slow enough that two refreshes overlap.
      await new Promise(resolve => setTimeout(resolve, 40))
      return json(200, session(String(body?.refresh_token).replace('refresh-', '')))
    }
    if (url.pathname === '/auth/v1/user' && call.method === 'PUT') {
      if (body?.password === 'only-lowercase') return json(422, weakPassword)
      const data = body?.data as { display_name?: string } | undefined
      return json(200, authUser('alice', data?.display_name ?? 'alice'))
    }
    if (url.pathname === '/auth/v1/user') return json(200, authUser('alice'))
    if (url.pathname === '/auth/v1/logout') return new Response(null, { status: 204 })
    if (url.pathname === '/auth/v1/token' && url.searchParams.get('grant_type') === 'id_token') {
      if (body?.id_token !== 'google-id-token') return json(400, { error_code: 'bad_id_token' })
      return json(200, { ...session('google'), user: { ...authUser('google'), user_metadata: { full_name: 'Lan Nguyễn', name: 'Lan Nguyễn' }, app_metadata: { provider: 'google', providers: ['google'] } } })
    }
    if (url.pathname === '/auth/v1/recover') {
      return body?.email === 'known@example.com' ? json(429, { error_code: 'over_email_send_rate_limit', msg: 'too fast' }) : json(200, {})
    }
    if (url.pathname === '/auth/v1/verify') {
      if (body?.token_hash === 'first-of-two') return json(200, { msg: 'Confirmation link accepted. Please proceed to confirm link sent to the other email', code: 200 })
      if (body?.token === '123456' || body?.token_hash === 'valid-hash') return json(200, session('alice'))
      return json(403, { error_code: 'otp_expired', msg: 'Token has expired or is invalid' })
    }
    if (url.pathname === '/auth/v1/signup' && body?.password === 'only-lowercase') return json(422, weakPassword)
    if (url.pathname === '/auth/v1/signup') return json(200, authUser('new'))
    return json(404, { message: 'not found' })
  }) as typeof fetch
  const service = new SupabaseAuthService(
    'https://project.supabase.co',
    'sb_publishable_test',
    'https://app.example.com',
    options.serviceRole ? 'sb_secret_service_role' : undefined,
    fakeFetch,
  )
  return { service, calls }
}

describe('SupabaseAuthService', () => {
  it('does not reveal through the reset response whether an email has an account', async () => {
    const { service } = createService()
    await expect(service.requestPasswordReset('unknown@example.com')).resolves.toBeUndefined()
    await expect(service.requestPasswordReset('known@example.com')).resolves.toBeUndefined()
  })

  it('sends the reset email in the language of the page that asked for it', async () => {
    const { service, calls } = createService()
    await service.requestPasswordReset('unknown@example.com', 'en')
    expect(decodeURIComponent(calls.at(-1)!.path)).toContain('redirect_to=https://app.example.com/reset-password?lang=en')
  })

  it('signs in with the code or link from an email and rejects a used one', async () => {
    const { service, calls } = createService()
    const byCode = await service.verifyEmailCode({ type: 'signup', email: ' Alice@Example.com ', code: '123456' })
    expect(byCode?.user.id).toBe('id-alice')
    expect(calls.at(-1)?.body).toMatchObject({ email: 'alice@example.com', token: '123456', type: 'email' })
    const byLink = await service.verifyEmailCode({ type: 'recovery', tokenHash: 'valid-hash' })
    expect(byLink?.token).toBe('access-alice')
    await expect(service.verifyEmailCode({ type: 'signup', tokenHash: 'used-hash' })).rejects.toMatchObject({ statusCode: 400, code: 'email_code_invalid' })
  })

  it('reports an email change that still needs the other inbox', async () => {
    const { service } = createService()
    await expect(service.verifyEmailCode({ type: 'email_change', tokenHash: 'first-of-two' })).resolves.toBeNull()
  })

  it('stores the mail language at sign-up and flags the pending confirmation', async () => {
    const { service, calls } = createService()
    await expect(service.register({ email: 'new@example.com', displayName: 'New', password: 'password-1', language: 'en' }))
      .rejects.toMatchObject({ statusCode: 403, code: 'email_confirmation_required' })
    expect(calls.at(-1)?.body).toMatchObject({ data: { display_name: 'New', lang: 'en' } })
  })

  it('says which characters a rejected password needs', async () => {
    const { service } = createService()
    const rejected = { statusCode: 400, publicMessage: 'Mật khẩu cần có đủ chữ thường, chữ hoa, số và ký tự đặc biệt.' }
    await expect(service.register({ email: 'new@example.com', displayName: 'New', password: 'only-lowercase' })).rejects.toMatchObject(rejected)
    await expect(service.resetPassword({ accessToken: accessToken('alice'), refreshToken: 'refresh-alice', password: 'only-lowercase' })).rejects.toMatchObject(rejected)
  })

  it('saves the mail language of the signed-in account only', async () => {
    const { service, calls } = createService()
    await service.updateMailLanguage('id-alice', 'en', accessToken('alice'))
    expect(calls.at(-1)).toMatchObject({ method: 'PUT', path: '/auth/v1/user', body: { data: { lang: 'en' } } })
    await expect(service.updateMailLanguage('id-bob', 'en', accessToken('alice'))).rejects.toMatchObject({ statusCode: 400 })
    await expect(service.updateMailLanguage('id-alice', 'en', null)).rejects.toMatchObject({ statusCode: 401 })
  })

  it('never hands one user the session of another when refreshes overlap', async () => {
    const { service } = createService()
    const [alice, bob, carol] = await Promise.all([
      service.refresh('refresh-alice'),
      service.refresh('refresh-bob'),
      service.refresh('refresh-carol'),
    ])
    expect(alice?.user.id).toBe('id-alice')
    expect(bob?.user.id).toBe('id-bob')
    expect(carol?.user.id).toBe('id-carol')
    expect(bob?.token).toBe('access-bob')
    expect(bob?.refreshToken).toBe('next-refresh-bob')
  })

  it('updates the profile with the caller\'s own token', async () => {
    const { service, calls } = createService()
    const updated = await service.updateProfile('id-alice', { displayName: 'Alice Mới' }, 'token-alice')
    expect(updated.displayName).toBe('Alice Mới')
    const call = calls.find(item => item.method === 'PUT')
    expect(call).toMatchObject({ path: '/auth/v1/user', authorization: 'Bearer token-alice', body: { data: { display_name: 'Alice Mới' } } })
  })

  it('rejects a profile update that came back for a different user', async () => {
    const { service } = createService()
    await expect(service.updateProfile('id-bob', { displayName: 'Bob Mới' }, 'token-bob')).rejects.toMatchObject({ statusCode: 400 })
  })

  it('verifies an access token once and reuses the result', async () => {
    const { service, calls } = createService()
    const token = accessToken('alice')
    const first = await service.authenticate(token)
    const second = await service.authenticate(token)
    expect(first?.id).toBe('id-alice')
    expect(second).toEqual(first)
    expect(calls.filter(call => call.path === '/auth/v1/user' && call.method === 'GET')).toHaveLength(1)
  })

  it('revokes the session at sign-out and forgets the cached token', async () => {
    const { service, calls } = createService()
    const token = accessToken('alice')
    await service.authenticate(token)
    await service.logout(token)
    expect(calls.some(call => call.path === '/auth/v1/logout?scope=local' && call.authorization === `Bearer ${token}`)).toBe(true)
    await service.authenticate(token)
    expect(calls.filter(call => call.path === '/auth/v1/user' && call.method === 'GET')).toHaveLength(2)
  })

  it('turns a Google identity into a session and takes the name Google sends', async () => {
    const { service, calls } = createService()
    const result = await service.signInWithIdToken('google', 'google-id-token')
    expect(calls.some(call => call.path === '/auth/v1/token?grant_type=id_token' && (call.body as { id_token?: string }).id_token === 'google-id-token')).toBe(true)
    expect(result.token).toBe('access-google')
    expect(result.refreshToken).toBe('next-refresh-google')
    expect(result.user).toMatchObject({ id: 'id-google', displayName: 'Lan Nguyễn', hasPassword: false })
    await expect(service.signInWithIdToken('google', '')).rejects.toMatchObject({ statusCode: 400 })
  })
})
