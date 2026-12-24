import type { Session, User } from '@supabase/supabase-js';
import * as Linking from 'expo-linking';
import * as WebBrowser from 'expo-web-browser';
import { onlineManager } from '@tanstack/react-query';
import { createContext, type PropsWithChildren, use, useEffect, useMemo, useRef, useState } from 'react';
import { AppState } from 'react-native';

import { showDialog } from '@/components/app-dialog';
import { apiBaseUrl } from '@/services/api-client';
import { authStorage } from '@/services/auth-storage';
import {
  authConfigurationError,
  getSessionWithTimeout,
  readStoredSession,
  removeStoredSession,
  supabase,
} from '@/services/supabase';
import { appLanguage, t } from '@/i18n';
import { syncMailLanguage } from '@/services/mail-language';
import { clearDeviceDataOnSignOut } from '@/services/sign-out-cleanup';

type AuthContextValue = {
  ready: boolean;
  session: Session | null;
  user: User | null;
  recoveryMode: boolean;
  linkError: string | null;
  /**
   * Liên kết mở app (đặt lại mật khẩu, xác minh) đã được xử lý trước khi app tải lại (đổi ngôn ngữ):
   * màn của liên kết đó không còn việc gì để làm.
   */
  staleInitialLink: boolean;
  configurationError: string | null;
  signIn: (email: string, password: string) => Promise<void>;
  signUp: (name: string, email: string, password: string) => Promise<'signed-in' | 'confirmation-required'>;
  signInWithProvider: (provider: SocialProvider) => Promise<'signed-in' | 'cancelled'>;
  resendConfirmation: (email: string) => Promise<void>;
  requestPasswordReset: (email: string) => Promise<void>;
  /** Mã trong email: `signup` thì đăng nhập luôn, `recovery` thì chuyển sang đặt mật khẩu mới. */
  verifyEmailCode: (email: string, code: string, type: 'signup' | 'recovery') => Promise<void>;
  resetPassword: (password: string) => Promise<void>;
  finishRecovery: () => void;
  /** `everywhere`: thu hồi phiên trên mọi thiết bị (cần mạng; lỗi thì ném lỗi và vẫn giữ đăng nhập). */
  signOut: (options?: { everywhere?: boolean }) => Promise<void>;
};

/** Lỗi đăng nhập kèm mã, để màn đăng nhập nhận ra loại lỗi mà không phải dò câu chữ đã dịch. */
export class AuthFlowError extends Error {
  constructor(message: string, public readonly code: 'email_not_confirmed') {
    super(message);
    this.name = 'AuthFlowError';
  }
}

export const isEmailNotConfirmedError = (error: unknown) =>
  error instanceof AuthFlowError && error.code === 'email_not_confirmed';

/** Lỗi gọi Supabase Auth do mất mạng / không tới được máy chủ (không phải do thông tin sai). */
const isConnectionError = (error: { status?: number; message: string }) =>
  !onlineManager.isOnline()
  || error.status === 0
  || /fetch|network|timeout|connection/i.test(error.message);
/** Lý do Supabase từ chối mật khẩu mới, hoặc null nếu lỗi không phải do mật khẩu. */
const rejectedPassword = (code: string | undefined) => code === 'same_password'
  ? t('Mật khẩu mới phải khác mật khẩu hiện tại.')
  : code === 'weak_password' ? t('Mật khẩu quá yếu hoặc đã bị lộ. Hãy chọn mật khẩu khác.') : null;
const connectionFailure = () => t('Không thể kết nối máy chủ. Hãy kiểm tra mạng hoặc cập nhật ứng dụng rồi thử lại.');

/**
 * Đổi ngôn ngữ thì app tải lại JS và `getInitialURL` trả lại đúng liên kết đã mở app lúc đầu
 * (liên kết đặt lại mật khẩu, xác minh email…). Nhớ liên kết đầu tiên đã xử lý để không xử lý lại
 * mã dùng một lần đã đổi (báo "liên kết hết hạn" hoặc bật lại màn đặt mật khẩu).
 */
