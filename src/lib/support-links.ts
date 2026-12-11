/** Liên kết pháp lý và hỗ trợ, đọc từ biến môi trường (để trống thì không hiện). Dùng ở footer landing và Cài đặt → Giới thiệu. */
const env = import.meta.env

export const privacyUrl = env.VITE_PRIVACY_URL?.trim() || null
export const termsUrl = env.VITE_TERMS_URL?.trim() || null
export const supportEmail = env.VITE_SUPPORT_EMAIL?.trim() || null
