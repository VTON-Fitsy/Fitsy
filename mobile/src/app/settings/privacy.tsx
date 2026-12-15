import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { ActivityIndicator, View } from 'react-native';

import { AppButton } from '@/components/app-button';
import { AppText } from '@/components/app-text';
import { PressableScale } from '@/components/pressable-scale';
import { OfflineNotice } from '@/components/offline-notice';
import { ScreenError, ScreenLoading, ScreenOffline } from '@/components/screen-state';
import { ChoiceRow, errorMessage, type Feedback, FeedbackMessage, SettingsCard, SettingsScreen, SwitchRow } from '@/components/settings-ui';
import { apiRequest } from '@/services/api-client';
import { recommendationsQueryKey } from '@/services/recommendation';
import { fetchWardrobeConsent, saveWardrobeConsent, wardrobeConsentQueryKey } from '@/services/wardrobe-consent';
import { radius, spacing, useBrandColors, useColors } from '@/theme';
import type { SocialSnapshot } from '@/types/api';
import { usernameHandle } from '../../../../src/shared/social/username';
import { t } from '@/i18n';
import { storeSocialSnapshot } from '@/services/social-cache';

type InvitePolicy = SocialSnapshot['me']['invitePolicy'];
type Visibility = SocialSnapshot['me']['defaultVisibility'];
type ProfileVisibility = NonNullable<SocialSnapshot['me']['profileVisibility']>;

export default function PrivacySettingsRoute() {
  const social = useQuery({ queryKey: ['social'], queryFn: () => apiRequest<SocialSnapshot>('/api/social') });
  if (social.error && social.data === undefined) return <ScreenError message={errorMessage(social.error, t('Không thể tải quyền riêng tư.'))} onRetry={() => void social.refetch()}/>;
  // Mất mạng thì React Query tạm dừng lượt tải: báo ngoại tuyến thay vì khung tải quay mãi.
  if (social.data === undefined && social.fetchStatus === 'paused') return <ScreenOffline onRetry={() => void social.refetch()}/>;
  if (social.data === undefined) return <ScreenLoading variant="cards" label={t('Đang tải quyền riêng tư…')}/>;
  return <SettingsScreen>
    <OfflineNotice/>
    <PrivacyCard snapshot={social.data}/>
    <WardrobeConsentCard/>
    <BlockedCard snapshot={social.data}/>
  </SettingsScreen>;
}

/** Công tắc cho phép phân tích tủ đồ bằng AI: cập nhật lạc quan, lỗi thì trả lại; tắt khi đang tải/lưu hoặc tải lỗi. */
function WardrobeConsentCard() {
  const queryClient = useQueryClient();
  const [feedback, setFeedback] = useState<Feedback>(null);
  const consent = useQuery({ queryKey: wardrobeConsentQueryKey, queryFn: ({ signal }) => fetchWardrobeConsent(signal) });
  const save = useMutation({
    // Mất mạng thì báo lỗi ngay, không tạm dừng rồi tự gửi lại khi có mạng.
    networkMode: 'always',
    mutationFn: (next: boolean) => saveWardrobeConsent(next),
    onMutate: async (next) => {
      setFeedback(null);
      await queryClient.cancelQueries({ queryKey: wardrobeConsentQueryKey });
      const previous = queryClient.getQueryData<boolean | null>(wardrobeConsentQueryKey);
      queryClient.setQueryData(wardrobeConsentQueryKey, next);
      return { previous };
    },
    onSuccess: (saved) => {
      queryClient.setQueryData(wardrobeConsentQueryKey, saved);
      void queryClient.invalidateQueries({ queryKey: recommendationsQueryKey });
    },
    onError: (error, _next, context) => {
      queryClient.setQueryData(wardrobeConsentQueryKey, context?.previous ?? null);
      setFeedback({ tone: 'error', text: errorMessage(error, t('Không lưu được lựa chọn phân tích tủ đồ.')) });
    },
  });
  const loadFailed = consent.isError;
  return <SettingsCard>
    <SwitchRow
      title={t('Phân tích tủ đồ bằng AI')}
      detail={t('Gửi ảnh món đồ cho AI nhận diện và học gu từ các bộ bạn chọn.')}
      value={consent.data === true}
      disabled={consent.isPending || loadFailed || save.isPending}
      onChange={(next) => save.mutate(next)}/>
    {loadFailed && <FeedbackMessage feedback={{ tone: 'error', text: t('Không tải được lựa chọn phân tích tủ đồ.') }}/>}
    <FeedbackMessage feedback={feedback} onDismiss={() => setFeedback(null)}/>
  </SettingsCard>;
}