const HANDLED_INITIAL_URL_KEY = 'fitsy.handled-initial-url';
const HANDLED_INITIAL_URL_TTL_MS = 24 * 60 * 60_000;
/** Chỉ cần so trùng, không lưu nguyên liên kết (có mã/token) trong máy. */
const fingerprint = (value: string) => {
  let hash = 5381;
  for (let index = 0; index < value.length; index += 1) hash = ((hash * 33) ^ value.charCodeAt(index)) >>> 0;
  return `${value.length}.${hash.toString(36)}`;
};
async function initialUrlAlreadyHandled(url: string) {
  const raw = await authStorage.getItem(HANDLED_INITIAL_URL_KEY).catch(() => null);
  if (!raw) return false;
  try {
    const saved = JSON.parse(raw) as { id?: string; at?: number };
    return saved.id === fingerprint(url) && typeof saved.at === 'number' && Date.now() - saved.at < HANDLED_INITIAL_URL_TTL_MS;
  } catch {
    return false;
  }
}
async function rememberHandledInitialUrl(url: string) {
  await authStorage.setItem(HANDLED_INITIAL_URL_KEY, JSON.stringify({ id: fingerprint(url), at: Date.now() })).catch(() => undefined);
}

/** Supabase báo lỗi liên kết (hết hạn, đã dùng) bằng `error`/`error_code` trong query hoặc trong `#`. */
function linkErrorCode(url: string, query: Record<string, unknown> | null | undefined) {
  const hash = url.includes('#') ? new URLSearchParams(url.slice(url.indexOf('#') + 1)) : null;
  const pick = (name: string) => {
    const fromQuery = query?.[name];
    if (typeof fromQuery === 'string' && fromQuery) return fromQuery;
    return hash?.get(name) || null;
  };
  return pick('error_code') ?? pick('error');
}

const AuthContext = createContext<AuthContextValue | null>(null);

/**
 * Mã dùng một lần đã/đang được đổi lấy phiên. Sau khi đăng nhập Google, cùng một mã
 * có thể về hai đường (kết quả của trình duyệt và sự kiện deep link); mã chỉ đổi được một lần.
 */
const consumedCodes = new Set<string>();

/** Cách đăng nhập xã hội máy chủ có thể bật. */
export type SocialProvider = 'google';
const providerLabels: Record<SocialProvider, string> = { google: 'Google' };
const socialFailure = (provider?: SocialProvider) => provider
  ? t('Không thể đăng nhập bằng {0}. Vui lòng thử lại.', providerLabels[provider])
  : t('Không thể đăng nhập. Vui lòng thử lại.');
/** Mã lỗi máy chủ gửi về deep link có dạng `<provider>_<lý do>`. */
const providerFromAuthError = (code: string): SocialProvider | undefined =>
  (Object.keys(providerLabels) as SocialProvider[]).find(provider => code.startsWith(provider + '_'));
/**
 * Địa chỉ app nhận lại sau khi đăng nhập; máy chủ chỉ chấp nhận địa chỉ trong danh sách của nó.
 * Bản cài đặt cho ra `fitsy://auth-callback`; chạy trong Expo Go cho ra `exp://<máy>:8081/--/auth-callback`,
 * nên khi test bằng Expo Go phải thêm địa chỉ đó (hoặc `exp://*`) vào MOBILE_AUTH_REDIRECT_URLS của máy chủ.
 */
const authRedirect = Linking.createURL('auth-callback');

type HandoffSession = { accessToken: string; refreshToken: string };

const postOAuth = async <T,>(path: string, body: Record<string, string>, provider?: SocialProvider): Promise<T> => {
  // Máy chủ ngủ cần tới ~60 giây để thức; quá thời gian thì báo lỗi thay vì treo màn xác minh.
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 75_000);
  try {
    const response = await fetch(apiBaseUrl + '/api/auth/oauth/' + path, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Fitting-Room-Request': '1' },
      body: JSON.stringify(body),
      signal: controller.signal,
    });
    if (!response.ok) throw new Error('oauth_failed');
    return await response.json() as T;
  } catch {
    throw new Error(socialFailure(provider));
  } finally {
    clearTimeout(timer);
  }
};

