import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Image } from 'expo-image';
import * as ImagePicker from 'expo-image-picker';
import { router, Stack } from 'expo-router';
import { useState } from 'react';
import { Pressable, TextInput, View } from 'react-native';

import { AppButton } from '@/components/app-button';
import { AppText } from '@/components/app-text';
import { AppIcon } from '@/components/icon';
import { KeyboardScrollView } from '@/components/keyboard-scroll-view';
import { Notice } from '@/components/notice';
import { SegmentedControl } from '@/components/segmented-control';
import { apiRequest } from '@/services/api-client';
import { haptic } from '@/services/haptics';
import { imageUploadFile, shrinkForUpload } from '@/services/image-upload';
import { radius, spacing, useBrandColors, useColors } from '@/theme';
import type { SocialSnapshot } from '@/types/api';
import { t } from '@/i18n';
import { storeSocialSnapshot } from '@/services/social-cache';

const MAX_IMAGES = 3;
type Visibility = 'friends' | 'private';
const VISIBILITY_OPTIONS = [
  { value: 'friends', label: t('Bạn bè') },
  { value: 'private', label: t('Chỉ mình tôi') },
] as const satisfies readonly { value: Visibility; label: string }[];

/** Đăng 1–3 ảnh outfit lên bảng tin (bạn bè hoặc chỉ mình tôi). Máy chủ nén ảnh. */
export default function PostCreateRoute() {
  const colors = useColors();
  const brand = useBrandColors();
  const queryClient = useQueryClient();
  const social = useQuery({ queryKey: ['social'], queryFn: () => apiRequest<SocialSnapshot>('/api/social') });
  const [assets, setAssets] = useState<ImagePicker.ImagePickerAsset[]>([]);
  const [caption, setCaption] = useState('');
  const [visibility, setVisibility] = useState<Visibility>(() => social.data?.me.defaultVisibility === 'private' ? 'private' : 'friends');
  const [pickError, setPickError] = useState('');

  const pick = async () => {
    setPickError('');
    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images'],
      quality: 0.9,
      allowsMultipleSelection: true,
      selectionLimit: MAX_IMAGES,
    });
    if (result.canceled) return;
    const usable = result.assets.filter((asset) => {
      try { imageUploadFile(asset, 'outfit.jpg'); return true; } catch { return false; }
    }).slice(0, MAX_IMAGES);
    if (usable.length < result.assets.length) setPickError(t('Ảnh cần có định dạng JPG, PNG hoặc WebP.'));
    setAssets(usable);
  };

  const publish = useMutation({
    mutationFn: async () => {
      const form = new FormData();
      const prepared = await Promise.all(assets.map(shrinkForUpload));
      prepared.forEach((asset, index) => form.append('images', imageUploadFile(asset, `outfit-${index + 1}.jpg`)));
      form.append('kind', 'post');
      form.append('caption', caption.trim());
      form.append('visibility', visibility);
      form.append('groupIds', '[]');
      form.append('recipientIds', '[]');
      return apiRequest<SocialSnapshot>('/api/social/publish', { method: 'POST', body: form, timeoutMs: 120_000 });
    },
    onSuccess: (snapshot) => {
      haptic.success();
      void storeSocialSnapshot(queryClient, snapshot);
      router.back();
    },
  });

  return <>
    <Stack.Screen options={{ title: t('Đăng ảnh') }}/>
    <KeyboardScrollView
      contentInsetAdjustmentBehavior="automatic"
      keyboardShouldPersistTaps="handled"
      style={{ backgroundColor: colors.background }}
      contentContainerStyle={{ padding: spacing.md, gap: spacing.md, paddingBottom: spacing.xxl }}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={t('Chọn 1–3 ảnh outfit')}
        onPress={() => void pick()}
        style={{ minHeight: 180, padding: spacing.sm, borderRadius: radius.xl, borderWidth: 2, borderStyle: 'dashed', borderColor: colors.separator, backgroundColor: colors.surface, alignItems: 'center', justifyContent: 'center' }}>
        {assets.length
          ? <View style={{ flexDirection: 'row', gap: spacing.xs, width: '100%' }}>
              {assets.map((asset) => <Image key={asset.uri} source={{ uri: asset.uri }} style={{ flex: 1, aspectRatio: 3 / 4, borderRadius: radius.md }} contentFit="cover"/>)}
            </View>
          : <View style={{ alignItems: 'center', gap: spacing.xs }}>
              <AppIcon name="gallery" size={28} color={brand.primary}/>
              <AppText variant="headline">{t('Chọn 1–3 ảnh outfit')}</AppText>
            </View>}
      </Pressable>
      {pickError ? <Notice tone="error" text={pickError}/> : null}
      <TextInput
        accessibilityLabel={t('Nội dung')}
        value={caption}
        onChangeText={setCaption}
        maxLength={500}
        multiline
        placeholder={t('Viết vài dòng về outfit…')}
        placeholderTextColor={colors.secondaryLabel}
        style={{ minHeight: 88, padding: spacing.md, borderRadius: radius.lg, borderWidth: 1, borderColor: colors.separator, backgroundColor: colors.surface, color: colors.label, fontSize: 16, textAlignVertical: 'top' }}/>
      <View style={{ gap: spacing.xs }}>
        <AppText variant="subhead">{t('Quyền riêng tư')}</AppText>
        <SegmentedControl options={VISIBILITY_OPTIONS} value={visibility} onChange={setVisibility} stretch/>
      </View>
      {publish.error && <Notice tone="error" text={publish.error instanceof Error ? publish.error.message : t('Không thể đăng outfit.')}/>}
      <AppButton title={t('Đăng outfit')} loading={publish.isPending} loadingTitle={t('Đang tải…')} disabled={!assets.length} onPress={() => publish.mutate()}/>
    </KeyboardScrollView>
  </>;
}
