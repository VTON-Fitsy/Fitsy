import { fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { PlanSnapshot } from '../../types/plans'
import { PlansPage } from './PlansPage'
import { billingApi } from '../../services/billing-api'
import { tryOnApi } from '../../services/try-on-api'

afterEach(() => { vi.restoreAllMocks() })

const snapshot: PlanSnapshot = {
  current: { planId: 'free', planName: 'Free', unlimited: false, entitlements: { imageCredits: 10, wardrobeItems: 20, savedOutfits: 10, selectedGarments: 8, livePreviewSessions: 0, livePreviewSeconds: 10, livePreviewFastMode: false, extractItemsPerPhoto: 0 } },
  plans: [
    { id: 'free', name: 'Free', description: 'Dùng thử.', monthlyPriceVnd: 0, recommended: false, entitlements: { imageCredits: 10, wardrobeItems: 20, savedOutfits: 10, selectedGarments: 8, livePreviewSessions: 0, livePreviewSeconds: 10, livePreviewFastMode: false, extractItemsPerPhoto: 0 }, highlights: ['10 ảnh tạo thử trọn đời'] },
    { id: 'pro', name: 'Pro', description: 'Sáng tạo.', monthlyPriceVnd: 199000, recommended: true, entitlements: { imageCredits: 200, wardrobeItems: 300, savedOutfits: 150, selectedGarments: 8, livePreviewSessions: 0, livePreviewSeconds: 10, livePreviewFastMode: false, extractItemsPerPhoto: 10 }, highlights: ['200 ảnh mỗi chu kỳ'] },
  ],
}

describe('PlansPage', () => {
  it('shows the current plan and offers VietQR and MoMo for paid plans', async () => {
    vi.spyOn(tryOnApi, 'getCredits').mockRejectedValue(new Error('offline'))
    vi.spyOn(billingApi, 'providers').mockResolvedValue({ providers: [{ id: 'payos', available: true }, { id: 'momo', available: true }] })
    render(<PlansPage snapshot={snapshot} loading={false} error={null} onNavigate={vi.fn()} onReload={vi.fn()} />)
    expect(screen.getByText('Gói hiện tại:')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Gói hiện tại' })).toBeDisabled()
    expect(await screen.findByRole('button', { name: 'VietQR' })).toBeEnabled()
    expect(screen.getByRole('button', { name: 'MoMo' })).toBeEnabled()
    expect(screen.queryByRole('button', { name: 'Chuyển khoản ngân hàng' })).toBeNull()
    expect(screen.getByText('200 ảnh mỗi chu kỳ')).toBeInTheDocument()
    // Số ảnh tính cả ảnh toàn thân: 8 món thì ghi 9 ảnh.
    expect(screen.getAllByText('Tối đa 9 ảnh mỗi lần thử đồ: ảnh toàn thân + 8 món')).toHaveLength(2)
  })
  it('restores a pending transfer from the account and reloads the plan only after the server confirms payment', async () => {
    const reload = vi.fn()
    vi.spyOn(tryOnApi, 'getCredits').mockRejectedValue(new Error('offline'))
    vi.spyOn(billingApi, 'providers').mockResolvedValue({ providers: [{ id: 'bank_transfer', available: true }] })
    const pending = vi.spyOn(billingApi, 'pendingBankTransfers').mockResolvedValue({ orders: [{
      id: 'o1', reference: 'FT0000000000000001', planId: 'pro', amountVnd: 199000, status: 'pending', createdAt: '',
      bankTransfer: { accountNumber: '0000000001', accountName: 'Example account', bankName: 'Example bank' },
    }] })
    const getOrder = vi.spyOn(billingApi, 'getOrder').mockResolvedValue({
      id: 'o1', planId: 'pro', amountVnd: 199000, provider: 'bank_transfer', status: 'paid', paidAt: '', accessExpiresAt: '',
    })
    render(<PlansPage snapshot={snapshot} loading={false} error={null} onNavigate={vi.fn()} onReload={reload} />)
    expect(await screen.findByText('Example bank')).toBeInTheDocument()
    expect(pending).toHaveBeenCalledWith('mine')
    expect(screen.queryByRole('button', { name: 'VietQR' })).toBeNull()
    expect(reload).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: 'Kiểm tra trạng thái' }))
    expect(await screen.findByText('Đã xác nhận thanh toán')).toBeInTheDocument()
    expect(screen.queryByText('Example bank')).toBeNull()
    expect(getOrder).toHaveBeenCalledWith('o1')
    expect(reload).toHaveBeenCalledTimes(1)
  })
})
