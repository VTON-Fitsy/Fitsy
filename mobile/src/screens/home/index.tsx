import { router, useLocalSearchParams, type Href } from 'expo-router';
import { useCallback } from 'react';
import { SafeAreaView } from 'react-native-safe-area-context';

import { TryOnScreen } from '@/screens/try-on';
import { useColors } from '@/theme';

/**
 * Tab giữa "Thử đồ AI". Tủ đồ đã thành tab riêng ở thanh dưới; Shop tạm ẩn với người dùng thường
 * (sau này đi cùng tài khoản KOC/KOL/admin).
 * `kocPostId`: nút "Phối lại" ở bài KOC mở tab này kèm id bài; phòng thử mở khay "Từ bài KOC" rồi xoá tham số.
 */
export function HomeScreen() {
  const colors = useColors();
  const { kocPostId, sampleLook } = useLocalSearchParams<{ kocPostId?: string; sampleLook?: string }>();
  const clearKocPost = useCallback(() => router.setParams({ kocPostId: undefined }), []);
  const clearSampleLook = useCallback(() => router.setParams({ sampleLook: undefined }), []);
  return (
    <SafeAreaView edges={['top']} style={{ flex: 1, backgroundColor: colors.background }}>
      <TryOnScreen
        onOpenWardrobe={() => router.navigate('/(tabs)/wardrobe' as Href)}
        kocPostId={typeof kocPostId === 'string' && kocPostId ? kocPostId : undefined}
        onKocPostConsumed={clearKocPost}
        sampleLookId={typeof sampleLook === 'string' && sampleLook ? sampleLook : undefined}
        onSampleLookConsumed={clearSampleLook}/>
    </SafeAreaView>
  );
}
