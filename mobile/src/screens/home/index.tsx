import { router, useLocalSearchParams, type Href } from 'expo-router';
import { useCallback } from 'react';
import { SafeAreaView } from 'react-native-safe-area-context';

import { AppHeader } from '@/components/app-header';
import { CollapsingHeader } from '@/components/collapsing-header';
import { TryOnScreen } from '@/screens/try-on';
import { useColors } from '@/theme';

/**
 * Tab giữa "Thử đồ AI". Tủ đồ đã thành tab riêng ở thanh dưới; Shop tạm ẩn với người dùng thường
 * (sau này đi cùng tài khoản KOC/KOL/admin).
 * `kocPostId`: nút "Phối lại" ở bài KOC mở tab này kèm id bài; phòng thử mở khay "Từ bài KOC" rồi xoá tham số.
 */
export function HomeScreen() {
  const colors = useColors();
  const { kocPostId } = useLocalSearchParams<{ kocPostId?: string }>();
  const clearKocPost = useCallback(() => router.setParams({ kocPostId: undefined }), []);
  return (
    <SafeAreaView edges={['top']} style={{ flex: 1, backgroundColor: colors.background }}>
      <CollapsingHeader><AppHeader/></CollapsingHeader>
      <TryOnScreen
        onOpenWardrobe={() => router.navigate('/(tabs)/wardrobe' as Href)}
        kocPostId={typeof kocPostId === 'string' && kocPostId ? kocPostId : undefined}
        onKocPostConsumed={clearKocPost}/>
    </SafeAreaView>
  );
}
