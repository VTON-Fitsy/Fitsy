import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Stack, router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { ActivityIndicator, Alert, Pressable, RefreshControl, ScrollView, View } from 'react-native';

import { AppText } from '@/components/app-text';
import { AppIcon } from '@/components/icon';
import { ProfileFeed } from '@/components/profile-feed';
import { Notice } from '@/components/notice';
import { GridEmpty, ImageGrid, PersonName, PillButton, ProfileAvatar, ProfileStat, UnderlineTabs } from '@/components/profile-ui';
import { ScreenError } from '@/components/screen-state';
import { useIsKoc } from '@/hooks/use-account-role';
import { useFollowAction } from '@/hooks/use-follow-action';
import { FOLLOW_ENABLED } from '@/hooks/use-feature-flags';
import { useModeration } from '@/hooks/use-moderation';
import { apiRequest } from '@/services/api-client';
import { radius, spacing, useBrandColors, useColors } from '@/theme';
import type { SocialProfileView, SocialSnapshot } from '@/types/api';
import { personMention, usernameHandle } from '../../../../src/shared/social/username';
import { t } from '@/i18n';
import { storeSocialSnapshot } from '@/services/social-cache';

type Tab = 'posts' | 'outfits';
const tabs = [
  { value: 'posts', label: t('Bài đăng') },
  { value: 'outfits', label: 'Outfits' },
] as const satisfies readonly { value: Tab; label: string }[];

/**
 * Hồ sơ người khác. KOL/KOC luôn công khai; người dùng thường theo cài đặt "Ai được xem trang cá nhân".
 * Khi bị giới hạn, máy chủ chỉ trả tên và ảnh đại diện (`locked`), màn hiện thông báo và nút kết bạn.
 * `invite` (từ mã QR) được gửi kèm lời mời kết bạn để vượt qua giới hạn "chỉ nhận lời mời có mã".
 */
