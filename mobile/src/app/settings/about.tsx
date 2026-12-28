import { useMutation } from '@tanstack/react-query';
import Constants from 'expo-constants';
import * as Updates from 'expo-updates';
import * as WebBrowser from 'expo-web-browser';
import { useState } from 'react';
import { Linking, Pressable, View } from 'react-native';

import { AppButton } from '@/components/app-button';
import { AppText } from '@/components/app-text';
import { errorMessage, type Feedback, FeedbackMessage, SettingsCard, SettingsGroup, SettingsRow, SettingsScreen } from '@/components/settings-ui';
import { TextField } from '@/components/text-field';
import { apiRequest } from '@/services/api-client';
import { spacing, useBrandColors, useColors } from '@/theme';
import { appLanguage, appLocale, t } from '@/i18n';
import { policyCopy, policyTopics, type PolicyTopic } from '../../../../src/shared/account/policy-catalog';

const FEEDBACK_CATEGORIES = [
  { id: 'bug', label: () => t('Báo lỗi') },
  { id: 'idea', label: () => t('Góp ý') },
  { id: 'question', label: () => t('Câu hỏi') },
  { id: 'other', label: () => t('Khác') },
] as const;

const privacyUrl = process.env.EXPO_PUBLIC_PRIVACY_URL?.trim() || null;
const termsUrl = process.env.EXPO_PUBLIC_TERMS_URL?.trim() || null;
const supportEmail = process.env.EXPO_PUBLIC_SUPPORT_EMAIL?.trim() || null;

