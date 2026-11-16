import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import * as ImagePicker from 'expo-image-picker';
import { useRouter } from 'expo-router';
import { useMemo, useState } from 'react';
import { ActivityIndicator, Alert, type NativeScrollEvent, type NativeSyntheticEvent, Pressable, RefreshControl, ScrollView, View } from 'react-native';
import Animated, { FadeIn } from 'react-native-reanimated';

import { AppButton } from '@/components/app-button';
import { AppText } from '@/components/app-text';
import { AvatarViewer } from '@/components/avatar-viewer';
import { AppIcon } from '@/components/icon';
import { GridEmpty, ImageGrid, PersonName, PillButton, ProfileAvatar, ProfileStat, UnderlineTabs } from '@/components/profile-ui';
import { PressableScale } from '@/components/pressable-scale';
import { ScreenError, ScreenLoading } from '@/components/screen-state';
import { useAuth } from '@/providers/auth-provider';
import { apiRequest, protectedImageSource, webBaseUrl } from '@/services/api-client';
import { imageUploadFile } from '@/services/image-upload';
import { colors, radius, shadows, spacing, useBrandColors } from '@/theme';
import type { Garment, PageResponse, PlanSnapshot, SavedOutfit, SocialSnapshot } from '@/types/api';

const AVATAR_SIZE = 86;
const PAGE_SIZE = 60;

type AvatarSource = 'library' | 'camera';
type ProfileTab = 'posts' | 'outfits';

const creatorTabs = [
  { value: 'posts', label: 'Bài đăng' },
  { value: 'outfits', label: 'Outfits' },
] as const satisfies readonly { value: ProfileTab; label: string }[];

/**
 * Trang cá nhân là nơi trưng bày: lưới outfit (KOL/KOC có thêm tab Bài đăng).
 * Tủ đồ được quản lý ở Trang chủ, ở đây chỉ còn một dòng lối tắt.
 */
