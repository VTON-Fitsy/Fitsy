// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createTestDatabase, type TestDatabase } from '../__tests__/pglite-pool.js'
import type { GarmentRecord } from './garment.js'
import { PostgresGarmentRepository } from './postgres-garment-repository.js'

const OWNER = '00000000-0000-4000-8000-0000000000b1'
const OTHER = '00000000-0000-4000-8000-0000000000b2'
const id = (n: number) => `00000000-0000-4000-9000-${String(n).padStart(12, '0')}`
const garment = (n: number, userId = OWNER): GarmentRecord => ({
  id: id(n), userId, name: `Áo ${n}`, category: 'tops', frontOriginalKey: `${n}-goc.jpg`, frontProcessedKey: `${n}.png`,
  backOriginalKey: null, backProcessedKey: null, createdAt: '2026-01-01T00:00:00.000Z',
})

describe('PostgresGarmentRepository.deleteMany', () => {
  let test: TestDatabase
  let repository: PostgresGarmentRepository
  beforeEach(async () => {
    test = await createTestDatabase()
    await test.createUser(OWNER, 'owner@example.com')
    await test.createUser(OTHER, 'other@example.com')
    repository = new PostgresGarmentRepository(test.pool)
  })
  afterEach(async () => { await test.close() })

  it('xoá trong một câu lệnh, trả món đã xoá và bỏ qua món của người khác hoặc id lạ', async () => {
    for (const n of [1, 2, 3]) await repository.create(garment(n))
    await repository.create(garment(4, OTHER))

    const query = vi.spyOn(test.pool, 'query')
    const removed = await repository.deleteMany(OWNER, [id(3), 'khong-phai-uuid', id(4), id(1), id(3)])
    expect(query).toHaveBeenCalledTimes(1)
    expect(removed.map((item) => item.id).sort()).toEqual([id(1), id(3)])
    expect(removed.find((item) => item.id === id(1))).toMatchObject({ frontOriginalKey: '1-goc.jpg', frontProcessedKey: '1.png' })
    expect((await repository.list(OWNER)).map((item) => item.id)).toEqual([id(2)])
    expect(await repository.count(OTHER)).toBe(1)

    query.mockClear()
    expect(await repository.deleteMany(OWNER, [])).toEqual([])
    expect(query).not.toHaveBeenCalled()
  })
})
