// @vitest-environment node
import type { PoolConfig } from 'pg'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createPostgresPool } from './postgres.js'

const TRANSACTION_URL = 'postgresql://user:pass@aws-0-ap-southeast-1.pooler.supabase.com:6543/postgres'
const SESSION_URL = 'postgresql://user:pass@aws-0-ap-southeast-1.pooler.supabase.com:5432/postgres'
const optionsOf = (url: string) => (createPostgresPool(url) as unknown as { options: PoolConfig }).options

describe('createPostgresPool', () => {
  beforeEach(() => {
    vi.stubEnv('DATABASE_POOL_MAX', '')
    vi.stubEnv('DATABASE_CA_CERT_BASE64', '')
    vi.spyOn(console, 'warn').mockImplementation(() => undefined)
  })
  afterEach(() => {
    vi.unstubAllEnvs()
    vi.restoreAllMocks()
  })

  it('chế độ transaction: giữ sẵn 5 kết nối, phần còn lại đóng sau 10 phút rảnh', () => {
    expect(optionsOf(TRANSACTION_URL)).toMatchObject({ max: 10, min: 5, idleTimeoutMillis: 600_000 })
  })

  it('không giữ nhiều hơn số kết nối tối đa đã đặt', () => {
    vi.stubEnv('DATABASE_POOL_MAX', '3')
    expect(optionsOf(TRANSACTION_URL)).toMatchObject({ max: 3, min: 3 })
  })

  it('chế độ session: trả kết nối rảnh sớm như cũ để không chiếm pool_size', () => {
    expect(optionsOf(SESSION_URL)).toMatchObject({ max: 5, min: 0, idleTimeoutMillis: 30_000 })
  })
})
