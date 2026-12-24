import { fireEvent, render, screen } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { SocialSnapshot } from '../../../server/social/types'
import { socialApi } from '../../services/social-api'
import type { AuthUser } from '../../types/auth'
import { OnboardingFlow } from './OnboardingFlow'

vi.mock('../../services/onboarding-api', () => ({ saveOnboardingStatus: vi.fn(async () => 'completed') }))
vi.mock('../../services/style-profile-api', () => ({ saveOnboardingStylePreferences: vi.fn(async () => undefined) }))

const user = { id: 'u1', displayName: 'Nguoi Moi' } as AuthUser
const snapshot = {
  me: { id: 'u1', username: 'nguoi_moi', avatar: '', birthDate: null, defaultVisibility: 'private', invitePolicy: 'known' },
} as unknown as SocialSnapshot

const goToLastStep = async () => {
  fireEvent.click(await screen.findByRole('button', { name: /Tiếp tục/ }))
  await screen.findByText('Gu thời trang')
  fireEvent.click(screen.getByRole('button', { name: /Tiếp tục/ }))
  await screen.findByText('Quyền riêng tư')
}

describe('OnboardingFlow - bước cuối', () => {
  beforeEach(() => {
    window.localStorage.clear()
    vi.spyOn(socialApi, 'snapshot').mockResolvedValue(snapshot)
    vi.spyOn(socialApi, 'act').mockResolvedValue(snapshot)
  })

  it('tài khoản mới: Hoàn tất rồi vào bảng việc', async () => {
    const onComplete = vi.fn()
    render(<OnboardingFlow user={user} hasGarments={false} firstRun onComplete={onComplete} onDismiss={vi.fn()} />)
    await goToLastStep()
    fireEvent.click(screen.getByRole('button', { name: 'Hoàn tất' }))
    await vi.waitFor(() => expect(onComplete).toHaveBeenCalledWith('guide'))
  })

  it('mở lại từ Cài đặt: vẫn đi thẳng tới thêm món', async () => {
    const onComplete = vi.fn()
    render(<OnboardingFlow user={user} hasGarments={false} onComplete={onComplete} onDismiss={vi.fn()} />)
    await goToLastStep()
    fireEvent.click(screen.getByRole('button', { name: 'Thêm món đầu tiên' }))
    await vi.waitFor(() => expect(onComplete).toHaveBeenCalledWith('upload'))
  })
})
