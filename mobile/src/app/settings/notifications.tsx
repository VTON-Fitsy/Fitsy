import { View } from 'react-native';

import { AppText } from '@/components/app-text';
import { SettingsCard, SettingsScreen, SwitchRow } from '@/components/settings-ui';
import { NOTIFICATION_GROUPS, useNotificationPrefs } from '@/hooks/use-notification-prefs';
import { spacing } from '@/theme';
import { t } from '@/i18n';

export default function NotificationSettingsRoute() {
  const { prefs, setPref } = useNotificationPrefs();
  return <SettingsScreen>
    <SettingsCard title={t('Thông báo trong app')}>
      <AppText variant="subhead">{t('Chọn loại thông báo hiện ở chuông trên đầu trang. Loại đã tắt sẽ không hiện và không tính vào số chưa đọc.')}</AppText>
      <View style={{ gap: spacing.lg }}>
        {NOTIFICATION_GROUPS.map((group) => (
          <SwitchRow
            key={group.key}
            title={group.title}
            detail={group.detail}
            value={prefs[group.key]}
            onChange={(next) => setPref(group.key, next)}
          />
        ))}
      </View>
      <AppText variant="caption">{t('Lựa chọn được lưu trên máy này. Fitsy chưa gửi thông báo đẩy ra ngoài màn hình khoá.')}</AppText>
    </SettingsCard>
  </SettingsScreen>;
}
