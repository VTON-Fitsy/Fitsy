import { View } from 'react-native';

import { SettingsCard, SettingsScreen, SwitchRow } from '@/components/settings-ui';
import { NOTIFICATION_GROUPS, useNotificationPrefs } from '@/hooks/use-notification-prefs';
import { useAuth } from '@/providers/auth-provider';
import { spacing } from '@/theme';
import { t } from '@/i18n';

export default function NotificationSettingsRoute() {
  const { prefs, setPref } = useNotificationPrefs();
  const role = useAuth().user?.role;
  // Nhóm "Duyệt bài và sản phẩm" chỉ có với KOC/quản trị viên.
  const groups = NOTIFICATION_GROUPS.filter((group) => group.key !== 'reviews' || (role !== undefined && role !== 'user'));
  return <SettingsScreen>
    <SettingsCard title={t('Thông báo trong app')}>
      <View style={{ gap: spacing.lg }}>
        {groups.map((group) => (
          <SwitchRow
            key={group.key}
            title={t(group.title)}
            value={prefs[group.key]}
            onChange={(next) => setPref(group.key, next)}
          />
        ))}
      </View>
    </SettingsCard>
  </SettingsScreen>;
}
