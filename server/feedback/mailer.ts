import nodemailer from 'nodemailer'

export type OutgoingMail = { to: string; subject: string; text: string; replyTo?: string }

export interface FeedbackMailer {
  send(mail: OutgoingMail): Promise<void>
}

/** Hộp thư nhận phản hồi của khách; đổi bằng FEEDBACK_TO_EMAIL. */
export const DEFAULT_FEEDBACK_TO = 'fitsy.support@gmail.com'

const escapeHtml = (value: string) => value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')

/**
 * Gửi thư qua API web của Brevo, vì Render gói Free chặn các cổng SMTP (25, 465, 587).
 * Địa chỉ gửi phải là sender đã xác minh trong Brevo (Settings → Senders).
 */
export const createBrevoMailer = (
  env: NodeJS.ProcessEnv = process.env,
  fetchImpl: typeof fetch = fetch,
): FeedbackMailer | null => {
  const apiKey = env.BREVO_API_KEY?.trim()
  if (!apiKey) return null
  const sender = { name: 'Fitsy', email: env.BREVO_SENDER_EMAIL?.trim() || DEFAULT_FEEDBACK_TO }
  return {
    async send(mail) {
      const response = await fetchImpl('https://api.brevo.com/v3/smtp/email', {
        method: 'POST',
        headers: { 'api-key': apiKey, 'content-type': 'application/json', accept: 'application/json' },
        body: JSON.stringify({
          sender,
          to: [{ email: mail.to }],
          ...(mail.replyTo ? { replyTo: { email: mail.replyTo } } : {}),
          subject: mail.subject,
          // Brevo bắt buộc htmlContent. Nội dung do khách nhập nên phải escape.
          htmlContent: `<div style="white-space:pre-wrap">${escapeHtml(mail.text)}</div>`,
        }),
        signal: AbortSignal.timeout(10_000),
      })
      if (response.ok) return
      const detail = (await response.text().catch(() => '')).slice(0, 300)
      throw Object.assign(new Error(`Brevo từ chối gửi thư: ${detail}`), { code: 'brevo_rejected', responseCode: response.status })
    },
  }
}

/**
 * Gửi thư qua SMTP. Với Gmail: bật xác minh 2 bước cho hộp thư, tạo "Mật khẩu ứng dụng"
 * rồi đặt vào SMTP_PASS (không dùng mật khẩu đăng nhập). Thiếu SMTP_USER/SMTP_PASS thì
 * trả null và route phản hồi báo "chưa cấu hình" thay vì lỗi 500.
 */
export const createSmtpMailer = (env: NodeJS.ProcessEnv = process.env): FeedbackMailer | null => {
  const user = env.SMTP_USER?.trim()
  const pass = env.SMTP_PASS?.trim()
  if (!user || !pass) return null
  const port = Number(env.SMTP_PORT) || 465
  const transport = nodemailer.createTransport({
    host: env.SMTP_HOST?.trim() || 'smtp.gmail.com',
    port,
    secure: port === 465,
    auth: { user, pass },
    // Mặc định socket chờ tới ~10 phút: SMTP treo sẽ giữ request phản hồi rất lâu.
    connectionTimeout: 10_000,
    greetingTimeout: 10_000,
    socketTimeout: 20_000,
  })
  const from = env.SMTP_FROM?.trim() || `Fitsy <${user}>`
  return {
    async send(mail) {
      await transport.sendMail({ from, to: mail.to, subject: mail.subject, text: mail.text, replyTo: mail.replyTo })
    },
  }
}

/** Có BREVO_API_KEY thì gửi qua Brevo, không thì qua SMTP. */
export const createFeedbackMailer = (env: NodeJS.ProcessEnv = process.env): FeedbackMailer | null =>
  createBrevoMailer(env) ?? createSmtpMailer(env)
