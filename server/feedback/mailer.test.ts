// @vitest-environment node
import { describe, expect, it, vi } from 'vitest'
import { createBrevoMailer, createFeedbackMailer } from './mailer.js'

const mail = { to: 'fitsy.support@gmail.com', subject: '[Fitsy · Báo lỗi] Lỗi', text: 'Dòng 1\n<img src=x> & hết', replyTo: 'khach@example.com' }

describe('feedback mailer', () => {
  it('sends through the Brevo web API with the guest text escaped', async () => {
    const fetchImpl = vi.fn(async (_url: string | URL | Request, _init?: RequestInit) => new Response('{"messageId":"1"}', { status: 201 }))
    await createBrevoMailer({ BREVO_API_KEY: ' khoa ' }, fetchImpl)!.send(mail)
    const [url, init] = fetchImpl.mock.calls[0]
    expect(url).toBe('https://api.brevo.com/v3/smtp/email')
    expect(new Headers(init?.headers).get('api-key')).toBe('khoa')
    expect(JSON.parse(String(init?.body))).toEqual({
      sender: { name: 'Fitsy', email: 'fitsy.support@gmail.com' },
      to: [{ email: mail.to }],
      replyTo: { email: 'khach@example.com' },
      subject: mail.subject,
      htmlContent: '<div style="white-space:pre-wrap">Dòng 1\n&lt;img src=x&gt; &amp; hết</div>',
    })
  })

  it('reports a rejected letter with the status from Brevo', async () => {
    const fetchImpl = vi.fn(async () => new Response('{"code":"unauthorized","message":"unrecognised IP address"}', { status: 401 }))
    await expect(createBrevoMailer({ BREVO_API_KEY: 'khoa' }, fetchImpl)!.send(mail))
      .rejects.toMatchObject({ code: 'brevo_rejected', responseCode: 401, message: expect.stringContaining('unrecognised IP') })
  })

  it('is off until Brevo or SMTP is configured', () => {
    expect(createFeedbackMailer({})).toBeNull()
    expect(createFeedbackMailer({ BREVO_API_KEY: 'khoa' })).not.toBeNull()
    expect(createFeedbackMailer({ SMTP_USER: 'a@example.com', SMTP_PASS: 'b' })).not.toBeNull()
  })
})
