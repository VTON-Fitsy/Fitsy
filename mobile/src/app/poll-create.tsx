import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Image } from 'expo-image';
import { router, Stack } from 'expo-router';
import { useState } from 'react';
import { Pressable, ScrollView, TextInput, View } from 'react-native';
import Animated, { ZoomIn } from 'react-native-reanimated';

import { AppButton } from '@/components/app-button';
import { AppText } from '@/components/app-text';
import { AppIcon } from '@/components/icon';
import { Notice } from '@/components/notice';
import { ScreenError, ScreenLoading } from '@/components/screen-state';
import { useAuth } from '@/providers/auth-provider';
import { apiRequest, protectedImageSource } from '@/services/api-client';
import { haptic } from '@/services/haptics';
import { colors, radius, spacing, useBrandColors } from '@/theme';
import type { PageResponse, SavedOutfit, SocialSnapshot } from '@/types/api';

const DURATIONS = [
  { hours: 1, label: '1 giờ', hint: 'Gấp' },
  { hours: 24, label: '1 ngày', hint: 'Khuyên dùng' },
  { hours: 72, label: '3 ngày', hint: 'Thong thả' },
] as const;

const QUICK_QUESTIONS = [
  'Mình nên chọn bộ nào?',
  'Đi tiệc tối nay mặc gì?',
  'Đi làm thứ Hai',
  'Hẹn hò cuối tuần',
  'Đi cà phê chụp ảnh',
  'Đi du lịch Đà Lạt',
];

const MAX_OPTIONS = 3;

