import { Directory, File, Paths } from 'expo-file-system';
import { Platform } from 'react-native';

import { clearLastRecommendations, clearPendingExtract, clearWeatherPlace } from '@/services/device-store';
import { clearWardrobePhotos } from '@/services/wardrobe-photo-drafts';

/** Tệp xuất dữ liệu tạo ở màn Cài đặt › Dữ liệu (`fitsy-du-lieu-<ngày>.json`). */
const EXPORT_FILE_PREFIX = 'fitsy-du-lieu-';

function clearExportFiles() {
  for (const entry of new Directory(Paths.cache).list()) {
    if (entry instanceof File && entry.name.startsWith(EXPORT_FILE_PREFIX)) entry.delete();
  }
}

/**
 * Dọn dữ liệu riêng của tài khoản còn lưu trên máy khi đăng xuất: vị trí thời tiết, gợi ý đã lưu,
 * ảnh nháp tủ đồ và tệp xuất dữ liệu. Lỗi từng phần không chặn việc đăng xuất.
 */
export async function clearDeviceDataOnSignOut(userId: string | undefined) {
  const tasks: Promise<unknown>[] = [clearWeatherPlace()];
  if (userId) tasks.push(clearLastRecommendations(userId), clearPendingExtract(userId));
  if (Platform.OS !== 'web') {
    tasks.push(Promise.resolve().then(clearExportFiles));
    if (userId) tasks.push(Promise.resolve().then(() => clearWardrobePhotos(userId)));
  }
  await Promise.allSettled(tasks);
}