export default function AboutSettingsRoute() {
  const policies = policyCopy[appLanguage()];
  const [topic, setTopic] = useState<PolicyTopic | null>(null);
  const colors = useColors();
  const brand = useBrandColors();
  const [feedback, setFeedback] = useState<Feedback>(null);
  const version = Constants.expoConfig?.version ?? '—';
  const updateLabel = Updates.isEmbeddedLaunch || !Updates.updateId
    ? t('Bản cài đặt gốc')
    : `${Updates.updateId.slice(0, 8)}${Updates.createdAt ? ` · ${Updates.createdAt.toLocaleDateString(appLocale())}` : ''}`;

  const checkUpdate = useMutation({
    mutationFn: async () => {
      const result = await Updates.checkForUpdateAsync();
      if (!result.isAvailable) return false;
      await Updates.fetchUpdateAsync();
      return true;
    },
    onSuccess: (downloaded) => {
      if (downloaded) void Updates.reloadAsync();
      else setFeedback({ tone: 'success', text: t('Bạn đang dùng bản mới nhất.') });
    },
    onError: (error) => setFeedback({ tone: 'error', text: errorMessage(error, t('Không kiểm tra được bản cập nhật.')) }),
  });

  const links: { key: 'privacy' | 'terms' | 'support'; title: string; open: () => void }[] = [];
  if (privacyUrl) links.push({ key: 'privacy', title: t('Chính sách quyền riêng tư'), open: () => { void WebBrowser.openBrowserAsync(privacyUrl); } });
  if (termsUrl) links.push({ key: 'terms', title: t('Điều khoản sử dụng'), open: () => { void WebBrowser.openBrowserAsync(termsUrl); } });
  if (supportEmail) {
    links.push({
      key: 'support',
      title: t('Liên hệ hỗ trợ'),
      open: () => { void Linking.openURL(`mailto:${supportEmail}?subject=${encodeURIComponent(t('Hỗ trợ Fitsy (bản {0})', version))}`); },
    });
  }

  const [category, setCategory] = useState<(typeof FEEDBACK_CATEGORIES)[number]['id']>('bug');
  const [text, setText] = useState('');
  const [contact, setContact] = useState('');
  const [sent, setSent] = useState<Feedback>(null);
  const sendFeedback = useMutation({
    mutationFn: () => apiRequest('/api/feedback', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ category, message: text, contactEmail: contact.trim() || undefined, platform: 'mobile', appVersion: version, locale: appLocale() }),
    }),
    onSuccess: () => {
      setText('');
      setSent({ tone: 'success', text: t('Đã gửi! Đội hỗ trợ sẽ trả lời qua email của bạn.') });
    },
    onError: (error) => setSent({ tone: 'error', text: errorMessage(error, t('Chưa gửi được phản hồi. Vui lòng thử lại sau.')) }),
  });

  return <SettingsScreen>
    <SettingsCard title={t('Gửi phản hồi')}>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm }}>
        {FEEDBACK_CATEGORIES.map((item) => {
          const active = category === item.id;
          return <Pressable
            key={item.id}
            accessibilityRole="radio"
            accessibilityState={{ selected: active }}
            onPress={() => setCategory(item.id)}
            style={{ minHeight: 36, justifyContent: 'center', paddingHorizontal: spacing.md, borderRadius: 999, borderWidth: 1, borderColor: active ? brand.accent : colors.separator, backgroundColor: active ? brand.accent : 'transparent' }}>
            <AppText variant="caption" style={{ fontWeight: '700', color: active ? '#FFFFFF' : colors.label }}>{item.label()}</AppText>
          </Pressable>;
        })}
      </View>
      <TextField
        label={t('Nội dung phản hồi')}
        placeholder={t('Bạn gặp vấn đề gì, hoặc muốn Fitsy tốt hơn ở điểm nào?')}
        value={text}
        onChangeText={setText}
        maxLength={4000}
        multiline
        textAlignVertical="top"
        style={{ minHeight: 110 }}
      />
      <TextField
        label={t('Email liên hệ (không bắt buộc)')}
        value={contact}
        onChangeText={setContact}
        maxLength={200}
        keyboardType="email-address"
        autoCapitalize="none"
        autoCorrect={false}
      />
      <AppButton title={t('Gửi phản hồi')} loading={sendFeedback.isPending} disabled={text.trim().length < 10} onPress={() => {
        setSent(null);
        sendFeedback.mutate();
      }}/>
      <FeedbackMessage feedback={sent} onDismiss={() => setSent(null)}/>
    </SettingsCard>

    <SettingsCard title={t('Phiên bản')}>
      <View style={{ gap: spacing.xs }}>
        <InfoLine label={t('Phiên bản app')} value={version}/>
        <InfoLine label={t('Bản cập nhật')} value={updateLabel}/>
        {Updates.channel ? <InfoLine label={t('Kênh')} value={Updates.channel}/> : null}
      </View>
      {Updates.isEnabled && <AppButton title={t('Kiểm tra bản cập nhật')} variant="secondary" loading={checkUpdate.isPending} onPress={() => {
        setFeedback(null);
        checkUpdate.mutate();
      }}/>}
      <FeedbackMessage feedback={feedback} onDismiss={() => setFeedback(null)}/>
    </SettingsCard>

    <SettingsCard title={policies.title}>
      {policyTopics.map(key => <View key={key} style={{ gap: spacing.sm }}>
        <Pressable accessibilityRole="button" accessibilityState={{ expanded: topic === key }}
          style={{ minHeight: 44, justifyContent: 'center' }} onPress={() => setTopic(current => current === key ? null : key)}>
          <AppText variant="body" style={{ fontWeight: '600' }}>{topic === key ? '▾' : '▸'} {policies.topics[key].title}</AppText>
        </Pressable>
        {topic === key && policies.topics[key].points.map(point => <AppText key={point} variant="subhead" selectable>{point}</AppText>)}
      </View>)}
    </SettingsCard>

    {links.length > 0 && <SettingsGroup title={t('Hỗ trợ và pháp lý')}>
      {links.map((link, index) => (
        <SettingsRow key={link.key} icon={link.key === 'support' ? 'bell' : 'shield'} title={link.title} onPress={link.open} last={index === links.length - 1}/>
      ))}
    </SettingsGroup>}
  </SettingsScreen>;
}

function InfoLine({ label, value }: { label: string; value: string }) {
  return <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: spacing.md }}>
    <AppText variant="subhead">{label}</AppText>
    <AppText variant="body" selectable>{value}</AppText>
  </View>;
}
