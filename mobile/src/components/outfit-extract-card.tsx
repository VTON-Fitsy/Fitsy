import { Image } from 'expo-image';
import { ActivityIndicator, ScrollView, View } from 'react-native';
import Animated, { FadeIn } from 'react-native-reanimated';

import { AppButton } from '@/components/app-button';
import { AppText } from '@/components/app-text';
import { AppIcon } from '@/components/icon';
import { PressableScale } from '@/components/pressable-scale';
import { protectedImageSource } from '@/services/api-client';
import { colors, radius, spacing, useBrandColors } from '@/theme';
import type { Garment } from '@/types/api';

type OutfitExtractCardProps = {
  extracting: boolean;
  /** Tủ đầy theo gói: không cho tách thêm. */
  full: boolean;
  maxItems: number;
  recent: Garment[];
  accessToken: string | undefined;
  onCapture: () => void;
  onPick: () => void;
  /** Thêm đúng 1 món theo loại (ảnh có lộ món khác cũng bỏ qua). */
  onAddSingle: () => void;
  onOpenGarment: (garment: Garment) => void;
};

/**
 * Mục riêng trong Tủ đồ: chụp hoặc chọn ảnh một bộ đang mặc, AI nhận ra từng món
 * (áo, quần, giày, phụ kiện…) rồi tạo ảnh sản phẩm và thêm thẳng vào tủ.
 */
export function OutfitExtractCard({ extracting, full, maxItems, recent, accessToken, onCapture, onPick, onAddSingle, onOpenGarment }: OutfitExtractCardProps) {
  const brand = useBrandColors();
  return <View style={{ gap: spacing.md, padding: spacing.md, borderRadius: radius.xl, borderCurve: 'continuous', backgroundColor: colors.surface, boxShadow: '0 1px 3px rgba(20, 26, 60, 0.05)' }}>
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.md }}>
      <View style={{ width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center', backgroundColor: brand.secondary }}>
        <AppIcon name="sparkles" size={22} color={brand.primary}/>
      </View>
      <View style={{ flex: 1, gap: 2 }}>
        <AppText variant="headline">Tách đồ từ outfit</AppText>
        <AppText variant="caption">Chụp hoặc chọn ảnh bộ bạn đang mặc, AI tách từng món (tối đa {maxItems}) vào tủ.</AppText>
      </View>
    </View>

    {extracting
      ? <Animated.View entering={FadeIn.duration(220)} accessibilityRole="progressbar" accessibilityLabel="Đang tách đồ" style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.md, padding: spacing.md, borderRadius: radius.lg, backgroundColor: colors.groupedBackground }}>
          <ActivityIndicator color={brand.primary as string}/>
          <View style={{ flex: 1, gap: 2 }}>
            <AppText variant="headline">Đang tách đồ bằng AI…</AppText>
            <AppText variant="caption">Có thể mất 1–2 phút. Bạn cứ dùng app, món đồ sẽ tự vào tủ khi xong.</AppText>
          </View>
        </Animated.View>
      : <View style={{ flexDirection: 'row', gap: spacing.sm }}>
          <AppButton title="Chụp ảnh" icon="camera" disabled={full} onPress={onCapture} style={{ flex: 1 }}/>
          <AppButton title="Chọn ảnh" icon="photo" variant="secondary" disabled={full} onPress={onPick} style={{ flex: 1 }}/>
        </View>}

    {!extracting && (full
      ? <AppText variant="caption" style={{ color: colors.destructive }}>Tủ đồ đã đầy theo gói hiện tại.</AppText>
      : <AppText variant="caption">Mẹo: ảnh rõ người, đủ sáng, thấy hết bộ đồ sẽ tách chính xác hơn. Mỗi món dùng một lượt tạo ảnh.</AppText>)}

    {!extracting && !full && <PressableScale
      accessibilityRole="button"
      accessibilityLabel="Thêm 1 món đồ"
      onPress={onAddSingle}
      style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm, minHeight: 44, paddingHorizontal: spacing.md, borderRadius: radius.lg, borderWidth: 1, borderColor: colors.separator }}>
      <AppIcon name="plus" size={18} color={brand.primary}/>
      <View style={{ flex: 1 }}>
        <AppText variant="body" style={{ fontWeight: '700', color: colors.label }}>Chỉ thêm 1 món</AppText>
        <AppText variant="caption">Chọn loại đồ, AI bỏ qua các món khác trong ảnh</AppText>
      </View>
      <AppIcon name="chevronRight" size={18} color={colors.secondaryLabel}/>
    </PressableScale>}

    {recent.length > 0 && <Animated.View entering={FadeIn.duration(220)} style={{ gap: spacing.xs }}>
      <AppText variant="caption" style={{ fontWeight: '700', letterSpacing: 0.6, color: colors.secondaryLabel }}>VỪA TÁCH ĐƯỢC</AppText>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: spacing.sm }}>
        {recent.map((garment) => <PressableScale
          key={garment.id}
          accessibilityRole="button"
          accessibilityLabel={'Sửa ' + garment.name}
          onPress={() => onOpenGarment(garment)}
          style={{ width: 92, gap: 4 }}>
          <Image
            source={protectedImageSource(garment.frontProcessedUrl || garment.frontOriginalUrl, accessToken, 320)}
            style={{ width: 92, height: 92, borderRadius: radius.lg, backgroundColor: colors.groupedBackground }}
            contentFit="contain"
            transition={200}
          />
          <AppText variant="caption" numberOfLines={1} style={{ color: colors.label }}>{garment.name}</AppText>
        </PressableScale>)}
      </ScrollView>
    </Animated.View>}
  </View>;
}