export function ProfileScreen() {
  const auth = useAuth();
  const brand = useBrandColors();
  const router = useRouter();
  const queryClient = useQueryClient();
  const [viewerOpen, setViewerOpen] = useState(false);
  const [tab, setTab] = useState<ProfileTab>('posts');
  const plans = useQuery({ queryKey: ['plans'], queryFn: () => apiRequest<PlanSnapshot>('/api/plans') });
  const social = useQuery({ queryKey: ['social'], queryFn: () => apiRequest<SocialSnapshot>('/api/social') });
  // Chỉ cần tổng số món cho dòng lối tắt "Tủ đồ".
  const garmentCount = useQuery({
    queryKey: ['garments', 'profile-count'],
    queryFn: () => apiRequest<PageResponse<Garment>>('/api/garments?limit=1&offset=0'),
    select: (page) => page.total,
  });
  const outfits = useInfiniteQuery({
    queryKey: ['saved-outfits', 'profile'],
    initialPageParam: 0,
    queryFn: ({ pageParam }) => apiRequest<PageResponse<SavedOutfit>>(`/api/generations/outfits?limit=${PAGE_SIZE}&offset=${pageParam}`),
    getNextPageParam: (page) => page.nextOffset,
  });
  const outfitItems = useMemo(() => outfits.data?.pages.flatMap((page) => page.items) ?? [], [outfits.data?.pages]);

  const uploadAvatar = useMutation({
    mutationFn: async (source: AvatarSource) => {
      const permission = source === 'camera'
        ? await ImagePicker.requestCameraPermissionsAsync()
        : await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (!permission.granted) {
        throw new Error(source === 'camera'
          ? 'Cần quyền dùng camera để chụp ảnh đại diện. Hãy bật trong Cài đặt của máy.'
          : 'Cần quyền truy cập thư viện ảnh để đổi ảnh đại diện.');
      }
      const options: ImagePicker.ImagePickerOptions = { mediaTypes: ['images'], allowsEditing: true, aspect: [1, 1], quality: 0.85 };
      const picked = source === 'camera'
        ? await ImagePicker.launchCameraAsync({ ...options, cameraType: ImagePicker.CameraType.front })
        : await ImagePicker.launchImageLibraryAsync(options);
      if (picked.canceled) return null;
      const form = new FormData();
      form.append('avatar', imageUploadFile(picked.assets[0], 'avatar.jpg'));
      return apiRequest<SocialSnapshot>('/api/social/avatar', { method: 'POST', body: form });
    },
    onSuccess: (snapshot) => {
      if (snapshot) queryClient.setQueryData(['social'], snapshot);
    },
  });
  const deleteAvatar = useMutation({
    mutationFn: () => apiRequest<SocialSnapshot>('/api/social/avatar', { method: 'DELETE' }),
    onSuccess: (snapshot) => queryClient.setQueryData(['social'], snapshot),
  });

  const loadError = plans.error ?? social.error;
  if (loadError) return <ScreenError message={loadError instanceof Error ? loadError.message : 'Không thể tải hồ sơ.'} onRetry={() => { void plans.refetch(); void social.refetch(); }}/>;
  if (plans.data === undefined || social.data === undefined) return <ScreenLoading variant="cards" label="Đang tải hồ sơ…"/>;

  const me = social.data.me;
  const isCreator = Boolean(me.creator);
  const emailName = auth.user?.email?.split('@')[0];
  const name = me.name || String(auth.user?.user_metadata.display_name ?? emailName ?? 'Người dùng');
  const avatarSource = me.avatar ? protectedImageSource(me.avatar, auth.session?.access_token) : undefined;
  const profileLink = me.inviteCode ? webBaseUrl + '/ban-be?invite=' + encodeURIComponent(me.inviteCode) : null;
  const busy = uploadAvatar.isPending || deleteAvatar.isPending;
  const avatarError = uploadAvatar.error ?? deleteAvatar.error;
  const followers = social.data.followers ?? [];
  const following = social.data.following ?? [];
  const outfitTotal = outfits.data?.pages[0]?.total ?? 0;
  const plan = plans.data.current;
  const myPosts = (social.data.creatorFeed ?? []).filter((post) => post.owner.id === me.id && post.imageUrls.length > 0);
  const showing: ProfileTab = isCreator ? tab : 'outfits';

  const refreshing = social.isRefetching || outfits.isRefetching || garmentCount.isRefetching;
  const refresh = () => { void social.refetch(); void outfits.refetch(); void garmentCount.refetch(); void plans.refetch(); };
  const loadMoreOnScroll = (event: NativeSyntheticEvent<NativeScrollEvent>) => {
    if (showing !== 'outfits') return;
    const { layoutMeasurement, contentOffset, contentSize } = event.nativeEvent;
    if (layoutMeasurement.height + contentOffset.y < contentSize.height - 600) return;
    if (outfits.hasNextPage && !outfits.isFetchingNextPage) void outfits.fetchNextPage();
  };
  const openHome = (segment: 'try-on' | 'wardrobe') => router.push({ pathname: '/home', params: { segment, t: String(Date.now()) } });

  return <ScrollView
    contentInsetAdjustmentBehavior="automatic"
    style={{ backgroundColor: colors.background }}
    contentContainerStyle={{ paddingBottom: spacing.xxl }}
    scrollEventThrottle={200}
    onScroll={loadMoreOnScroll}
    refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh}/>}>
    <Animated.View entering={FadeIn.duration(220)} style={{ paddingHorizontal: spacing.md, paddingTop: spacing.sm, gap: spacing.md }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.lg }}>
        <PressableScale
          accessibilityRole="imagebutton"
          accessibilityLabel="Ảnh đại diện"
          accessibilityHint="Mở để xem, đổi ảnh đại diện hoặc lấy mã QR"
          scaleTo={0.92}
          onPress={() => setViewerOpen(true)}>
          <ProfileAvatar path={me.avatar} size={AVATAR_SIZE}/>
          <View pointerEvents="none" style={{ position: 'absolute', right: -2, bottom: -2, width: 26, height: 26, borderRadius: 13, alignItems: 'center', justifyContent: 'center', backgroundColor: brand.primary, borderWidth: 2, borderColor: colors.background }}>
            <AppIcon name="edit" size={12} color={colors.onBrand}/>
          </View>
        </PressableScale>
        <View style={{ flex: 1, flexDirection: 'row', justifyContent: 'space-around' }}>
          <ProfileStat value={outfitTotal} label="Outfits" onPress={isCreator ? () => setTab('outfits') : undefined}/>
          {isCreator
            ? <ProfileStat value={followers.length} label="Followers" onPress={() => router.push({ pathname: '/follows', params: { tab: 'followers' } })}/>
            : <ProfileStat value={social.data.friends.length} label="Bạn bè" onPress={() => router.push('/friends')}/>}
          <ProfileStat value={following.length} label="Following" onPress={() => router.push({ pathname: '/follows', params: { tab: 'following' } })}/>
        </View>
      </View>

      <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.md }}>
        <View style={{ flex: 1, gap: 2 }}>
          <PersonName person={{ name, creator: isCreator }}/>
          <AppText variant="subhead" numberOfLines={1}>@{me.username}</AppText>
        </View>
        <PillButton title="Sửa hồ sơ" variant="outline" onPress={() => router.push('/settings')}/>
      </View>

      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm }}>
        {isCreator && <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: spacing.sm + 2, paddingVertical: 5, borderRadius: radius.full, backgroundColor: brand.secondary }}>
          <AppIcon name="verified" size={13} color={brand.accent}/>
          <AppText variant="caption" style={{ color: brand.accent, fontWeight: '700' }}>KOL/KOC</AppText>
        </View>}
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`Gói ${plan.planName}. Xem các gói đăng ký`}
          onPress={() => router.push('/plans')}
          style={{ flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: spacing.sm + 2, paddingVertical: 5, borderRadius: radius.full, backgroundColor: colors.groupedBackground }}>
          <AppIcon name="sparkles" size={12} color={colors.label}/>
          <AppText variant="caption" style={{ color: colors.label, fontWeight: '700' }}>Gói {plan.planName}</AppText>
          <AppIcon name="chevronRight" size={11} color={colors.secondaryLabel}/>
        </Pressable>
      </View>

      {/* Lối tắt sang Tủ đồ ở Trang chủ, thay cho tab Tủ đồ trùng lặp trước đây. */}
      <PressableScale
        accessibilityRole="button"
        accessibilityLabel={`Tủ đồ, ${garmentCount.data ?? 0} món. Mở tủ đồ`}
        onPress={() => openHome('wardrobe')}
        style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm + 4, padding: spacing.sm + 4, borderRadius: radius.lg, borderCurve: 'continuous', backgroundColor: colors.surface, boxShadow: shadows.card }}>
        <View style={{ width: 40, height: 40, borderRadius: radius.md, alignItems: 'center', justifyContent: 'center', backgroundColor: brand.secondary }}>
          <AppIcon name="wardrobe" size={20} color={brand.accent}/>
        </View>
        <View style={{ flex: 1, gap: 1 }}>
          <AppText variant="body" style={{ fontWeight: '700' }}>Tủ đồ</AppText>
          <AppText variant="subhead" style={{ fontSize: 13 }}>
            {garmentCount.data === undefined ? 'Quản lý quần áo của bạn' : garmentCount.data > 0 ? `${garmentCount.data.toLocaleString('vi-VN')} món` : 'Chưa có món nào · Thêm ngay'}
          </AppText>
        </View>
        <AppIcon name="chevronRight" size={16} color={colors.secondaryLabel}/>
      </PressableScale>
    </Animated.View>

    {isCreator
      ? <View style={{ marginTop: spacing.md, marginBottom: 2 }}>
          <UnderlineTabs options={creatorTabs} value={tab} onChange={setTab}/>
        </View>
      : <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: spacing.md, marginTop: spacing.lg, marginBottom: spacing.sm + 4 }}>
          <AppText variant="headline">Outfits</AppText>
          {outfitItems.length > 0 && <Pressable accessibilityRole="button" accessibilityLabel="Quản lý outfit" hitSlop={10} onPress={() => router.push('/favorites')}>
            <AppText variant="subhead" style={{ color: brand.accent, fontWeight: '700' }}>Quản lý</AppText>
          </Pressable>}
        </View>}

    {showing === 'posts'
      ? myPosts.length
        ? <ImageGrid fit="cover" aspectRatio={3 / 4} items={myPosts.map((post) => ({ key: post.id, path: post.imageUrls[0]!, title: post.caption || 'Bài đăng' }))}/>
        : <GridEmpty title="Chưa có bài đăng" text="Bài bạn đăng công khai cho người theo dõi sẽ hiện ở đây."/>
      : outfits.error
        ? <View style={{ padding: spacing.md, gap: spacing.sm }}>
            <AppText variant="subhead" style={{ textAlign: 'center' }}>{outfits.error instanceof Error ? outfits.error.message : 'Không thể tải outfit.'}</AppText>
            <AppButton title="Thử lại" variant="secondary" onPress={() => void outfits.refetch()}/>
          </View>
        : outfits.data === undefined
          ? <ActivityIndicator style={{ marginTop: spacing.xl }} color={brand.primary as string}/>
          : outfitItems.length
            ? <ImageGrid fit="cover" aspectRatio={3 / 4} items={outfitItems.map((item) => ({ key: item.id, path: item.frontImageUrl, title: 'Outfit' }))}/>
            : <View style={{ paddingHorizontal: spacing.md }}>
                <GridEmpty icon="sparkles" title="Chưa có outfit nào" text="Outfit bạn tạo bằng Thử đồ AI sẽ được trưng bày ở đây."/>
                <AppButton title="Tạo outfit đầu tiên" icon="sparkles" onPress={() => openHome('try-on')}/>
              </View>}
    {showing === 'outfits' && outfits.isFetchingNextPage && <ActivityIndicator style={{ marginVertical: spacing.md }} color={brand.primary as string}/>}

    <AvatarViewer
      visible={viewerOpen}
      avatar={avatarSource}
      name={name}
      username={me.username}
      profileLink={profileLink}
      busy={busy}
      error={avatarError ? (avatarError instanceof Error ? avatarError.message : 'Không thể cập nhật ảnh đại diện.') : null}
      onClose={() => { setViewerOpen(false); uploadAvatar.reset(); deleteAvatar.reset(); }}
      onPickLibrary={() => { deleteAvatar.reset(); uploadAvatar.mutate('library'); }}
      onTakePhoto={() => { deleteAvatar.reset(); uploadAvatar.mutate('camera'); }}
      onDelete={() => Alert.alert('Xóa ảnh đại diện?', 'Trang cá nhân sẽ dùng ảnh mặc định của Fitsy.', [
        { text: 'Huỷ', style: 'cancel' },
        { text: 'Xóa', style: 'destructive', onPress: () => { uploadAvatar.reset(); deleteAvatar.mutate(); } },
      ])}
    />
  </ScrollView>;
}
