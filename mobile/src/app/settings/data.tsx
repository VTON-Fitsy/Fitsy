import { useMutation } from '@tanstack/react-query';
import { File, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';
import { useState } from 'react';
import { Alert, Platform } from 'react-native';

import { AppButton } from '@/components/app-button';
import { AppText } from '@/components/app-text';
import { DestructionCountdownBar } from '@/components/destruction-countdown-bar';
import { TextField } from '@/components/text-field';
import { useHasPassword } from '@/hooks/use-has-password';
import { errorMessage, type Feedback, FeedbackMessage, SettingsCard, SettingsScreen } from '@/components/settings-ui';
import { useAuth } from '@/providers/auth-provider';
import { apiRequest } from '@/services/api-client';
import { supabase } from '@/services/supabase';
import type { Garment, PageResponse, PlanSnapshot, SavedOutfit, SocialSnapshot } from '@/types/api';
import { t } from '@/i18n';
import { clearDeviceDataOnSignOut } from '@/services/sign-out-cleanup';

const PAGE = 100;
const MAX_PAGES = 50;

async function fetchAll<T>(path: string): Promise<T[]> {
  const items: T[] = [];
  let offset: number | null = 0;
  for (let page = 0; offset !== null && page < MAX_PAGES; page += 1) {
    const response: PageResponse<T> = await apiRequest<PageResponse<T>>(`${path}?limit=${PAGE}&offset=${offset}`);
    items.push(...response.items);
    offset = response.nextOffset;
  }
  return items;
}

/** Gom dữ liệu của chính người dùng từ các API sẵn có thành một tệp JSON (không gồm dữ liệu riêng của người khác). */
async function buildExport(email: string | undefined) {
  const [social, garments, outfits, plans] = await Promise.all([
    apiRequest<SocialSnapshot>('/api/social'),
    fetchAll<Garment>('/api/garments'),
    fetchAll<SavedOutfit>('/api/generations/outfits'),
    apiRequest<PlanSnapshot>('/api/plans'),
  ]);
  const me = social.me;
  const person = (p: { id: string; name: string; username?: string }) => ({ id: p.id, name: p.name, username: p.username });
  return {
    exportedAt: new Date().toISOString(),
    app: 'Fitsy',
    account: { email, plan: plans.current.planName },
    profile: {
      id: me.id,
      name: me.name,
      username: me.username,
      birthDate: me.birthDate,
      invitePolicy: me.invitePolicy,
      defaultVisibility: me.defaultVisibility,
      profileVisibility: me.profileVisibility,
    },
    friends: social.friends.map(person),
    blocked: social.blocked.map(person),
    groups: social.groups ?? [],
    outfitSharing: social.policies ?? [],
    myPolls: social.polls.filter((poll) => poll.owner.id === me.id),
    myPosts: (social.posts ?? []).filter((post) => post.owner.id === me.id),
    garments,
    outfits,
  };
}

export default function DataSettingsRoute() {
  const auth = useAuth();
  const [feedback, setFeedback] = useState<Feedback>(null);
  const [destructionActive, setDestructionActive] = useState(false);

  const exportData = useMutation({
    mutationFn: async () => {
      const data = await buildExport(auth.user?.email);
      const file = new File(Paths.cache, `fitsy-du-lieu-${new Date().toISOString().slice(0, 10)}.json`);
      if (file.exists) file.delete();
      file.create();
      await file.write(JSON.stringify(data, null, 2));
      if (!(await Sharing.isAvailableAsync())) throw new Error(t('Máy này không hỗ trợ chia sẻ tệp.'));
      await Sharing.shareAsync(file.uri, { mimeType: 'application/json', dialogTitle: t('Dữ liệu Fitsy của bạn'), UTI: 'public.json' });
      return { garments: data.garments.length, outfits: data.outfits.length };
    },
    onSuccess: ({ garments, outfits }) => setFeedback({ tone: 'success', text: t('Đã tạo tệp gồm {0} món đồ và {1} outfit.', garments, outfits) }),
    onError: (error) => setFeedback({ tone: 'error', text: errorMessage(error, t('Không thể xuất dữ liệu.')) }),
  });

  // Tài khoản có mật khẩu phải nhập lại mật khẩu; tài khoản Google phải vừa đăng nhập lại (máy chủ kiểm tra).
  const hasPassword = useHasPassword();
  const [deletePassword, setDeletePassword] = useState('');
  const deleteAccount = useMutation({
    mutationFn: () => apiRequest('/api/auth/account', {
      method: 'DELETE',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ confirmation: 'DELETE', password: deletePassword }),
    }),
    onSuccess: async () => {
      const userId = auth.session?.user.id;
      await supabase.auth.signOut({ scope: 'local' });
      await clearDeviceDataOnSignOut(userId);
    },
    onError: (error) => setFeedback({ tone: 'error', text: errorMessage(error, t('Không thể xóa tài khoản.')) }),
  });

  return <SettingsScreen>
    <SettingsCard title={t('Tải dữ liệu của bạn')}>
      <AppText variant="subhead">{t('Tạo một tệp JSON gồm hồ sơ, tủ đồ, outfit đã lưu, bạn bè, nhóm, bình chọn và bài đăng của bạn. Ảnh được ghi dưới dạng đường dẫn, không đính kèm trong tệp.')}</AppText>
      {Platform.OS === 'web'
        ? <AppText variant="caption">{t('Tính năng này dùng trên app điện thoại.')}</AppText>
        : <AppButton title={t('Tạo tệp dữ liệu')} variant="secondary" loading={exportData.isPending} onPress={() => {
          setFeedback(null);
          exportData.mutate();
        }}/>}
    </SettingsCard>

    <SettingsCard title={t('Xóa tài khoản')}>
      <AppText variant="subhead">{t('Xóa hồ sơ, ảnh, tủ đồ, outfit và nội dung đã đăng. Hành động này không thể hoàn tác. Bạn nên tải dữ liệu về trước.')}</AppText>
      {hasPassword !== false
        ? <TextField label={t('Mật khẩu để xoá tài khoản')} value={deletePassword} onChangeText={setDeletePassword} maxLength={128} secureTextEntry autoCapitalize="none" autoComplete="current-password"/>
        : <AppText variant="caption">{t('Để xoá tài khoản, hãy đăng nhập lại bằng Google rồi xoá trong vòng 10 phút.')}</AppText>}
      <AppButton
        title={t('Xóa vĩnh viễn tài khoản')}
        variant="destructive"
        loading={deleteAccount.isPending}
        disabled={destructionActive || (hasPassword !== false && !deletePassword)}
        onPress={() => Alert.alert(
          t('Xóa vĩnh viễn tài khoản?'),
          t('Dữ liệu cá nhân và nội dung đã đăng sẽ bị xóa. Giao dịch bắt buộc lưu sẽ được ẩn danh.'),
          [
            { text: t('Hủy'), style: 'cancel' },
            { text: t('Xóa tài khoản'), style: 'destructive', onPress: () => { setFeedback(null); setDestructionActive(true); } },
          ],
        )}
      />
    </SettingsCard>

    <FeedbackMessage feedback={feedback} onDismiss={() => setFeedback(null)}/>

    <DestructionCountdownBar
      open={destructionActive}
      onCancel={() => {
        setDestructionActive(false);
        setFeedback({ tone: 'success', text: t('Đã hủy yêu cầu xóa tài khoản.') });
      }}
      onComplete={() => {
        setDestructionActive(false);
        deleteAccount.mutate();
      }}
    />
  </SettingsScreen>;
}
