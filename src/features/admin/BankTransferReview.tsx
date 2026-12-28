import { useRef, useState, type FormEvent } from 'react'
import { billingApi } from '../../services/billing-api'
import type { BankTransferOrder } from '../../types/billing'

import { appLanguage, appLocale } from '../../i18n'
import { paymentCopy } from '../../shared/account/payment-copy'

const amountFormat = new Intl.NumberFormat(appLocale(), { style: 'currency', currency: 'VND' })
const field = 'mt-1 block min-h-11 w-full rounded-xl border border-ink/20 bg-panel px-3 text-sm text-ink'
const button = 'min-h-11 rounded-xl border border-ink/20 px-3 text-sm font-semibold disabled:opacity-50'

export function BankTransferReview({ onReviewed }: { onReviewed: () => void }) {
  const copy = paymentCopy[appLanguage()]
  const [orders, setOrders] = useState<BankTransferOrder[] | null>(null)
  const [reference, setReference] = useState('')
  const [amount, setAmount] = useState('')
  const [transaction, setTransaction] = useState('')
  const [confirmed, setConfirmed] = useState(false)
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')
  const working = useRef(false)
  const ready = /^FT[A-F0-9]{16}$/.test(reference.trim()) && /^[0-9]{1,9}$/.test(amount.trim()) && Number(amount) > 0
    && /^[A-Za-z0-9][A-Za-z0-9._/-]{2,79}$/.test(transaction.trim())
  async function load() {
    if (working.current) return
    working.current = true
    setBusy(true)
    setMessage('')
    try { setOrders((await billingApi.pendingBankTransfers()).orders) }
    catch { setMessage(copy.loadError) }
    finally { working.current = false; setBusy(false) }
  }
  async function submit(event: FormEvent) {
    event.preventDefault()
    if (!ready || !confirmed || working.current) return
    working.current = true
    setBusy(true)
    setMessage('')
    try {
      const order = await billingApi.confirmBankTransfer(reference.trim(), Number(amount), transaction.trim())
      setOrders(current => current?.filter(item => item.id !== order.id) ?? null)
      setMessage(copy.confirmed + ' ' + order.reference + '.')
      onReviewed()
      setReference('')
      setAmount('')
      setTransaction('')
    } catch (error) { setMessage(error instanceof Error ? error.message : copy.confirmError) }
    finally { working.current = false; setBusy(false); setConfirmed(false) }
  }
  return <details className="rounded-2xl border border-ink/15 bg-panel p-4 text-ink">
    <summary className="cursor-pointer font-semibold">{copy.review}</summary>
    <div className="mt-3 space-y-3">
      <button type="button" className={button} disabled={busy} onClick={() => void load()}>{copy.pending}</button>
      {orders && (orders.length > 0 ? <ul className="max-h-56 space-y-1 overflow-y-auto divide-y divide-ink/10">
        {orders.map(order => <li key={order.id} className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-sm tabular-nums">{order.reference} · {order.planId.toUpperCase()} · {amountFormat.format(order.amountVnd)}</span>
          <button type="button" className={button} disabled={busy} onClick={() => {
            setReference(order.reference); setConfirmed(false); setAmount(''); setTransaction(''); setMessage('')
          }}>{copy.choose}</button>
        </li>)}
      </ul> : <p className="text-sm">{copy.empty}</p>)}
      <form onSubmit={event => void submit(event)} className="space-y-3">
        <p className="text-sm text-ink/80">{copy.verify}</p>
        <div className="grid gap-2 md:grid-cols-3">
          <label className="text-sm">{copy.reference}
            <input className={field} value={reference} maxLength={18} disabled={busy}
              onChange={event => { setReference(event.target.value.toUpperCase()); setConfirmed(false) }} />
          </label>
          <label className="text-sm">{copy.received}
            <input className={field} value={amount} maxLength={9} inputMode="numeric" disabled={busy}
              onChange={event => { setAmount(event.target.value); setConfirmed(false) }} />
          </label>
          <label className="text-sm">{copy.transaction}
            <input className={field} value={transaction} maxLength={80} disabled={busy}
              onChange={event => { setTransaction(event.target.value); setConfirmed(false) }} />
          </label>
        </div>
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={confirmed} disabled={!ready || busy}
          onChange={event => setConfirmed(event.target.checked)} /> {copy.checked}</label>
        <button type="submit" className={button} disabled={!ready || !confirmed || busy}>{copy.confirm}</button>
      </form>
      {!!message && <p role="status" className="text-sm">{message}</p>}
    </div>
  </details>
}
