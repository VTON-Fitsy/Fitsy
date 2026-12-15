import * as SecureStore from 'expo-secure-store';
import { useSyncExternalStore } from 'react';
import { Platform, Switch, View } from 'react-native';

import { showDialog } from '@/components/app-dialog';
import { AppText } from '@/components/app-text';
import { radius, spacing, useColors } from '@/theme';
import { t } from '@/i18n';

const LABEL = t('Cho bạn mới xem bài dành cho bạn bè trong 15 ngày trước khi kết bạn');
const STORAGE_KEY = 'fitsy.friend-share-past-15d';

/**
 * Lựa chọn của nút gạt được nhớ trên máy (giống chế độ sáng/tối), dùng chung cho màn Bạn bè và trang cá nhân.
 * Trước đây là state cục bộ của màn hình nên chuyển tab (màn bị gỡ) là quay về tắt.
 */
let current: boolean | null = null;
const listeners = new Set<() => void>();

function readSaved(): boolean {
  try {
    const saved = Platform.OS === 'web' ? globalThis.localStorage?.getItem(STORAGE_KEY) ?? null : SecureStore.getItem(STORAGE_KEY);
    return saved === '1';
  } catch {
    return false;
  }
}

function getSnapshot(): boolean {
  if (current === null) current = readSaved();
  return current;
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

function setSharePast15d(next: boolean) {
  current = next;
  listeners.forEach((listener) => listener());
  try {
    if (Platform.OS === 'web') globalThis.localStorage?.setItem(STORAGE_KEY, next ? '1' : '0');
    else void SecureStore.setItemAsync(STORAGE_KEY, next ? '1' : '0').catch(() => undefined);
  } catch {
    // Không lưu được thì vẫn giữ trong phiên này.
  }
}

/** Giá trị `sharePast15d` gửi kèm lời mời, và hàm đổi giá trị (lưu lại trên máy). */
export function useFriendHistoryPreference(): [boolean, (next: boolean) => void] {
  const value = useSyncExternalStore(subscribe, getSnapshot, () => false);
  return [value, setSharePast15d];
}

/**
 * Hỏi lúc gửi hoặc chấp nhận lời mời kết bạn, kèm nút gạt 15 ngày (giống web hỏi riêng ở từng lời mời).
 * Nút gạt mặc định theo lựa chọn lần trước.
 */
export function confirmFriendship(title: string, confirmLabel: string, onConfirm: (sharePast15d: boolean) => void) {
  showDialog(title, undefined, [
    { text: t('Huỷ'), style: 'cancel' },
    { text: confirmLabel, onPress: () => onConfirm(getSnapshot()) },
  ], { toggle: { label: LABEL, value: getSnapshot(), onChange: setSharePast15d } });
}

/**
 * T12: lựa chọn `sharePast15d` gửi kèm khi gửi và khi chấp nhận lời mời kết bạn (giống web FriendsPanel.tsx).
 * Mặc định tắt: bạn mới chỉ thấy bài đăng sau khi kết bạn.
 */
export function FriendHistoryToggle({ value, onChange }: { value: boolean; onChange: (value: boolean) => void }) {
  const colors = useColors();
  return <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm, padding: spacing.md, borderRadius: radius.lg, backgroundColor: colors.surface }}>
    <AppText variant="subhead" style={{ flex: 1 }}>{LABEL}</AppText>
    <Switch value={value} onValueChange={onChange} accessibilityLabel={LABEL}/>
  </View>;
}