/** Lưu trong máy vì Android có thể tắt app khi đang mở trình duyệt đăng nhập. */
const PENDING_SIGN_IN_KEY = 'fitsy.pending-sign-in';
const PENDING_SIGN_IN_TTL_MS = 12 * 60_000;
const readPendingSignIn = async () => {
  const raw = await authStorage.getItem(PENDING_SIGN_IN_KEY).catch(() => null);
  if (!raw) return null;
  try {
    const saved = JSON.parse(raw) as { claimSecret?: string; at?: number };
    return typeof saved.at === 'number' && Date.now() - saved.at < PENDING_SIGN_IN_TTL_MS ? saved.claimSecret ?? null : null;
  } catch {
    return null;
  }
};

/** Đổi mã dùng một lần của máy chủ lấy phiên, chỉ khi chính app này đã bắt đầu lượt đăng nhập đó. */
const claimHandoffSession = async (code: string, provider?: SocialProvider) => {
  if (consumedCodes.has(code)) return;
  consumedCodes.add(code);
  const claimSecret = await readPendingSignIn();
  if (!claimSecret) throw new Error(socialFailure(provider));
  const session = await postOAuth<HandoffSession>('session', { code, claimSecret }, provider);
  await authStorage.removeItem(PENDING_SIGN_IN_KEY).catch(() => undefined);
  const { error } = await supabase.auth.setSession({ access_token: session.accessToken, refresh_token: session.refreshToken });
  if (error) throw new Error(socialFailure(provider));
};

const confirmEmailLink = () => new Promise<boolean>((resolve) => {
  showDialog(
    t('Đăng nhập bằng liên kết này?'),
    t('Chỉ tiếp tục nếu bạn vừa mở liên kết trong email của Fitsy. Liên kết do người khác gửi có thể đưa bạn vào tài khoản của họ.'),
    [
      { text: t('Huỷ'), style: 'cancel', onPress: () => resolve(false) },
      { text: t('Tiếp tục'), onPress: () => resolve(true) },
    ],
  );
});

