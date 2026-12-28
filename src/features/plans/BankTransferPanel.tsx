import { useState } from 'react'
import { appLanguage, appLocale } from '../../i18n'
import { billingApi } from '../../services/billing-api'
import { paymentCopy } from '../../shared/account/payment-copy'
import type { BankTransferOrder } from '../../types/billing'
import type { SubscriptionPlanId } from '../../types/plans'

type Props = {
  planId: SubscriptionPlanId
  initial?: BankTransferOrder
  disabled: boolean
  onReload: () => void
}

export function BankTransferPanel({ planId, initial, disabled, onReload }: Props) {
  const copy = paymentCopy[appLanguage()]
  const [order, setOrder] = useState(initial)
  const [busy, setBusy] = useState(false)
  const [notice, setNotice] = useState('')
  const bank = order?.bankTransfer

  async function createOrCheck() {
    if (busy || disabled) return
    setBusy(true)
    setNotice('')
    try {
      if (!order) {
        setOrder(await billingApi.createBankTransfer(planId))
        return
      }
      const result = await billingApi.getOrder(order.id)
      if (result.status === 'pending') {
        setOrder({ ...order, bankTransfer: result.bankTransfer ?? null })
        setNotice(copy.awaiting)
      } else {
        setOrder(undefined)
        setNotice(result.status === 'paid' ? copy.paid : copy.ended)
        if (result.status === 'paid') onReload()
      }
    } catch {
      setNotice(order ? copy.checkError : copy.createError)
    } finally { setBusy(false) }
  }

  async function copyField(value: string) {
    try { await navigator.clipboard.writeText(value); setNotice(copy.copied) }
    catch { setNotice(copy.copyFailed) }
  }

  return <div className="space-y-2 text-sm">
    {order && <div className="space-y-3 rounded-2xl border border-current/20 p-3">
      <p className="font-semibold">{copy.awaiting}</p>
      <p className="text-xs leading-5">{bank ? copy.instructions : copy.changed}</p>
      <dl className="space-y-2">
        {[
          [copy.bank, bank?.bankName],
          [copy.holder, bank?.accountName],
          [copy.number, bank?.accountNumber],
          [copy.amount, order.amountVnd.toLocaleString(appLocale()) + ' ₫'],
          [copy.reference, order.reference],
        ].map(([label, value]) => value && <div key={label}>
          <dt className="text-xs opacity-80">{label}</dt>
          <dd className="break-all font-semibold tabular-nums">{value}
            {bank && (label === copy.number || label === copy.reference) && <button type="button"
              className="ml-2 min-h-11 text-xs underline" aria-label={copy.copy + ' ' + label}
              onClick={() => void copyField(value)}>{copy.copy}</button>}
          </dd>
        </div>)}
      </dl>
    </div>}
    <button type="button" className="min-h-11 w-full rounded-2xl border border-current/30 px-4 py-3 text-xs font-bold disabled:opacity-50"
      disabled={disabled || busy} onClick={() => void createOrCheck()}>{busy ? '…' : order ? copy.refresh : copy.direct}</button>
    {notice && <p role="status" className="text-xs">{notice}</p>}
  </div>
}