export default function UserProfileRoute() {
  const colors = useColors();
  const brand = useBrandColors();
  const queryClient = useQueryClient();
  const { id: rawId, invite } = useLocalSearchParams<{ id: string; invite?: string }>();
  const id = typeof rawId === 'string' ? rawId : '';
  const inviteCode = typeof invite === 'string' && invite ? invite : undefined;
  const [tab, setTab] = useState<Tab>('posts');
  const social = useQuery({ queryKey: ['social'], queryFn: () => apiRequest<SocialSnapshot>('/api/social') });
  const profile = useQuery({
    queryKey: ['social-profile', id],
    queryFn: () => apiRequest<SocialProfileView>('/api/social/profile/' + encodeURIComponent(id)),
    enabled: id.length > 0,
  });
  const follow = useFollowAction();
  const moderation = useModeration();
  // KOL/KOC không theo dõi, không kết bạn (vẫn bỏ theo dõi, từ chối, huỷ lời mời cũ được).
  const isKoc = useIsKoc();
  const friendAction = useMutation({
    mutationFn: ({ action, body }: { action: 'request' | 'request-response'; body: Record<string, unknown> }) => apiRequest<SocialSnapshot>('/api/social/' + action, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    }),
    onSuccess: (snapshot) => {
      void storeSocialSnapshot(queryClient, snapshot);
      void queryClient.invalidateQueries({ queryKey: ['social-profile', id] });
    },
  });

  if (profile.error) return <>
    <Stack.Screen options={{ title: t('Hồ sơ') }}/>
    <ScreenError message={profile.error instanceof Error ? profile.error.message : t('Không thể tải hồ sơ.')} onRetry={() => void profile.refetch()}/>
  </>;
  if (!profile.data) return <>
    <Stack.Screen options={{ title: t('Hồ sơ') }}/>
    <ActivityIndicator style={{ flex: 1, backgroundColor: colors.background }} color={brand.primary as string}/>
  </>;

  const view = profile.data;
  const person = view.person;
  const isMe = social.data?.me.id === person.id;
  // Ưu tiên trạng thái mới nhất từ snapshot (vừa bấm Theo dõi ở màn khác), rồi mới tới dữ liệu hồ sơ.
  const following = social.data?.followingIds ? social.data.followingIds.includes(person.id) : Boolean(view.following);
  const posts = view.posts ?? [];
  const polls = view.polls ?? [];
  const postCount = polls.length + posts.filter((post) => post.imageUrls.length > 0).length;
  const friend = Boolean(view.friend) || Boolean(social.data?.friends.some((item) => item.id === person.id));
  const incoming = social.data?.incoming.find((request) => request.from.id === person.id);
  const outgoing = social.data?.outgoing.find((request) => request.to.id === person.id);
  const friendError = friendAction.error ?? follow.error;

  const onFollowPress = () => {
    if (following) {
      Alert.alert(t('Bỏ theo dõi {0}?', personMention(person)), undefined, [
        { text: t('Huỷ'), style: 'cancel' },
        { text: t('Bỏ theo dõi'), style: 'destructive', onPress: () => follow.mutate({ action: 'unfollow', targetId: person.id }) },
      ]);
    } else {
      follow.mutate({ action: 'follow', targetId: person.id });
    }
  };

  return <>
    <Stack.Screen options={{
      title: person.name,
      // Báo cáo / chặn người này. Chặn xong không còn xem được hồ sơ nên quay lại.
      headerRight: isMe ? undefined : () => <Pressable
        accessibilityRole="button"
        accessibilityLabel={t('Tuỳ chọn khác')}
        hitSlop={12}
        onPress={() => moderation.openMenu({ ownerId: person.id, ownerName: person.name, kind: 'profile' }, () => router.back())}>
        <AppText style={{ fontSize: 22, fontWeight: '700', color: colors.label }}>…</AppText>
      </Pressable>,
    }}/>
    <ScrollView
      contentInsetAdjustmentBehavior="automatic"
      style={{ backgroundColor: colors.background }}
      contentContainerStyle={{ paddingBottom: spacing.xxl }}
      refreshControl={<RefreshControl refreshing={profile.isRefetching} onRefresh={() => void profile.refetch()}/>}>
      <View style={{ paddingHorizontal: spacing.md, paddingTop: spacing.sm, gap: spacing.md }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.lg }}>
          <ProfileAvatar path={person.avatar} size={86}/>
          <View style={{ flex: 1, flexDirection: 'row', justifyContent: 'space-around' }}>
            <ProfileStat value={postCount} label={t('Bài đăng')}/>
            {/* Số người theo dõi chỉ chủ tài khoản KOL/KOC thấy; máy chủ không gửi cho người khác. */}
            {FOLLOW_ENABLED && isMe && person.creator && view.followerCount !== undefined && <ProfileStat value={view.followerCount} label="Followers"/>}
            {FOLLOW_ENABLED && isMe && view.followingCount !== undefined && <ProfileStat value={view.followingCount} label="Following"/>}
          </View>
        </View>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.md }}>
          <View style={{ flex: 1, gap: 2 }}>
            <PersonName person={person}/>
            {usernameHandle(person.username) && <AppText variant="subhead" numberOfLines={1}>{usernameHandle(person.username)}</AppText>}
          </View>
          {isMe
            ? <PillButton title={t('Hồ sơ của bạn')} variant="outline" onPress={() => router.push('/profile')}/>
            : FOLLOW_ENABLED && person.creator && (!isKoc || following)
              ? <PillButton title={following ? t('Đang theo dõi') : t('Theo dõi')} variant={following ? 'outline' : 'solid'} loading={follow.isPending} onPress={onFollowPress}/>
              : null}
        </View>
        {!isMe && ((!isKoc && !person.koc) || friend || incoming || outgoing) && <View style={{ flexDirection: 'row', gap: spacing.sm }}>
          {friend
            ? <PillButton title={t('Bạn bè')} variant="outline" disabled/>
            : incoming
              ? (isKoc || person.koc)
                ? <PillButton title={t('Từ chối lời mời')} variant="outline" loading={friendAction.isPending} onPress={() => friendAction.mutate({ action: 'request-response', body: { id: incoming.id, decision: 'decline' } })}/>
                : <PillButton title={t('Chấp nhận lời mời')} loading={friendAction.isPending} onPress={() => friendAction.mutate({ action: 'request-response', body: { id: incoming.id, decision: 'accept' } })}/>
              : outgoing
                ? <PillButton title={t('Huỷ lời mời')} variant="outline" loading={friendAction.isPending} onPress={() => friendAction.mutate({ action: 'request-response', body: { id: outgoing.id, decision: 'cancel' } })}/>
                : <PillButton title={t('Kết bạn')} variant={person.creator ? 'outline' : 'solid'} loading={friendAction.isPending} onPress={() => friendAction.mutate({ action: 'request', body: { targetId: person.id, ...(inviteCode ? { inviteCode } : {}) } })}/>}
        </View>}
        {friendError && <Notice tone="error" text={friendError instanceof Error ? friendError.message : t('Thao tác thất bại.')}/>}
      </View>

      {view.locked
        ? <View style={{ alignItems: 'center', gap: spacing.sm, margin: spacing.md, padding: spacing.xl, borderRadius: radius.xl, borderWidth: 1, borderColor: colors.separator, backgroundColor: colors.surface }}>
            <AppIcon name="lock" size={28} color={colors.secondaryLabel}/>
            <AppText variant="headline" style={{ textAlign: 'center' }}>{t('Trang cá nhân được giới hạn')}</AppText>
            <AppText variant="subhead" style={{ textAlign: 'center' }}>{friend ? t('Người này chỉ cho chính họ xem trang cá nhân.') : isKoc ? t('Người này giới hạn ai được xem trang cá nhân.') : t('Kết bạn với ') + personMention(person) + t(' để xem bài đăng và outfit.')}</AppText>
          </View>
        : <>
            <View style={{ marginTop: spacing.md, marginBottom: spacing.sm }}>
              <UnderlineTabs options={tabs} value={tab} onChange={setTab}/>
            </View>
            {tab === 'posts'
              ? <ProfileFeed polls={polls} posts={posts} viewerId={social.data?.me.id} emptyText={FOLLOW_ENABLED && person.creator && !following && !isMe && !isKoc ? t('Theo dõi để không bỏ lỡ outfit mới.') : undefined}/>
              : view.outfits.length
                ? <ImageGrid fit="cover" aspectRatio={3 / 4} items={view.outfits.map((outfit) => ({ key: outfit.id, path: outfit.frontImageUrl, title: 'Outfit' }))}/>
                : <GridEmpty icon="hanger" title={t('Chưa có outfit được chia sẻ')}/>}
          </>}
    </ScrollView>
  </>;
}
