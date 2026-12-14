import type { MaybePromise } from '../storage/maybe-promise.js'

export interface CreditRepository {
  getBalance(userId: string): MaybePromise<number | null>
  /** Trừ credit; `key` gắn lượt trừ với các lượt hoàn sau này. */
  tryConsume(userId: string, amount: number, key?: string): MaybePromise<number | null>
  /**
   * Hoàn credit. Có `key` thì chỉ hoàn phần còn lại của lượt trừ cùng khoá (tổng hoàn không vượt số đã trừ):
   * hoàn lặp lại hoặc song song không cộng thêm credit, trả null.
   */
  refund(userId: string, amount: number, key?: string): MaybePromise<number | null>
  close(): MaybePromise<void>
}
