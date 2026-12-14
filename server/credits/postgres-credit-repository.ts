import type { PostgresPool } from '../storage/postgres.js'
import { withTransaction } from '../storage/postgres.js'
import type { CreditRepository } from './credit-repository.js'

export class PostgresCreditRepository implements CreditRepository {
  constructor(private readonly pool: PostgresPool) {}

  async getBalance(userId: string): Promise<number | null> {
    const result = await this.pool.query<{ credit_balance: number }>(
      'SELECT credit_balance FROM profiles WHERE id = $1',
      [userId],
    )
    return result.rows[0]?.credit_balance ?? null
  }

  async tryConsume(userId: string, amount: number, key?: string): Promise<number | null> {
    const result = await this.pool.query<{ credit_balance: number }>(
      `WITH changed AS (
         UPDATE profiles
         SET credit_balance = credit_balance - $2
         WHERE id = $1 AND credit_balance >= $2
         RETURNING credit_balance
       )
       INSERT INTO credit_ledger(user_id,delta,balance_after,event_type,generation_key)
       SELECT $1,-$2,credit_balance,'generation_reserved',$3 FROM changed
       RETURNING balance_after AS credit_balance`,
      [userId, amount, key ?? null],
    )
    return result.rows[0]?.credit_balance ?? null
  }

  async refund(userId: string, amount: number, key?: string): Promise<number | null> {
    if (!key) return this.refundUnkeyed(userId, amount)
    return withTransaction(this.pool, async client => {
      // Khoá hồ sơ để các lượt hoàn song song của cùng tài khoản chạy lần lượt, rồi mới đếm
      // phần đã hoàn của lượt trừ này: tổng hoàn không bao giờ vượt số đã trừ (T6).
      const locked = await client.query('SELECT id FROM profiles WHERE id=$1 FOR UPDATE', [userId])
      if (!locked.rows.length) return null
      const totals = await client.query<{ reserved: number; refunded: number }>(
        `SELECT coalesce(sum(-delta) FILTER (WHERE event_type='generation_reserved'),0)::int AS reserved,
                coalesce(sum(delta) FILTER (WHERE event_type='generation_refunded'),0)::int AS refunded
         FROM credit_ledger WHERE user_id=$1 AND generation_key=$2`,
        [userId, key],
      )
      const remaining = (totals.rows[0]?.reserved ?? 0) - (totals.rows[0]?.refunded ?? 0)
      if (amount > remaining) return null
      const result = await client.query<{ credit_balance: number }>(
        `WITH changed AS (
           UPDATE profiles SET credit_balance = least(1000000, credit_balance + $2) WHERE id = $1 RETURNING credit_balance
         )
         INSERT INTO credit_ledger(user_id,delta,balance_after,event_type,generation_key)
         SELECT $1,$2,credit_balance,'generation_refunded',$3 FROM changed
         RETURNING balance_after AS credit_balance`,
        [userId, amount, key],
      )
      return result.rows[0]?.credit_balance ?? null
    })
  }

  private async refundUnkeyed(userId: string, amount: number): Promise<number | null> {
    const result = await this.pool.query<{ credit_balance: number }>(
      `WITH changed AS (
         UPDATE profiles
         SET credit_balance = least(1000000, credit_balance + $2)
         WHERE id = $1
         RETURNING credit_balance
       )
       INSERT INTO credit_ledger(user_id,delta,balance_after,event_type)
       SELECT $1,$2,credit_balance,'generation_refunded' FROM changed
       RETURNING balance_after AS credit_balance`,
      [userId, amount],
    )
    return result.rows[0]?.credit_balance ?? null
  }

  async close(): Promise<void> {}
}
