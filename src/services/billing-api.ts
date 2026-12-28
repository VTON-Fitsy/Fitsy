import { apiFetch } from './api-client'
import type { BankTransferOrder, ExternalGateway, PaymentOrder, PaymentProvider } from '../types/billing'
import type { SubscriptionPlanId } from '../types/plans'
import { paymentCopy } from '../shared/account/payment-copy'
import { appLanguage, t, tServer } from '../i18n'

const readError = async (response: Response, fallback: string) => {
  const body = await response.json().catch(() => null) as { message?: string } | null
  const message = tServer(body?.message)
  return appLanguage() === 'en' && message === body?.message ? fallback : message ?? fallback
}

export const billingApi = {
  async providers() {
    const response = await apiFetch('/api/billing/providers', { cache: 'no-store' })
    if (!response.ok) throw new Error(await readError(response, paymentCopy[appLanguage()].loadingError))
    return response.json() as Promise<{ providers: Array<{ id: PaymentProvider; available: boolean }> }>
  },
  async createBankTransfer(planId: SubscriptionPlanId) {
    const response = await apiFetch('/api/billing/bank-transfers', {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ planId }),
    })
    if (!response.ok) throw new Error(await readError(response, paymentCopy[appLanguage()].createError))
    return response.json() as Promise<BankTransferOrder>
  },
  async pendingBankTransfers(scope: 'pending' | 'mine' = 'pending') {
    const response = await apiFetch('/api/billing/bank-transfers/' + scope, { cache: 'no-store' })
    if (!response.ok) throw new Error(await readError(response, paymentCopy[appLanguage()].loadError))
    return response.json() as Promise<{ orders: BankTransferOrder[] }>
  },
  async confirmBankTransfer(reference: string, amountVnd: number, transactionId: string) {
    const response = await apiFetch('/api/billing/bank-transfers/' + encodeURIComponent(reference) + '/confirm', {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ amountVnd, transactionId }),
    })
    if (!response.ok) throw new Error(await readError(response, paymentCopy[appLanguage()].confirmError))
    return response.json() as Promise<BankTransferOrder>
  },
  async createCheckout(planId: SubscriptionPlanId, provider: ExternalGateway) {
    const response = await apiFetch('/api/billing/checkout', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ planId, provider }),
    })
    if (!response.ok) throw new Error(await readError(response, t('Không thể bắt đầu thanh toán.')))
    return response.json() as Promise<{ orderId: string; checkoutUrl: string }>
  },
  async getOrder(id: string) {
    const response = await apiFetch('/api/billing/orders/' + encodeURIComponent(id), { cache: 'no-store' })
    if (!response.ok) throw new Error(await readError(response, t('Không thể kiểm tra giao dịch.')))
    return response.json() as Promise<PaymentOrder>
  },
}
