import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { ActivityIndicator, View } from 'react-native';

import { AppButton } from '@/components/app-button';
import { AppText } from '@/components/app-text';
import { PressableScale } from '@/components/pressable-scale';
import { ScreenError, ScreenLoading } from '@/components/screen-state';
import { ChoiceRow, errorMessage, type Feedback, FeedbackMessage, SettingsCard, SettingsScreen } from '@/components/settings-ui';
import { apiRequest } from '@/services/api-client';
import { radius, spacing, useBrandColors, useColors } from '@/theme';
import type { SocialSnapshot } from '@/types/api';
import { usernameHandle } from '../../../../src/shared/social/username';
import { t } from '@/i18n';

type InvitePolicy = SocialSnapshot['me']['invitePolicy'];
type Visibility = SocialSnapshot['me']['defaultVisibility'];
type ProfileVisibility = NonNullable<SocialSnapshot['me']['profileVisibility']>;

export default function PrivacySettingsRoute() {
  const social = useQuery({ queryKey: ['social'], queryFn: () => apiRequest<SocialSnapshot>('/api/social') });
  if (social.error) return <ScreenError message={errorMessage(social.error, t('Không thể tải quyền riêng tư.'))} onRetry={() => void social.refetch()}/>;
  if (social.data === undefined) return <ScreenLoading variant="cards" label={t('Đang tải quyền riêng tư…')}/>;
  return <SettingsScreen>
    <PrivacyCard snapshot={social.data}/>
    <BlockedCard snapshot={social.data}/>
  </SettingsScreen>;
}

function PrivacyCard({ snapshot }: { snapshot: SocialSnapshot }) {
  const colors = useColors();
  const queryClient = useQueryClient();
  const [invitePolicy, setInvitePolicy] = useState<InvitePolicy>(snapshot.me.invitePolicy);
  const [defaultVisibility, setDefaultVisibility] = useState<Visibility>(snapshot.me.defaultVisibility);
  const [profileVisibility, setProfileVisibility] = useState<ProfileVisibility>(snapshot.me.profileVisibility ?? 'friends');
  const [feedback, setFeedback] = useState<Feedback>(null);

  const save = useMutation({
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
      queryClient.setQueryData(['social'], next);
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
    {snapshot.me.creator && <AppText variant="caption">{t('Trang của tài khoản KOL/KOC luôn công khai.')}</AppText>}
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
    mutationFn: (targetId: string) => apiRequest<SocialSnapshot>('/api/social/unblock', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ targetId }),
    }),
    onSuccess: (next) => queryClient.setQueryData(['social'], next),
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
