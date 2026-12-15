import { Switch, View } from 'react-native';

import { AppText } from '@/components/app-text';
import { radius, spacing, useColors } from '@/theme';
import { t } from '@/i18n';

const LABEL = t('Cho bạn mới xem bài dành cho bạn bè trong 15 ngày trước khi kết bạn');

/**
 * T12: lựa chọn `sharePast15d` gửi kèm khi gửi và khi chấp nhận lời mời kết bạn (giống web FriendsPanel.tsx).
 * Mặc định tắt: bạn mới chỉ thấy bài đăng sau khi kết bạn.
 */
export function FriendHistoryToggle({ value, onChange }: { value: boolean; onChange: (value: boolean) => void }) {
  const colors = useColors();
  return <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm, padding: spacing.md, borderRadius: radius.lg, backgroundColor: colors.surface }}>
    <AppText variant="subhead" style={{ flex: 1 }}>{LABEL}</AppText>
    <Switch value={value} onValueChange={onChange} accessibilityLabel={LABEL}/>
  </View>;
}
