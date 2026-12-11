import { authStorage } from '@/services/auth-storage';
import type { AccountRole } from '@/types/api';

/** Lưu role đã biết trên máy để lần mở app sau biết ngay là KOC hay không, không phải chờ mạng. */

const roleKey = (userId: string) => 'fitsy.account-role.' + userId;
const accountRoles: AccountRole[] = ['user', 'koc', 'moderator', 'admin'];

export async function readRememberedRole(userId: string): Promise<AccountRole | null> {
  const value = await authStorage.getItem(roleKey(userId)).catch(() => null);
  return value && (accountRoles as string[]).includes(value) ? value as AccountRole : null;
}

export async function rememberRole(userId: string, role: AccountRole) {
  await authStorage.setItem(roleKey(userId), role).catch(() => undefined);
}
