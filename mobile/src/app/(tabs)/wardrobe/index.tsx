import { SafeAreaView } from 'react-native-safe-area-context';

import { WardrobeScreen } from '@/screens/wardrobe';
import { useColors } from '@/theme';

/** Tab "Tủ đồ": các món đồ đã thêm. Không có header riêng (chuông thông báo nằm ở tab Cá nhân). */
export default function WardrobeTab() {
  const colors = useColors();
  return (
    <SafeAreaView edges={['top']} style={{ flex: 1, backgroundColor: colors.background }}>
      <WardrobeScreen fixedMode="garments"/>
    </SafeAreaView>
  );
}
