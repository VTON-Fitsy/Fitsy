// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { createTestDatabase, type TestDatabase } from '../__tests__/pglite-pool.js'
import { AdminService } from './admin-service.js'
import { PostgresAdminRepository } from './postgres-admin-repository.js'

const USER = '00000000-0000-4000-8000-000000000001'
const claims = (displayName: string, role: 'user' | 'admin' = 'user') => ({
  id: USER, email: 'user@example.com', displayName, createdAt: new Date().toISOString(), role, status: 'active' as const,
})

describe('PostgresAdminRepository.syncUser', () => {
  let test: TestDatabase
  let repository: PostgresAdminRepository
  beforeEach(async () => {
    test = await createTestDatabase()
    await test.createUser(USER, 'user@example.com', 'Tên cũ')
    repository = new PostgresAdminRepository(test.pool)
  })
  afterEach(async () => { await test.close() })

  it('does not write a stale name from an old access token back over a rename', async () => {
    // The user renames themselves: Supabase updates auth.users and the trigger updates the profile.
    await test.db.query("update auth.users set raw_user_meta_data = '{\"display_name\":\"Tên mới\"}' where id = $1", [USER])
    // Requests still arrive with the token issued before the rename.
    const resolved = await repository.syncUser(claims('Tên cũ'), false)
    expect(resolved.displayName).toBe('Tên mới')
    const stored = await test.db.query<{ display_name: string }>('select display_name from profiles where id = $1', [USER])
    expect(stored.rows[0]?.display_name).toBe('Tên mới')
  })

  it('records activity at most once per window and promotes a trusted bootstrap admin', async () => {
    const first = await repository.syncUser(claims('Tên cũ'), false)
    expect(first.lastSeenAt).not.toBeNull()
    const again = await repository.syncUser(claims('Tên cũ'), false)
    expect(again.lastSeenAt).toBe(first.lastSeenAt)
    expect(again.role).toBe('user')
    const promoted = await repository.syncUser(claims('Tên cũ', 'admin'), true)
    expect(promoted.role).toBe('admin')
  })
})

describe('AdminService with PostgreSQL: trusted KOC and audit', () => {
  const ADMIN = '00000000-0000-4000-8000-0000000000aa'
  let test: TestDatabase
  beforeEach(async () => {
    test = await createTestDatabase()
    await test.createUser(USER, 'user@example.com', 'KOC')
    await test.createUser(ADMIN, 'admin@example.com', 'Admin')
    await test.db.query("update profiles set role='koc' where id=$1", [USER])
    await test.db.query("update profiles set role='admin' where id=$1", [ADMIN])
  })
  afterEach(async () => { await test.close() })

  it('stores koc_trusted, audits the change and accepts every new audit action', async () => {
    const repository = new PostgresAdminRepository(test.pool)
    const service = new AdminService(repository, [], 0)
    const admin = await service.resolveAuthenticatedUser({ id: ADMIN, email: 'admin@example.com', displayName: 'Admin', createdAt: new Date().toISOString(), role: 'admin', status: 'active' })
    expect(await repository.getUser(USER)).toMatchObject({ kocTrusted: false })
    expect(await service.isKocTrusted(USER)).toBe(false)
    await expect(service.updateUser(admin, USER, { kocTrusted: true })).resolves.toMatchObject({ kocTrusted: true, role: 'koc' })
    expect(await service.isKocTrusted(USER)).toBe(true)
    expect((await repository.listUsers({ role: 'koc' }))[0]).toMatchObject({ id: USER, kocTrusted: true })
    // Đồng bộ phiên đăng nhập không làm mất cờ.
    expect(await repository.syncUser({ ...claims('KOC'), role: 'user' }, false)).toMatchObject({ kocTrusted: true })
    // Các trường khác đổi thì cờ giữ nguyên.
    expect(await repository.updateUser(USER, { status: 'active' })).toMatchObject({ kocTrusted: true })

    const actions = ['koc_post.approved', 'koc_post.rejected', 'koc_post.unpublished', 'koc_post.sample_passed', 'shop_product.approved', 'shop_product.rejected'] as const
    for (const action of actions) await service.recordAudit(admin, action, USER, { from: 'a', to: 'b' })
    const stored = (await test.db.query<{ action: string }>('select action from admin_audit_logs')).rows.map(row => row.action)
    expect(new Set(stored)).toEqual(new Set([...actions, 'user.koc_trust_changed']))
  })
})
