import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { FeatureFlagService, defaultFeatureFlags } from '../features/feature-flag-service.js'
import { MemoryFeatureFlagStore } from '../features/feature-flag-store.js'
import type { ImageStorage } from '../storage/image-storage.js'
import { activeVilaoKey, adminSwitchProblem, setAdminAiProvider } from './ai-provider-switch.js'
import { GeminiImageProvider } from './gemini-image-provider.js'
import type { ImageProvider } from './image-provider.js'
import { MockImageProvider } from './mock-image-provider.js'
import { OpenRouterImageProvider } from './openrouter-image-provider.js'
import { createImageProvider } from './provider-factory.js'
import { VilaoImageProvider } from './vilao-image-provider.js'

const create = () => createImageProvider({} as ImageStorage, { port: 8787 })

describe('công tắc Vilao/OpenRouter', () => {
  let calls: string[]
  /** Bên được gọi cho [gói trả phí, gói Free/admin]. */
  const route = async (provider: ImageProvider) => {
    calls = []
    await provider.generate({ preferVilao: false } as never)
    await provider.generate({ preferVilao: true } as never)
    return calls
  }

  beforeEach(() => {
    calls = []
    const spy = (target: { generate: unknown }, name: string) =>
      vi.spyOn(target as ImageProvider, 'generate').mockImplementation(async () => { calls.push(name); return {} as never })
    spy(GeminiImageProvider.prototype, 'gemini')
    spy(OpenRouterImageProvider.prototype, 'openrouter')
    spy(VilaoImageProvider.prototype, 'vilao')
    vi.spyOn(console, 'info').mockImplementation(() => undefined)
    vi.spyOn(console, 'warn').mockImplementation(() => undefined)
    vi.stubEnv('AI_PROVIDER', '')
    vi.stubEnv('IMAGE_PROVIDER', 'gemini')
    vi.stubEnv('GEMINI_API_KEY', 'g-key')
    vi.stubEnv('OPENROUTER_API_KEY', 'or-key')
    vi.stubEnv('OPENROUTER_IMAGE_MODEL', 'or-model')
    vi.stubEnv('VILAO_API_KEY', 'vilao-key')
    vi.stubEnv('VILAO_TRYON_MODEL', 'vilao-model')
  })
  afterEach(() => {
    setAdminAiProvider(undefined)
    vi.unstubAllEnvs()
    vi.restoreAllMocks()
  })

  it('để trống thì giữ cách chia theo gói như cũ', async () => {
    expect(await route(create())).toEqual(['gemini', 'vilao'])
    vi.stubEnv('VILAO_TRYON_MODEL', '')
    expect(await route(create())).toEqual(['gemini', 'gemini'])
  })

  it('AI_PROVIDER=vilao: gói Free và admin dùng Vilao, gói trả phí dùng OpenRouter', async () => {
    vi.stubEnv('AI_PROVIDER', 'vilao')
    expect(await route(create())).toEqual(['openrouter', 'vilao'])
  })

  it('AI_PROVIDER=openrouter: bỏ qua biến Vilao đã điền', async () => {
    vi.stubEnv('AI_PROVIDER', 'openrouter')
    expect(await route(create())).toEqual(['openrouter', 'openrouter'])
    expect(activeVilaoKey('option-key')).toBeUndefined()
  })

  it('admin gạt nút thì provider đang chạy đổi ngay và thắng biến môi trường', async () => {
    vi.stubEnv('AI_PROVIDER', 'vilao')
    const provider = create()
    const flags = new FeatureFlagService(new MemoryFeatureFlagStore(), defaultFeatureFlags(false))
    expect(await flags.isEnabled('vilao')).toBe(true)
    await flags.set('vilao', false, 'admin-1')
    await flags.snapshot()
    expect(await route(provider)).toEqual(['openrouter', 'openrouter'])
    await flags.set('vilao', true, 'admin-1')
    await flags.snapshot()
    expect(await route(provider)).toEqual(['openrouter', 'vilao'])
  })

  it('mock luôn thắng công tắc', () => {
    vi.stubEnv('IMAGE_PROVIDER', 'mock')
    vi.stubEnv('AI_PROVIDER', 'vilao')
    expect(create()).toBeInstanceOf(MockImageProvider)
    expect(adminSwitchProblem(true)).toContain('mock')
  })

  it('báo lỗi khi giá trị lạ hoặc thiếu cấu hình', () => {
    expect(adminSwitchProblem(true)).toBeNull()
    vi.stubEnv('AI_PROVIDER', 'abc')
    expect(create).toThrow('AI_PROVIDER')
    vi.stubEnv('AI_PROVIDER', 'vilao')
    vi.stubEnv('VILAO_TRYON_MODEL', '')
    expect(create).toThrow('VILAO_TRYON_MODEL')
    expect(adminSwitchProblem(true)).toContain('VILAO_TRYON_MODEL')
    expect(adminSwitchProblem(false)).toBeNull()
  })
})
