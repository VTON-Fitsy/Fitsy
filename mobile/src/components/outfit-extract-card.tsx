import { Image } from 'expo-image';
import { ActivityIndicator, ScrollView, View, useWindowDimensions } from 'react-native';
import Animated, { FadeIn } from 'react-native-reanimated';

import { AppButton } from '@/components/app-button';
import { AppText } from '@/components/app-text';
import { PressableScale } from '@/components/pressable-scale';
import { protectedImageSource } from '@/services/api-client';
import { radius, spacing, useBrandColors, useColors } from '@/theme';
import type { Garment } from '@/types/api';
import { extractPhotoCopy, intakeCopy } from '../../../src/shared/wardrobe/intake-copy';
import type { WardrobeLanguage } from '../../../src/shared/wardrobe/ui-language';
import { t } from '@/i18n';

type OutfitExtractCardProps = {
  extracting: boolean;
  /** Tủ đầy theo gói: không cho tách thêm. */
  full: boolean;
  maxItems: number;
  onCapture: () => void;
  onPick: () => void;
  /** Dán ảnh từ bộ nhớ tạm vào đúng luồng của thẻ này. */
  onPaste: () => void;
  language: WardrobeLanguage;
  sourceBusy?: boolean;
};

/**
 * Mục riêng trong Tủ đồ: chụp hoặc chọn 1 ảnh (bộ đang mặc, đồ trải phẳng, cả tủ đồ), AI nhận ra từng món
 * (áo, quần, giày, phụ kiện…) rồi tạo ảnh sản phẩm và thêm thẳng vào tủ.
 */
export function OutfitExtractCard({ extracting, full, maxItems, onCapture, onPick, onPaste, language, sourceBusy }: OutfitExtractCardProps) {
  const colors = useColors();
  const copy = extractPhotoCopy[language];
  const { width, fontScale } = useWindowDimensions();
  const wide = width >= 390 && fontScale <= 1.2;
  // Gói không có tách cả bộ (Free): vẫn cho "Thêm một món mỗi ảnh".
  const locked = !full && maxItems <= 0;
  return <View style={{ gap: spacing.md, padding: spacing.md, borderRadius: radius.xl, borderCurve: 'continuous', backgroundColor: colors.surface, boxShadow: '0 1px 3px rgba(20, 26, 60, 0.05)' }}>
    <AppText variant="headline">{copy.heading}</AppText>

    {extracting
      ? <ExtractProgress language={language}/>
      : <View style={{ flexDirection: wide ? 'row' : 'column', gap: spacing.sm }}>
          <AppButton title={copy.camera} icon="camera" disabled={full || locked || sourceBusy} onPress={onCapture} style={wide ? { flex: 1 } : undefined}/>
          <AppButton title={copy.choosePhoto} icon="photo" variant="secondary" disabled={full || locked || sourceBusy} onPress={onPick} style={wide ? { flex: 1 } : undefined}/>
        </View>}
    {!extracting && <AppButton title={intakeCopy[language].paste} variant="secondary" disabled={full || locked || sourceBusy} onPress={onPaste}/>}

    {!extracting && (full
      ? <AppText variant="caption" style={{ color: colors.destructive }}>{copy.full}</AppText>
      : locked && <AppText variant="caption">{copy.notInPlan}</AppText>)}


  </View>;
}

/** Khung "Đang tách món bằng AI…": hiện ở thẻ của luồng đang chạy. */
function ExtractProgress({ language }: { language: WardrobeLanguage }) {
  const colors = useColors();
  const brand = useBrandColors();
  const copy = extractPhotoCopy[language];
  return <Animated.View entering={FadeIn.duration(220)} accessibilityRole="progressbar" accessibilityLabel={copy.working} style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.md, padding: spacing.md, borderRadius: radius.lg, backgroundColor: colors.groupedBackground }}>
    <ActivityIndicator color={brand.primary as string}/>
    <View style={{ flex: 1, gap: 2 }}>
      <AppText variant="headline">{copy.working}</AppText>
      <AppText variant="caption">{copy.wait}</AppText>
    </View>
  </Animated.View>;
}

type SingleItemCardProps = {
  /** Tủ đầy theo gói: không cho thêm. */
  full: boolean;
  /** Số ảnh chọn được mỗi lần (tối đa 5, trừ ảnh đang chờ xem lại). */
  maxPhotos: number;
  language: WardrobeLanguage;
  /** Lượt đang tách thuộc luồng này: hiện tiến trình thay cho các nút. */
  extracting?: boolean;
  sourceBusy?: boolean;
  onCapture: () => void;
  onPick: () => void;
  onPaste: () => void;
};

/**
 * Mục "Thêm một món mỗi ảnh": mỗi ảnh là đúng 1 món (ảnh có lộ món khác cũng bỏ qua), loại món chọn khi xem lại.
 * Chọn được nhiều ảnh một lần (tối đa 5). Gói Free cũng dùng được.
 */
export function SingleItemCard({ full, maxPhotos, language, extracting, sourceBusy, onCapture, onPick, onPaste }: SingleItemCardProps) {
  const colors = useColors();
  const copy = extractPhotoCopy[language];
  const { width, fontScale } = useWindowDimensions();
  const wide = width >= 390 && fontScale <= 1.2;
  const disabled = full || sourceBusy || maxPhotos <= 0;
  return <View style={{ gap: spacing.md, padding: spacing.md, borderRadius: radius.xl, borderCurve: 'continuous', backgroundColor: colors.surface, boxShadow: '0 1px 3px rgba(20, 26, 60, 0.05)' }}>
    <AppText variant="headline">{copy.single}</AppText>
    {extracting ? <ExtractProgress language={language}/> : <>
    <View style={{ flexDirection: wide ? 'row' : 'column', gap: spacing.sm }}>
      <AppButton title={copy.camera} icon="camera" variant="secondary" disabled={disabled} onPress={onCapture} style={wide ? { flex: 1 } : undefined}/>
      <AppButton title={copy.chooseUpTo(Math.max(maxPhotos, 1))} icon="photo" variant="secondary" disabled={disabled} onPress={onPick} style={wide ? { flex: 1 } : undefined}/>
    </View>
    <AppButton title={intakeCopy[language].paste} variant="secondary" disabled={disabled} onPress={onPaste}/>
    </>}
    {full && <AppText variant="caption" style={{ color: colors.destructive }}>{copy.full}</AppText>}
  </View>;
}

/** Món vừa thêm từ cả hai luồng (tách nhiều món / một món mỗi ảnh): khối riêng dưới hai thẻ, bấm để sửa nhanh. */
export function RecentExtractedStrip({ recent, accessToken, language, onOpenGarment }: {
  recent: Garment[];
  accessToken: string | undefined;
  language: WardrobeLanguage;
  onOpenGarment: (garment: Garment) => void;
}) {
  const colors = useColors();
  const copy = extractPhotoCopy[language];
  if (recent.length === 0) return null;
  return <Animated.View entering={FadeIn.duration(220)} style={{ gap: spacing.xs, padding: spacing.md, borderRadius: radius.xl, borderCurve: 'continuous', backgroundColor: colors.surface, boxShadow: '0 1px 3px rgba(20, 26, 60, 0.05)' }}>
    <AppText variant="caption" style={{ fontWeight: '700', color: colors.secondaryLabel }}>{copy.recent}</AppText>
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: spacing.sm }}>
      {recent.map((garment) => <PressableScale
        key={garment.id}
        accessibilityRole="button"
        accessibilityLabel={t('Sửa ') + garment.name}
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
  </Animated.View>;
}
