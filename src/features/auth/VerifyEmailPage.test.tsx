import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { authApi } from '../../services/auth-api'
import { readAuthLinkNotice, readEmailLink } from './auth-link'
import { VerifyEmailPage } from './VerifyEmailPage'

vi.mock('../../services/auth-api', () => ({ authApi: { verifyEmail: vi.fn() } }))

const open = (url: string) => window.history.replaceState(null, '', url)

describe('email links', () => {
  beforeEach(() => vi.mocked(authApi.verifyEmail).mockReset())

  it('verifies only after the button is pressed', async () => {
    open('/verify-email#type=signup&token_hash=signup-hash')
    const onVerified = vi.fn()
    vi.mocked(authApi.verifyEmail).mockResolvedValue({ id: 'u1' } as never)
    render(<VerifyEmailPage onVerified={onVerified} onBack={vi.fn()} />)
    expect(authApi.verifyEmail).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: 'Xác minh email' }))
    await waitFor(() => expect(onVerified).toHaveBeenCalled())
    expect(window.location.hash).toBe('')
  })

  it('tells the user when the other inbox still has to confirm', async () => {
    open('/verify-email#type=email_change&token_hash=change-hash')
    vi.mocked(authApi.verifyEmail).mockResolvedValue(null)
    render(<VerifyEmailPage onVerified={vi.fn()} onBack={vi.fn()} />)
    fireEvent.click(screen.getByRole('button', { name: 'Xác nhận đổi email' }))
    expect(await screen.findByText(/hộp thư còn lại/)).toBeInTheDocument()
  })

  it('opens only the Fitsy app from redirect_to', () => {
    open('/verify-email#type=signup&token_hash=abc&redirect_to=' + encodeURIComponent('fitsy://auth-callback'))
    expect(readEmailLink()?.appLink).toBe('fitsy://auth-callback?type=signup&token_hash=abc')
    open('/verify-email#type=signup&token_hash=abc&redirect_to=' + encodeURIComponent('evil://auth-callback'))
    expect(readEmailLink()?.appLink).toBeNull()
  })

  it('explains links that Supabase already handled', () => {
    open('/#error=access_denied&error_code=otp_expired&error_description=Email+link+is+invalid')
    expect(readAuthLinkNotice()?.tone).toBe('error')
    open('/#access_token=a&refresh_token=b&type=signup')
    expect(readAuthLinkNotice()?.text).toMatch(/đã được xác minh/)
    open('/#type=recovery&access_token=a&refresh_token=b')
    expect(readAuthLinkNotice()).toBeNull()
    open('/')
    expect(readAuthLinkNotice()).toBeNull()
  })
})