/** Tạo bình chọn từ 2–3 outfit đã lưu, gửi cho bạn bè quẹt chọn giúp. */
export default function PollCreateRoute() {
  const brand = useBrandColors();
  const queryClient = useQueryClient();
  const { session } = useAuth();
  const outfits = useQuery({
    queryKey: ['saved-outfits', 'poll'],
    queryFn: () => apiRequest<PageResponse<SavedOutfit>>('/api/generations/outfits?limit=100&offset=0'),
  });
  const social = useQuery({
    queryKey: ['social'],
    queryFn: () => apiRequest<SocialSnapshot>('/api/social'),
  });

  const [picked, setPicked] = useState<string[]>([]);
  const [title, setTitle] = useState('');
  const [hours, setHours] = useState<number>(24);
  const [excluded, setExcluded] = useState<string[]>([]);

  const create = useMutation({
    mutationFn: (body: Record<string, unknown>) =>
      apiRequest<SocialSnapshot>('/api/social/poll-create', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      }),
    onSuccess: (snapshot) => {
      haptic.success();
      queryClient.setQueryData(['social'], snapshot);
      router.replace('/polls');
    },
  });

  const error = outfits.error ?? social.error;
  if (error) {
    return (
      <ScreenError
        message={error instanceof Error ? error.message : 'Không thể tải dữ liệu.'}
        onRetry={() => {
          void outfits.refetch();
          void social.refetch();
        }}
      />
    );
  }
  if (!outfits.data || !social.data) return <ScreenLoading variant="grid" label="Đang tải dữ liệu…"/>;

  const friends = social.data.friends;
  const recipients = friends.filter((friend) => !excluded.includes(friend.id));
  const toggleOutfit = (id: string) => {
    haptic.select();
    setPicked((list) =>
      list.includes(id)
        ? list.filter((item) => item !== id)
        : list.length >= MAX_OPTIONS
        ? list
        : [...list, id]
    );
  };

  const toggleFriend = (id: string) => {
    haptic.select();
    setExcluded((list) =>
      list.includes(id) ? list.filter((item) => item !== id) : [...list, id]
    );
  };

  const toggleAllFriends = () => {
    haptic.select();
    if (recipients.length === friends.length) {
      setExcluded(friends.map((f) => f.id));
    } else {
      setExcluded([]);
    }
  };

  const canSubmit = picked.length >= 2 && recipients.length > 0 && !create.isPending;

  return (
    <>
      <Stack.Screen
        options={{
          title: 'Nhờ bạn bè chọn',
          headerBackTitle: 'Quay lại',
          headerShadowVisible: false,
        }}
      />
      <ScrollView
        contentInsetAdjustmentBehavior="automatic"
        keyboardShouldPersistTaps="handled"
        style={{ backgroundColor: colors.background }}
        contentContainerStyle={{
          padding: spacing.md,
          gap: spacing.lg,
          paddingBottom: spacing.xxl * 2,
        }}
      >
        {/* BƯỚC 1: CHỌN OUTFIT */}
        <View
          style={{
            backgroundColor: colors.surface,
            borderRadius: radius.xl,
            padding: spacing.md,
            gap: spacing.md,
            borderWidth: 1,
            borderColor: colors.separator,
          }}
        >
          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.xs }}>
              <View
                style={{
                  width: 24,
                  height: 24,
                  borderRadius: 12,
                  backgroundColor: brand.primary,
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
              >
                <AppText style={{ color: colors.onBrand, fontSize: 13, fontWeight: '700' }}>1</AppText>
              </View>
              <AppText variant="headline" style={{ fontSize: 16 }}>Chọn outfit so sánh</AppText>
            </View>
            <View
              style={{
                paddingHorizontal: 8,
                paddingVertical: 3,
                borderRadius: radius.full,
                backgroundColor: picked.length >= 2 ? brand.secondary : colors.groupedBackground,
              }}
            >
              <AppText
                variant="caption"
                style={{
                  fontWeight: '700',
                  color: picked.length >= 2 ? brand.primary : colors.secondaryLabel,
                }}
              >
                {picked.length}/{MAX_OPTIONS} bộ
              </AppText>
            </View>
          </View>

          {outfits.data.items.length < 2 ? (
            <View
              style={{
                paddingVertical: spacing.lg,
                alignItems: 'center',
                justifyContent: 'center',
                gap: spacing.xs,
              }}
            >
              <AppText variant="subhead" style={{ textAlign: 'center', color: colors.secondaryLabel }}>
                Bạn cần ít nhất 2 outfit đã lưu để tạo bình chọn.
              </AppText>
              <Pressable
                onPress={() => router.navigate('/(tabs)/try-on')}
                style={{
                  marginTop: spacing.xs,
                  paddingHorizontal: 14,
                  paddingVertical: 8,
                  borderRadius: radius.full,
                  backgroundColor: brand.secondary,
                }}
              >
                <AppText variant="caption" style={{ color: brand.primary, fontWeight: '700' }}>
                  Đến Phòng thử tạo outfit ngay
                </AppText>
              </Pressable>
            </View>
          ) : (
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm }}>
              {outfits.data.items.map((outfit) => {
                const order = picked.indexOf(outfit.id);
                const isSelected = order >= 0;
                return (
                  <Pressable
                    key={outfit.id}
                    accessibilityRole="checkbox"
                    accessibilityState={{ checked: isSelected }}
                    onPress={() => toggleOutfit(outfit.id)}
                    style={{
                      width: '31%',
                      aspectRatio: 4 / 5,
                      borderRadius: radius.lg,
                      overflow: 'hidden',
                      borderWidth: isSelected ? 2.5 : 1,
                      borderColor: isSelected ? brand.primary : colors.separator,
                      backgroundColor: colors.groupedBackground,
                    }}
                  >
                    <Image
                      source={protectedImageSource(outfit.frontImageUrl, session?.access_token, 320)}
                      style={{ flex: 1 }}
                      contentFit="cover"
                      transition={150}
                    />
                    {isSelected && (
                      <Animated.View
                        entering={ZoomIn.duration(160)}
                        style={{
                          position: 'absolute',
                          top: 6,
                          right: 6,
                          width: 24,
                          height: 24,
                          borderRadius: 12,
                          alignItems: 'center',
                          justifyContent: 'center',
                          backgroundColor: brand.primary,
                          borderWidth: 1.5,
                          borderColor: '#ffffff',
                        }}
                      >
                        <AppText style={{ color: colors.onBrand, fontWeight: '800', fontSize: 12 }}>
                          {order + 1}
                        </AppText>
                      </Animated.View>
                    )}
                  </Pressable>
                );
              })}
            </View>
          )}
        </View>

        {/* BƯỚC 2: CÂU HỎI */}
        <View
          style={{
            backgroundColor: colors.surface,
            borderRadius: radius.xl,
            padding: spacing.md,
            gap: spacing.md,
            borderWidth: 1,
            borderColor: colors.separator,
          }}
        >
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.xs }}>
            <View
              style={{
                width: 24,
                height: 24,
                borderRadius: 12,
                backgroundColor: brand.primary,
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              <AppText style={{ color: colors.onBrand, fontSize: 13, fontWeight: '700' }}>2</AppText>
            </View>
            <AppText variant="headline" style={{ fontSize: 16 }}>Hỏi gì bạn bè?</AppText>
          </View>

          <TextInput
            value={title}
            onChangeText={setTitle}
            maxLength={120}
            placeholder="Ví dụ: Mình nên mặc bộ nào đi tiệc tối nay?"
            placeholderTextColor={colors.secondaryLabel}
            style={{
              minHeight: 46,
              paddingHorizontal: spacing.md,
              borderRadius: radius.md,
              borderWidth: 1,
              borderColor: colors.separator,
              backgroundColor: colors.background,
              color: colors.label,
              fontSize: 15,
            }}
          />

          <View style={{ gap: spacing.xs }}>
            <AppText variant="caption" style={{ color: colors.secondaryLabel, fontSize: 12 }}>
              Gợi ý câu hỏi nhanh:
            </AppText>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs }}>
              {QUICK_QUESTIONS.map((idea) => {
                const isActive = title.trim() === idea;
                return (
                  <Pressable
                    key={idea}
                    onPress={() => {
                      haptic.light();
                      setTitle(idea);
                    }}
                    style={{
                      paddingHorizontal: 12,
                      paddingVertical: 7,
                      borderRadius: radius.full,
                      backgroundColor: isActive ? brand.primary : colors.groupedBackground,
                      borderWidth: 1,
                      borderColor: isActive ? brand.primary : 'transparent',
                    }}
                  >
                    <AppText
                      variant="caption"
                      style={{
                        color: isActive ? colors.onBrand : colors.label,
                        fontWeight: isActive ? '700' : '500',
                      }}
                    >
                      {idea}
                    </AppText>
                  </Pressable>
                );
              })}
            </View>
          </View>
        </View>

        {/* BƯỚC 3: THỜI HẠN */}
        <View
          style={{
            backgroundColor: colors.surface,
            borderRadius: radius.xl,
            padding: spacing.md,
            gap: spacing.md,
            borderWidth: 1,
            borderColor: colors.separator,
          }}
        >
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.xs }}>
            <View
              style={{
                width: 24,
                height: 24,
                borderRadius: 12,
                backgroundColor: brand.primary,
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              <AppText style={{ color: colors.onBrand, fontSize: 13, fontWeight: '700' }}>3</AppText>
            </View>
            <AppText variant="headline" style={{ fontSize: 16 }}>Thời hạn nhận bình chọn</AppText>
          </View>

          <View style={{ flexDirection: 'row', gap: spacing.sm }}>
            {DURATIONS.map((item) => {
              const selected = hours === item.hours;
              return (
                <Pressable
                  key={item.hours}
                  accessibilityRole="radio"
                  accessibilityState={{ selected }}
                  onPress={() => {
                    haptic.select();
                    setHours(item.hours);
                  }}
                  style={{
                    flex: 1,
                    minHeight: 52,
                    paddingVertical: 8,
                    paddingHorizontal: 4,
                    alignItems: 'center',
                    justifyContent: 'center',
                    borderRadius: radius.lg,
                    backgroundColor: selected ? brand.primary : colors.groupedBackground,
                    borderWidth: 1.5,
                    borderColor: selected ? brand.primary : colors.separator,
                    gap: 2,
                  }}
                >
                  <AppText
                    numberOfLines={1}
                    style={{
                      fontSize: 14,
                      fontWeight: selected ? '800' : '600',
                      color: selected ? colors.onBrand : colors.label,
                      textAlign: 'center',
                    }}
                  >
                    {item.label}
                  </AppText>
                  <AppText
                    numberOfLines={1}
                    style={{
                      fontSize: 11,
                      color: selected ? 'rgba(255, 255, 255, 0.75)' : colors.secondaryLabel,
                      textAlign: 'center',
                    }}
                  >
                    {item.hint}
                  </AppText>
                </Pressable>
              );
            })}
          </View>
        </View>

        {/* BƯỚC 4: BẠN BÈ */}
        <View
          style={{
            backgroundColor: colors.surface,
            borderRadius: radius.xl,
            padding: spacing.md,
            gap: spacing.md,
            borderWidth: 1,
            borderColor: colors.separator,
          }}
        >
          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.xs }}>
              <View
                style={{
                  width: 24,
                  height: 24,
                  borderRadius: 12,
                  backgroundColor: brand.primary,
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
              >
                <AppText style={{ color: colors.onBrand, fontSize: 13, fontWeight: '700' }}>4</AppText>
              </View>
              <AppText variant="headline" style={{ fontSize: 16 }}>Gửi cho ai?</AppText>
            </View>
            {friends.length > 0 && (
              <Pressable onPress={toggleAllFriends} hitSlop={8}>
                <AppText variant="caption" style={{ color: brand.primary, fontWeight: '700' }}>
                  {recipients.length === friends.length ? 'Bỏ chọn hết' : 'Chọn tất cả'}
                </AppText>
              </Pressable>
            )}
          </View>

          {friends.length === 0 ? (
            <View
              style={{
                alignItems: 'center',
                justifyContent: 'center',
                paddingVertical: spacing.lg,
                gap: spacing.sm,
              }}
            >
              <View
                style={{
                  width: 54,
                  height: 54,
                  borderRadius: 27,
                  backgroundColor: brand.secondary,
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
              >
                <AppIcon name="people" size={28} color={brand.primary} />
              </View>
              <AppText variant="headline" style={{ fontSize: 15, textAlign: 'center' }}>
                Chưa có bạn bè trên Fitsy
              </AppText>
              <AppText
                variant="subhead"
                style={{
                  textAlign: 'center',
                  color: colors.secondaryLabel,
                  fontSize: 13,
                  paddingHorizontal: spacing.md,
                }}
              >
                Tìm và kết nối bạn bè để nhờ họ vuốt chọn outfit đẹp nhất cho bạn.
              </AppText>
              <AppButton
                title="Tìm bạn bè ngay"
                variant="secondary"
                onPress={() => router.navigate('/(tabs)/friends')}
              />
            </View>
          ) : (
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs }}>
              {friends.map((friend) => {
                const isIncluded = !excluded.includes(friend.id);
                return (
                  <Pressable
                    key={friend.id}
                    accessibilityRole="checkbox"
                    accessibilityState={{ checked: isIncluded }}
                    onPress={() => toggleFriend(friend.id)}
                    style={{
                      flexDirection: 'row',
                      alignItems: 'center',
                      gap: 6,
                      paddingHorizontal: 12,
                      paddingVertical: 7,
                      borderRadius: radius.full,
                      backgroundColor: isIncluded ? brand.primary : colors.groupedBackground,
                      borderWidth: 1,
                      borderColor: isIncluded ? brand.primary : colors.separator,
                    }}
                  >
                    <AppIcon
                      name={isIncluded ? 'check' : 'person'}
                      size={14}
                      color={isIncluded ? colors.onBrand : colors.secondaryLabel}
                    />
                    <AppText
                      variant="caption"
                      style={{
                        fontWeight: '700',
                        color: isIncluded ? colors.onBrand : colors.label,
                      }}
                    >
                      {friend.name}
                    </AppText>
                  </Pressable>
                );
              })}
            </View>
          )}
        </View>

        {create.error && (
          <Notice
            tone="error"
            text={create.error instanceof Error ? create.error.message : 'Chưa tạo được bình chọn.'}
            onDismiss={() => create.reset()}
          />
        )}

        {/* NÚT SUBMIT */}
        <View style={{ gap: spacing.xs, marginTop: spacing.xs }}>
          <AppButton
            title="Gửi bình chọn cho bạn bè"
            icon="people"
            loading={create.isPending}
            disabled={!canSubmit}
            onPress={() =>
              create.mutate({
                outfitIds: picked,
                recipientIds: recipients.map((friend) => friend.id),
                hours,
                title: title.trim(),
              })
            }
          />
          {!canSubmit && (
            <AppText
              variant="caption"
              style={{ textAlign: 'center', color: colors.secondaryLabel, fontSize: 12 }}
            >
              {picked.length < 2
                ? 'Vui lòng chọn ít nhất 2 outfit để so sánh'
                : recipients.length === 0
                ? 'Vui lòng chọn ít nhất 1 người bạn nhận bình chọn'
                : ''}
            </AppText>
          )}
        </View>
      </ScrollView>
    </>
  );
}