export function AuthProvider({ children }: PropsWithChildren) {
  const [ready, setReady] = useState(Boolean(authConfigurationError));
  const [session, setSession] = useState<Session | null>(null);
  const [recoveryMode, setRecoveryMode] = useState(false);
  const [linkError, setLinkError] = useState<string | null>(null);
  const [staleInitialLink, setStaleInitialLink] = useState(false);
  /** Tài khoản của phiên gần nhất, để dọn dữ liệu trên máy khi phiên bị thu hồi từ xa. */
  const lastUserId = useRef<string | undefined>(undefined);
  /** Đang chạy `signOut` của app: tự dọn dữ liệu ở đó, listener không dọn lần nữa. */
  const signingOut = useRef(false);

  useEffect(() => {
    if (session?.user.id) lastUserId.current = session.user.id;
  }, [session]);

  const userId = session?.user.id;
  useEffect(() => {
    if (userId) void syncMailLanguage(userId);
  }, [userId]);

  useEffect(() => {
    if (authConfigurationError) {
      return;
    }
    let active = true;
    const restore = async () => {
      try {
        const { data, error } = await getSessionWithTimeout();
        if (!active) return;
        if (!error) {
          setSession(data.session);
          return;
        }
        if (__DEV__) console.warn('Unable to restore auth session:', error);
      } catch (error) {
        if (__DEV__) console.warn('Unable to restore auth session:', error);
      }
      // Mất mạng mà token đã hết hạn: supabase-js chờ làm mới rất lâu rồi báo lỗi, nhưng phiên vẫn
      // còn trong máy (chỉ bị xoá khi máy chủ từ chối). Giữ người dùng đăng nhập bằng phiên đó;
      // có mạng lại thì supabase-js tự làm mới (TOKEN_REFRESHED) hoặc đăng xuất (SIGNED_OUT).
      const stored = await readStoredSession();
      if (active && stored) setSession((current) => current ?? stored);
    };
    void restore().finally(() => {
      if (active) setReady(true);
    });
    const { data: listener } = supabase.auth.onAuthStateChange((event, nextSession) => {
      if (event === 'PASSWORD_RECOVERY') setRecoveryMode(true);
      if (event === 'SIGNED_OUT') {
        setRecoveryMode(false);
        // Phiên bị thu hồi từ xa (đổi mật khẩu, đăng xuất mọi thiết bị…): dọn dữ liệu như khi tự đăng xuất.
        if (!signingOut.current) void clearDeviceDataOnSignOut(lastUserId.current);
      }
      if (event === 'INITIAL_SESSION' && !nextSession) {
        // Mở app lúc mất mạng: supabase-js báo "không có phiên" khi chưa làm mới được token,
        // dù phiên vẫn nằm trong máy. Tin bộ nhớ máy: còn phiên thì giữ, không có thì đúng là đã đăng xuất.
        void readStoredSession().then((stored) => {
          if (!active) return;
          setSession(stored);
          setReady(true);
        });
        return;
      }
      setSession(nextSession);
      setReady(true);
    });
    return () => {
      active = false;
      listener.subscription.unsubscribe();
    };
  }, []);

  useEffect(() => {
    if (authConfigurationError) return;
    const consume = async (url: string | null) => {
      if (!url) return;
      const parsed = Linking.parse(url);
      const path = (parsed.path ?? '').replace(/^\/+/, '');
      const type = parsed.queryParams?.type;
      const isRecovery = path === 'reset-password' || type === 'recovery';
      if (isRecovery) setRecoveryMode(true);
      setLinkError(null);
      setStaleInitialLink(false);

      // Liên kết lỗi từ Supabase (đã dùng, hết hạn: `error_code=otp_expired`…): báo ngay,
      // không để màn "Đang xác minh tài khoản…" quay tới hết giờ.
      if (linkErrorCode(url, parsed.queryParams)) {
        setLinkError(isRecovery
          ? t('Liên kết đặt lại mật khẩu không hợp lệ hoặc đã hết hạn.')
          : t('Liên kết xác thực không hợp lệ hoặc đã hết hạn.'));
        return;
      }

      // Quay về từ đăng nhập Google (máy chủ Fitsy gửi kèm mã dùng một lần).
      const handoff = parsed.queryParams?.fitsy_code;
      if (typeof handoff === 'string') {
        try {
          await claimHandoffSession(handoff);
        } catch {
          setLinkError(socialFailure());
        }
        return;
      }
      const authError = parsed.queryParams?.auth_error;
      if (authError) {
        // Người dùng tự huỷ ở trang của provider thì không phải lỗi để báo.
        const code = typeof authError === 'string' ? authError : '';
        setLinkError(code.endsWith('_cancelled') ? null : socialFailure(providerFromAuthError(code)));
        return;
      }

      // Trang web của Fitsy mở app kèm mã trong email (mẫu mail ở supabase/templates).
      const tokenHash = parsed.queryParams?.token_hash;
      if (typeof tokenHash === 'string') {
        if (consumedCodes.has(tokenHash)) return;
        consumedCodes.add(tokenHash);
        if (!await confirmEmailLink()) {
          consumedCodes.delete(tokenHash);
          if (isRecovery) setRecoveryMode(false);
          setStaleInitialLink(true);
          return;
        }
        const { error } = await supabase.auth.verifyOtp({ token_hash: tokenHash, type: isRecovery ? 'recovery' : 'email' });
        if (error) {
          // Mất mạng thì mã vẫn còn dùng được: cho mở lại liên kết.
          if (isConnectionError(error)) consumedCodes.delete(tokenHash);
          setLinkError(isConnectionError(error)
            ? connectionFailure()
            : isRecovery
              ? t('Liên kết đặt lại mật khẩu không hợp lệ hoặc đã hết hạn.')
              : t('Liên kết xác thực không hợp lệ hoặc đã hết hạn.'));
        }
        return;
      }

      const code = parsed.queryParams?.code;
      if (typeof code === 'string') {
        if (consumedCodes.has(code)) return;
        consumedCodes.add(code);
        const { error } = await supabase.auth.exchangeCodeForSession(code);
        if (error) setLinkError(t('Liên kết xác thực không hợp lệ hoặc đã hết hạn.'));
        return;
      }

      const hash = url.includes('#') ? new URLSearchParams(url.split('#')[1]) : null;
      if (isRecovery || hash?.get('type') === 'recovery') {
        setLinkError(t('Liên kết đặt lại mật khẩu không hợp lệ hoặc đã hết hạn.'));
      } else if (hash?.has('access_token')) {
        // Không đăng nhập bằng token nằm sẵn trong link: ai cũng tạo được link chứa phiên của họ.
        setLinkError(t('Email đã được xác minh. Hãy đăng nhập để tiếp tục.'));
      } else if (path === 'auth-callback') {
        // Mở màn xác minh mà liên kết không có mã nào dùng được.
        setLinkError(t('Liên kết xác thực không hợp lệ hoặc đã hết hạn.'));
      }
    };
    void Linking.getInitialURL().then(async (url) => {
      if (!url) return;
      if (await initialUrlAlreadyHandled(url)) {
        setStaleInitialLink(true);
        return;
      }
      await rememberHandledInitialUrl(url);
      await consume(url);
    });
    const linkSubscription = Linking.addEventListener('url', ({ url }) => { void consume(url); });
    const appStateSubscription = AppState.addEventListener('change', (state) => {
      if (state === 'active') supabase.auth.startAutoRefresh();
      else supabase.auth.stopAutoRefresh();
    });
    return () => {
      linkSubscription.remove();
      appStateSubscription.remove();
    };
  }, []);

  const value = useMemo<AuthContextValue>(() => ({
    ready,
    session,
    user: session?.user ?? null,
    recoveryMode,
    linkError,
    staleInitialLink,
    configurationError: authConfigurationError,
    signIn: async (email, password) => {
      setLinkError(null);
      const { error } = await supabase.auth.signInWithPassword({ email: email.trim().toLowerCase(), password });
      if (error) {
        const unconfirmed = error.code === 'email_not_confirmed' || /email not confirmed/i.test(error.message);
        if (unconfirmed) {
          throw new AuthFlowError(t('Email chưa được xác minh. Hãy kiểm tra hộp thư hoặc gửi lại email xác minh.'), 'email_not_confirmed');
        }
        const invalidCredentials =
          error.code === 'invalid_credentials'
          || /invalid login credentials|invalid credentials/i.test(error.message);
        if (invalidCredentials) {
          throw new Error(t('Email hoặc mật khẩu không đúng.'));
        }
        throw new Error(isConnectionError(error)
          ? connectionFailure()
          : t('Chưa thể đăng nhập. Vui lòng thử lại sau.'));
      }
    },
    signUp: async (name, email, password) => {
      setLinkError(null);
      const { data, error } = await supabase.auth.signUp({
        email: email.trim().toLowerCase(),
        password,
        options: {
          // `lang` để mẫu mail chọn tiếng Việt hay tiếng Anh.
          data: { display_name: name.trim(), lang: appLanguage() },
          emailRedirectTo: Linking.createURL('auth-callback'),
        },
      });
      if (error) {
        throw new Error(isConnectionError(error)
          ? connectionFailure()
          : rejectedPassword(error.code) ?? t('Chưa thể tạo tài khoản. Hãy kiểm tra thông tin hoặc đăng nhập nếu bạn đã có tài khoản.'));
      }
      return data.session ? 'signed-in' : 'confirmation-required';
    },
    signInWithProvider: async (provider) => {
      setLinkError(null);
      const { url, claimSecret } = await postOAuth<{ url: string; claimSecret: string }>(`${provider}/mobile`, { redirect: authRedirect }, provider);
      await authStorage.setItem(PENDING_SIGN_IN_KEY, JSON.stringify({ claimSecret, at: Date.now() }));
      const result = await WebBrowser.openAuthSessionAsync(url, authRedirect);
      if (result.type !== 'success') return 'cancelled';
      const params = Linking.parse(result.url).queryParams ?? {};
      if (params.auth_error === `${provider}_cancelled`) return 'cancelled';
      if (params.auth_error) throw new Error(socialFailure(provider));
      const handoff = params.fitsy_code;
      if (typeof handoff !== 'string') throw new Error(socialFailure(provider));
      await claimHandoffSession(handoff, provider);
      return 'signed-in';
    },
    resendConfirmation: async (email) => {
      const { error } = await supabase.auth.resend({
        type: 'signup',
        email: email.trim().toLowerCase(),
        options: { emailRedirectTo: Linking.createURL('auth-callback') },
      });
      if (error) {
        const rateLimited = error.status === 429 || /rate limit|too many/i.test(error.message);
        throw new Error(rateLimited
          ? t('Bạn vừa yêu cầu gửi email. Vui lòng đợi khoảng một phút rồi thử lại.')
          : isConnectionError(error)
            ? connectionFailure()
            : t('Chưa thể gửi lại email xác minh. Vui lòng thử lại sau.'));
      }
    },
    requestPasswordReset: async (email) => {
      const { error } = await supabase.auth.resetPasswordForEmail(email.trim().toLowerCase(), {
        redirectTo: Linking.createURL('reset-password'),
      });
      // Lỗi gửi chỉ xảy ra với email có tài khoản, nên không báo riêng để tránh lộ email đã đăng ký.
      if (error && isConnectionError(error)) throw new Error(connectionFailure());
    },
    verifyEmailCode: async (email, code, type) => {
      setLinkError(null);
      const { error } = await supabase.auth.verifyOtp({
        email: email.trim().toLowerCase(),
        token: code,
        type: type === 'recovery' ? 'recovery' : 'email',
      });
      if (!error) return;
      throw new Error(isConnectionError(error)
        ? connectionFailure()
        : error.status === 429
          ? t('Bạn đã thử quá nhiều lần. Vui lòng đợi rồi thử lại.')
          : t('Mã hoặc liên kết không đúng hoặc đã hết hạn. Hãy yêu cầu email mới.'));
    },
    resetPassword: async (password) => {
      if (!session) throw new Error(t('Liên kết đặt lại mật khẩu không hợp lệ hoặc đã hết hạn.'));
      const { error } = await supabase.auth.updateUser({ password });
      if (error) throw new Error(rejectedPassword(error.code) ?? t('Chưa thể cập nhật mật khẩu. Vui lòng yêu cầu liên kết mới.'));
      setRecoveryMode(false);
      setLinkError(null);
    },
    finishRecovery: () => {
      setRecoveryMode(false);
      setLinkError(null);
    },
    signOut: async ({ everywhere = false } = {}) => {
      const userId = session?.user.id ?? lastUserId.current;
      signingOut.current = true;
      try {
        if (everywhere) {
          // Thu hồi mọi phiên của tài khoản: bắt buộc tới được máy chủ, không thì vẫn giữ đăng nhập và báo lỗi.
          if (!onlineManager.isOnline()) throw new Error(t('Cần có mạng để đăng xuất khỏi mọi thiết bị. Vui lòng thử lại khi có mạng.'));
          const { error } = await supabase.auth.signOut({ scope: 'global' });
          if (error) {
            throw new Error(isConnectionError(error)
              ? t('Cần có mạng để đăng xuất khỏi mọi thiết bị. Vui lòng thử lại khi có mạng.')
              : t('Không thể đăng xuất.'));
          }
        } else {
          // Như web: chỉ thu hồi phiên của máy này. supabase-js vẫn gọi máy chủ trước khi xoá phiên,
          // nên mất mạng thì nó báo lỗi và giữ phiên: khi đó tự xoá phiên khỏi bộ nhớ máy.
          const { error } = await supabase.auth.signOut({ scope: 'local' })
            .catch((cause: unknown) => ({ error: cause instanceof Error ? cause : new Error(String(cause)) }));
          if (error) {
            if (__DEV__) console.warn('Remote sign-out failed, clearing the local session:', error);
            await removeStoredSession();
          }
        }
        // Chỉ dọn dữ liệu trên máy khi phiên thật sự đã hết; còn phiên thì báo lỗi, giữ nguyên.
        if (await readStoredSession()) throw new Error(t('Không thể đăng xuất.'));
        setSession(null);
        setRecoveryMode(false);
        setLinkError(null);
        await clearDeviceDataOnSignOut(userId);
      } finally {
        signingOut.current = false;
      }
    },
  }), [linkError, ready, recoveryMode, session, staleInitialLink]);

  return <AuthContext value={value}>{children}</AuthContext>;
}

export function useAuth() {
  const context = use(AuthContext);
  if (!context) throw new Error(t('useAuth phải được dùng bên trong AuthProvider.'));
  return context;
}
