import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import Database from 'better-sqlite3'
import { afterEach, describe, expect, it } from 'vitest'
import { SqliteAdminRepository } from '../admin/sqlite-admin-repository.js'
import { BillingService } from './billing-service.js'
import { AuthStore } from '../auth/auth-store.js'
import { SqliteCreditRepository } from '../credits/sqlite-credit-repository.js'
import { SqlitePlanRepository } from '../plans/sqlite-plan-repository.js'
import { SqliteBillingRepository } from './sqlite-billing-repository.js'

const temporaryDirectories: string[] = []

afterEach(() => {
  for (const directory of temporaryDirectories.splice(0)) rmSync(directory, { recursive: true, force: true })
})

describe('SqliteBillingRepository', () => {
  it('activates a plan atomically and does not apply a repeated webhook twice', () => {
    const directory = mkdtempSync(path.join(tmpdir(), 'fitsy-billing-'))
    temporaryDirectories.push(directory)
    const databasePath = path.join(directory, 'test.sqlite')
    const auth = new AuthStore(databasePath)
    auth.createUser({
      id: 'user-1', email: 'customer@example.com', displayName: 'Customer',
      passwordHash: 'hash', passwordSalt: 'salt', createdAt: new Date().toISOString(),
    })
    const credits = new SqliteCreditRepository(databasePath)
    const plans = new SqlitePlanRepository(databasePath)
    const billing = new SqliteBillingRepository(databasePath)
    const order = billing.create({
      id: 'order-1', userId: 'user-1', customerEmail: 'customer@example.com',
      customerName: 'Customer', planId: 'pro', provider: 'payos',
      providerOrderId: '1234567890123', amountVnd: 149_000,
    })

    const first = billing.complete('payos', order.providerOrderId, 'transaction-1', 300)
    const repeated = billing.complete('payos', order.providerOrderId, 'transaction-1', 300)
    const database = new Database(databasePath, { readonly: true })
    const user = database.prepare('SELECT subscription_plan,credit_balance FROM users WHERE id=?').get('user-1') as { subscription_plan: string; credit_balance: number }

    expect(first?.status).toBe('paid')
    expect(repeated?.paidAt).toBe(first?.paidAt)
    expect(user).toEqual({ subscription_plan: 'pro', credit_balance: 305 })
    const ledger = database.prepare('SELECT delta,balance_after,event_type FROM credit_ledger WHERE payment_order_id=?').get(order.id)
    expect(ledger).toEqual({ delta: 300, balance_after: 305, event_type: 'subscription_granted' })

    database.close()
    billing.close()
    plans.close()
    credits.close()
    auth.close()
  })
  it('reuses pending transfers and rolls back duplicate bank transactions including the audit record', async () => {
    const directory = mkdtempSync(path.join(tmpdir(), 'fitsy-transfers-'))
    temporaryDirectories.push(directory)
    const databasePath = path.join(directory, 'test.sqlite')
    const auth = new AuthStore(databasePath)
    const admin = new SqliteAdminRepository(databasePath)
    const repo = new SqliteBillingRepository(databasePath)
    const user = { id: 'user-1', email: 'customer@example.com', displayName: 'Customer', createdAt: new Date().toISOString(),
      role: 'user' as const, status: 'active' as const }
    const reviewer = { ...user, id: 'admin-1', role: 'admin' as const, email: 'admin@example.com' }
    const billing = new BillingService(repo, [], 'https://example.com', undefined, {
      accountNumber: '0000000001', accountName: 'Example account', bankName: 'Example bank',
    })
    try {
      auth.createUser({ ...user, passwordHash: 'hash', passwordSalt: 'salt' })
      const first = await billing.createBankTransfer(user, 'plus')
      expect(await billing.createBankTransfer(user, 'plus')).toEqual(first)
      expect(await billing.myBankTransfers(reviewer)).toEqual([])
      const input = { amountVnd: first.amountVnd, transactionId: 'ABC-001' }
      await billing.confirmBankTransfer(reviewer, first.reference, input)
      await billing.confirmBankTransfer(reviewer, first.reference, input)
      const another = await billing.createBankTransfer(user, 'plus')
      await expect(billing.confirmBankTransfer(reviewer, another.reference, input)).rejects.toMatchObject({ statusCode: 409 })
      expect(await billing.myBankTransfers(user)).toEqual([another])
      expect(admin.listAudit(10)).toEqual([expect.objectContaining({ action: 'billing.transfer_confirmed', targetId: first.id })])
    } finally {
      repo.close()
      admin.close()
      auth.close()
    }
  })
})