function PrivacyCard({ snapshot }: { snapshot: SocialSnapshot }) {
  const colors = useColors();
  const queryClient = useQueryClient();
  const [invitePolicy, setInvitePolicy] = useState<InvitePolicy>(snapshot.me.invitePolicy);
  const [defaultVisibility, setDefaultVisibility] = useState<Visibility>(snapshot.me.defaultVisibility);
  const [profileVisibility, setProfileVisibility] = useState<ProfileVisibility>(snapshot.me.profileVisibility ?? 'friends');
  const [feedback, setFeedback] = useState<Feedback>(null);

  const save = useMutation({
    // Mất mạng thì báo lỗi ngay, không tạm dừng rồi tự gửi lại khi có mạng.
    networkMode: 'always',
    mutationFn: () => apiRequest<SocialSnapshot>('/api/social/settings', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        username: snapshot.me.username,
        birthDate: snapshot.me.birthDate,
        invitePolicy,
        defaultVisibility,
        profileVisibility,
      }),
    }),
    onSuccess: (next) => {
      void storeSocialSnapshot(queryClient, next);
      setInvitePolicy(next.me.invitePolicy);
      setDefaultVisibility(next.me.defaultVisibility);
      setProfileVisibility(next.me.profileVisibility ?? 'friends');
      setFeedback({ tone: 'success', text: t('Đã lưu quyền riêng tư.') });
    },
    onError: (error) => setFeedback({ tone: 'error', text: errorMessage(error, t('Không thể lưu quyền riêng tư.')) }),
  });

  const changed = invitePolicy !== snapshot.me.invitePolicy
    || defaultVisibility !== snapshot.me.defaultVisibility
    || profileVisibility !== (snapshot.me.profileVisibility ?? 'friends');

  return <SettingsCard title={t('Quyền riêng tư')}>
    <AppText variant="caption" style={{ color: colors.label, fontWeight: '700' }}>{t('Ai được gửi lời mời?')}</AppText>
    <ChoiceRow value={invitePolicy} onChange={setInvitePolicy} choices={[
      ['known', t('Bạn chung / mã mời')],
      ['code', t('Chỉ mã mời')],
      ['everyone', t('Mọi người')],
    ]}/>
    <AppText variant="caption" style={{ color: colors.label, fontWeight: '700' }}>{t('Quyền xem outfit mặc định')}</AppText>
    <ChoiceRow value={defaultVisibility} onChange={setDefaultVisibility} choices={[
      ['private', t('Chỉ mình tôi')],
      ['friends', t('Bạn bè')],
    ]}/>
    <AppText variant="caption" style={{ color: colors.label, fontWeight: '700' }}>{t('Ai được xem trang cá nhân?')}</AppText>
    <ChoiceRow value={profileVisibility} onChange={setProfileVisibility} choices={[
      ['everyone', t('Mọi người')],
      ['friends', t('Bạn bè')],
      ['private', t('Chỉ mình tôi')],
    ]}/>
    <AppButton title={t('Lưu quyền riêng tư')} loading={save.isPending} disabled={!changed} onPress={() => {
      setFeedback(null);
      save.mutate();
    }}/>
    <FeedbackMessage feedback={feedback} onDismiss={() => setFeedback(null)}/>
  </SettingsCard>;
}

function BlockedCard({ snapshot }: { snapshot: SocialSnapshot }) {
  const colors = useColors();
  const brand = useBrandColors();
  const queryClient = useQueryClient();
  const [feedback, setFeedback] = useState<Feedback>(null);
  const unblock = useMutation({
    // Mất mạng thì báo lỗi ngay, không tạm dừng rồi tự gửi lại khi có mạng.
    networkMode: 'always',
    mutationFn: (targetId: string) => apiRequest<SocialSnapshot>('/api/social/unblock', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ targetId }),
    }),
    onSuccess: (next) => storeSocialSnapshot(queryClient, next),
    onError: (error) => setFeedback({ tone: 'error', text: errorMessage(error, t('Không thể bỏ chặn.')) }),
  });

  return <SettingsCard title={t('Danh sách đã chặn')}>
    {snapshot.blocked.length === 0
      ? <AppText variant="subhead">{t('Chưa chặn ai.')}</AppText>
      : snapshot.blocked.map((person) => (
        <View key={person.id} style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm }}>
          <View style={{ flex: 1 }}>
            <AppText variant="headline">{person.name}</AppText>
            {usernameHandle(person.username) && <AppText variant="caption">{usernameHandle(person.username)}</AppText>}
          </View>
          <PressableScale
            accessibilityRole="button"
            accessibilityLabel={t('Bỏ chặn ') + person.name}
            disabled={unblock.isPending}
            onPress={() => unblock.mutate(person.id)}
            scaleTo={0.94}
            style={{
              minWidth: 84,
              minHeight: 36,
              alignItems: 'center',
              justifyContent: 'center',
              paddingHorizontal: spacing.md,
              borderWidth: 1,
              borderColor: colors.separator,
              borderRadius: radius.full,
              backgroundColor: colors.surface,
              opacity: unblock.isPending && unblock.variables !== person.id ? 0.5 : 1,
            }}>
            {unblock.isPending && unblock.variables === person.id
              ? <ActivityIndicator size="small" color={brand.primary}/>
              : <AppText selectable={false} variant="caption" style={{ color: brand.primary, fontWeight: '800' }}>{t('Bỏ chặn')}</AppText>}
          </PressableScale>
        </View>
      ))}
    <FeedbackMessage feedback={feedback} onDismiss={() => setFeedback(null)}/>
  </SettingsCard>;
}
