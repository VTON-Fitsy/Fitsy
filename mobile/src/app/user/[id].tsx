import { useQuery } from '@tanstack/react-query';
import { Stack, router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { ActivityIndicator, Alert, RefreshControl, ScrollView, View } from 'react-native';

import { AppText } from '@/components/app-text';
import { Notice } from '@/components/notice';
import { GridEmpty, ImageGrid, PersonName, PillButton, ProfileAvatar, ProfileStat, UnderlineTabs } from '@/components/profile-ui';
import { ScreenError } from '@/components/screen-state';
import { useFollowAction } from '@/hooks/use-follow-action';
import { apiRequest } from '@/services/api-client';
import { colors, spacing, useBrandColors } from '@/theme';
import type { SocialProfileView, SocialSnapshot } from '@/types/api';

type Tab = 'posts' | 'outfits';
const tabs = [
  { value: 'posts', label: 'Bài đăng' },
  { value: 'outfits', label: 'Outfits' },
] as const satisfies readonly { value: Tab; label: string }[];

/** Hồ sơ người khác: bạn bè, hoặc KOL/KOC (công khai) — mở từ danh sách theo dõi. */
export default function UserProfileRoute() {
  const brand = useBrandColors();
  const { id: rawId } = useLocalSearchParams<{ id: string }>();
  const id = typeof rawId === 'string' ? rawId : '';
  const [tab, setTab] = useState<Tab>('posts');
  const social = useQuery({ queryKey: ['social'], queryFn: () => apiRequest<SocialSnapshot>('/api/social') });
  const profile = useQuery({
    queryKey: ['social-profile', id],
    queryFn: () => apiRequest<SocialProfileView>('/api/social/profile/' + encodeURIComponent(id)),
    enabled: id.length > 0,
  });
  const follow = useFollowAction();

  if (profile.error) return <>
    <Stack.Screen options={{ title: 'Hồ sơ' }}/>
    <ScreenError message={profile.error instanceof Error ? profile.error.message : 'Không thể tải hồ sơ.'} onRetry={() => void profile.refetch()}/>
  </>;
  if (!profile.data) return <>
    <Stack.Screen options={{ title: 'Hồ sơ' }}/>
    <ActivityIndicator style={{ flex: 1, backgroundColor: colors.background }} color={brand.primary as string}/>
  </>;

  const view = profile.data;
  const person = view.person;
  const isMe = social.data?.me.id === person.id;
  // Ưu tiên trạng thái mới nhất từ snapshot (vừa bấm Theo dõi ở màn khác), rồi mới tới dữ liệu hồ sơ.
  const following = social.data?.followingIds ? social.data.followingIds.includes(person.id) : Boolean(view.following);
  const followerCount = Math.max(0, (view.followerCount ?? 0) + (following === Boolean(view.following) ? 0 : following ? 1 : -1));
  const posts = (view.posts ?? []).filter((post) => post.imageUrls.length > 0);

  const onFollowPress = () => {
    if (following) {
      Alert.alert(`Bỏ theo dõi @${person.username}?`, undefined, [
        { text: 'Huỷ', style: 'cancel' },
        { text: 'Bỏ theo dõi', style: 'destructive', onPress: () => follow.mutate({ action: 'unfollow', targetId: person.id }) },
      ]);
    } else {
      follow.mutate({ action: 'follow', targetId: person.id });
    }
  };

  return <>
    <Stack.Screen options={{ title: person.name }}/>
    <ScrollView
      contentInsetAdjustmentBehavior="automatic"
      style={{ backgroundColor: colors.background }}
      contentContainerStyle={{ paddingBottom: spacing.xxl }}
      refreshControl={<RefreshControl refreshing={profile.isRefetching} onRefresh={() => void profile.refetch()}/>}>
      <View style={{ paddingHorizontal: spacing.md, paddingTop: spacing.sm, gap: spacing.md }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.lg }}>
          <ProfileAvatar path={person.avatar} size={86}/>
          <View style={{ flex: 1, flexDirection: 'row', justifyContent: 'space-around' }}>
            <ProfileStat value={posts.length} label="Bài đăng"/>
            {person.creator && <ProfileStat value={followerCount} label="Followers"/>}
            <ProfileStat value={view.followingCount ?? 0} label="Following"/>
          </View>
        </View>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.md }}>
          <View style={{ flex: 1, gap: 2 }}>
            <PersonName person={person}/>
            <AppText variant="subhead" numberOfLines={1}>@{person.username}</AppText>
          </View>
          {isMe
            ? <PillButton title="Hồ sơ của bạn" variant="outline" onPress={() => router.push('/profile')}/>
            : person.creator
              ? <PillButton title={following ? 'Đang theo dõi' : 'Theo dõi'} variant={following ? 'outline' : 'solid'} loading={follow.isPending} onPress={onFollowPress}/>
              : view.friend && <PillButton title="Bạn bè" variant="outline" disabled/>}
        </View>
        {follow.error && <Notice tone="error" text={follow.error instanceof Error ? follow.error.message : 'Thao tác thất bại.'}/>}
      </View>

      <View style={{ marginTop: spacing.md, marginBottom: spacing.sm }}>
        <UnderlineTabs options={tabs} value={tab} onChange={setTab}/>
      </View>
      {tab === 'posts'
        ? posts.length
          ? <ImageGrid fit="cover" aspectRatio={3 / 4} items={posts.map((post) => ({ key: post.id, path: post.imageUrls[0]!, title: post.caption || 'Bài đăng' }))}/>
          : <GridEmpty title="Chưa có bài đăng" text={person.creator && !following && !isMe ? 'Theo dõi để không bỏ lỡ outfit mới.' : undefined}/>
        : view.outfits.length
          ? <ImageGrid fit="cover" aspectRatio={3 / 4} items={view.outfits.map((outfit) => ({ key: outfit.id, path: outfit.frontImageUrl, title: 'Outfit' }))}/>
          : <GridEmpty icon="sparkles" title="Chưa có outfit được chia sẻ"/>}
    </ScrollView>
  </>;
}
