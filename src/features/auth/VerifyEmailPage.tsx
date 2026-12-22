import { LoaderCircle, MailCheck } from 'lucide-react'
import { useState } from 'react'
import { t } from '../../i18n'
import { authApi } from '../../services/auth-api'
import { BrandLogo } from '../../shared/components/BrandMark'
import type { AuthUser } from '../../types/auth'
import { emailChangePendingText, readEmailLink } from './auth-link'

type VerifyEmailPageProps = {
  onVerified: (user: AuthUser, notice: string) => void
  onBack: () => void
}

/**
 * Phải bấm nút mới xác minh: một số hộp thư tự mở link để quét virus, nếu xác minh ngay khi mở
 * thì mã dùng một lần bị tiêu trước khi người dùng thấy thư.
 */
export function VerifyEmailPage({ onVerified, onBack }: VerifyEmailPageProps) {
  const [link] = useState(readEmailLink)
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [pendingText, setPendingText] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(link ? null : t('Liên kết xác thực không hợp lệ hoặc đã hết hạn.'))
  const isEmailChange = link?.type === 'email_change'

  const confirm = async () => {
    if (!link || link.type === 'recovery') return
    setIsSubmitting(true)
    setError(null)
    try {
      const user = await authApi.verifyEmail({ type: link.type, tokenHash: link.tokenHash })
      window.history.replaceState(null, '', window.location.pathname)
      if (user) onVerified(user, isEmailChange ? t('Đã cập nhật địa chỉ email.') : t('Email đã được xác minh.'))
      else setPendingText(emailChangePendingText())
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : t('Liên kết xác thực không hợp lệ hoặc đã hết hạn.'))
    } finally {
      setIsSubmitting(false)
    }
  }

  const primaryClass = 'flex w-full items-center justify-center gap-2 rounded-2xl bg-ink px-5 py-3.5 text-sm font-bold text-white transition hover:bg-black focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#6E4BF2] disabled:cursor-not-allowed disabled:opacity-50'
  const secondaryClass = 'flex w-full items-center justify-center gap-2 rounded-2xl border border-black/15 bg-white px-5 py-3.5 text-sm font-bold text-ink transition hover:border-[#6E4BF2] hover:text-[#6E4BF2] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#6E4BF2] disabled:cursor-not-allowed disabled:opacity-50'

  return (
    <main className="grid min-h-[100dvh] place-items-center bg-canvas p-4">
      <section className="w-full max-w-md rounded-[26px] border border-white/75 bg-panel p-6 text-center shadow-[0_30px_90px_rgba(23,33,29,0.14)] sm:p-9">
        <div className="flex justify-center"><BrandLogo markClassName="size-11 !bg-[#111114] [&_polygon]:!fill-white" wordmarkClassName="text-lg [&_.align-super]:!text-ink" /></div>
        <MailCheck size={34} className="mx-auto mt-8 text-[#6E4BF2]" aria-hidden="true" />
        <h1 className="mt-4 font-display text-2xl font-bold text-ink">{isEmailChange ? t('Xác nhận đổi email') : t('Xác minh email')}</h1>
        {!pendingText && link && <p className="mt-2 text-sm leading-6 text-ink/60">{isEmailChange ? t('Bấm nút bên dưới để xác nhận địa chỉ email này.') : t('Bấm nút bên dưới để xác minh email và vào Fitsy.')}</p>}

        {pendingText && <p className="mt-4 rounded-2xl border border-emerald-100 bg-emerald-50 px-4 py-3 text-sm leading-6 text-emerald-800" role="status">{pendingText}</p>}
        {error && <p className="mt-4 rounded-2xl border border-red-100 bg-red-50 px-4 py-3 text-sm leading-6 text-red-700" role="alert">{error}</p>}

        <div className="mt-6 space-y-3">
          {link && !pendingText && !error && link.appLink && <a href={link.appLink} className={primaryClass}>{t('Mở ứng dụng Fitsy')}</a>}
          {link && !pendingText && (
            <button type="button" onClick={() => void confirm()} disabled={isSubmitting} className={link.appLink && !error ? secondaryClass : primaryClass}>
              {isSubmitting && <LoaderCircle size={17} className="animate-spin" />}
              {link.appLink ? t('Xác minh trên trình duyệt này') : isEmailChange ? t('Xác nhận đổi email') : t('Xác minh email')}
            </button>
          )}
          {(error || pendingText) && <button type="button" onClick={onBack} className={secondaryClass}>{t('Về Fitsy')}</button>}
        </div>
      </section>
    </main>
  )
}
