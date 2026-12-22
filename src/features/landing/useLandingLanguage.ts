import { appLanguage, setAppLanguage } from '../../i18n'
import { landingCopy } from './landing-copy'

/**
 * Ngôn ngữ của landing = ngôn ngữ của cả app. Đổi thì tải lại trang như trong Cài đặt: nhiều màn khai báo sẵn
 * câu chữ ở cấp module, đổi tại chỗ thì các màn mở sau đó (đăng nhập, quên mật khẩu…) lẫn hai thứ tiếng.
 */
export function useLandingLanguage() {
  const language = appLanguage()
  return { language, copy: landingCopy[language], setLanguage: setAppLanguage }
}
