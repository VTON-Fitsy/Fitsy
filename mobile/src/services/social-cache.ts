import type { QueryClient } from '@tanstack/react-query';

import type { SocialSnapshot } from '@/types/api';

/**
 * Ghi ảnh chụp xã hội mới từ máy chủ vào bộ nhớ đệm. Huỷ lượt tải `['social']` đang chạy trước,
 * để phản hồi cũ của lượt đó không đè lên kết quả vừa nhận.
 */
export async function storeSocialSnapshot(queryClient: QueryClient, snapshot: SocialSnapshot) {
  await queryClient.cancelQueries({ queryKey: ['social'], exact: true });
  queryClient.setQueryData(['social'], snapshot);
}
