import { Directory, File, Paths } from 'expo-file-system';
import { Platform } from 'react-native';

import { clearNotificationPrefs } from '@/hooks/use-notification-prefs';
import { forgetRole } from '@/services/account-role-store';
import {
  clearLastRecommendations,
  clearLocalSavedLooks,
  clearLocalWornLog,
  clearPendingExtract,
  clearPendingGeneration,
  clearTryOnSelection,
  clearWardrobePageSize,
  clearWeatherCity,
  clearWeatherPlace,
} from '@/services/device-store';
import { clearPublishing } from '@/services/publish-queue';
import { clearWardrobePhotos } from '@/services/wardrobe-photo-drafts';

/** Tệp xuất dữ liệu tạo ở màn Cài đặt › Dữ liệu (`fitsy-du-lieu-<ngày>.json`). */
const EXPORT_FILE_PREFIX = 'fitsy-du-lieu-';

function clearExportFiles() {
  for (const entry of new Directory(Paths.cache).list()) {
    if (entry instanceof File && entry.name.startsWith(EXPORT_FILE_PREFIX)) entry.delete();
  }
}

/**
 * Dọn dữ liệu riêng của tài khoản còn lưu trên máy khi đăng xuất (kể cả khi phiên bị thu hồi từ xa):
 * vị trí và thành phố thời tiết, tùy chọn thông báo, số món mỗi trang tủ đồ, gợi ý đã lưu, role đã nhớ,
 * bộ đã lưu/lịch sử mặc kiểu cũ chưa tải lên (để không bị tải vào tài khoản đăng nhập sau),
 * bài đang đăng dở, ảnh nháp tủ đồ, món đang chọn ở phòng thử và tệp xuất dữ liệu. Giữ lại lựa chọn của máy: giao diện sáng/tối, ngôn ngữ.
 * Lỗi từng phần không chặn việc đăng xuất.
 */
export async function clearDeviceDataOnSignOut(userId: string | undefined) {
  const tasks: Promise<unknown>[] = [
    clearWeatherPlace(),
    clearWeatherCity(),
    clearNotificationPrefs(),
    clearWardrobePageSize(),
    clearLocalWornLog(),
    clearLocalSavedLooks(),
  ];
  if (userId) tasks.push(clearLastRecommendations(userId), clearPendingExtract(userId), clearPendingGeneration(userId), clearTryOnSelection(userId), forgetRole(userId), clearPublishing(userId));
  if (Platform.OS !== 'web') {
    tasks.push(Promise.resolve().then(clearExportFiles));
    if (userId) tasks.push(Promise.resolve().then(() => clearWardrobePhotos(userId)));
  }
  await Promise.allSettled(tasks);
}
