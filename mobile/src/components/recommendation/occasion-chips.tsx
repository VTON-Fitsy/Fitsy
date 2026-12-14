import { ScrollView, View } from 'react-native';

import { AppText } from '@/components/app-text';
import { PressableScale } from '@/components/pressable-scale';
import { haptic } from '@/services/haptics';
import { VIBE_OPTIONS, type Vibe } from '@/services/recommendation';
import { radius, spacing, useBrandColors, useColors } from '@/theme';
import { appLanguage, t } from '@/i18n';

type VibeChipsProps = {
  value: Vibe;
  onChange: (vibe: Vibe) => void;
  disabled?: boolean;
};

export function VibeChips({ value, onChange, disabled = false }: VibeChipsProps) {
  const colors = useColors();
  const brand = useBrandColors();
  const language = appLanguage();

  const handleSelect = (next: Vibe) => {
    if (disabled || next === value) return;
    haptic.select();
    onChange(next);
  };

  return (
    <View style={{ gap: spacing.xs }}>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={{ gap: spacing.xs, paddingVertical: 2 }}>
        {VIBE_OPTIONS.map((item) => {
          const active = item.id === value;
          return (
            <PressableScale
              key={item.id}
              accessibilityRole="tab"
              accessibilityState={{ selected: active, disabled }}
              accessibilityLabel={t('Tính chất {0}', item.label[language])}
              disabled={disabled}
              scaleTo={0.96}
              hitSlop={{ top: 6, bottom: 6, left: 4, right: 4 }}
              onPress={() => handleSelect(item.id)}
              style={{
                flexShrink: 0,
                alignItems: 'center',
                justifyContent: 'center',
                minHeight: 36,
                paddingHorizontal: 14,
                paddingVertical: 6,
                borderRadius: radius.full,
                backgroundColor: active ? brand.primary : colors.surface,
                borderWidth: active ? 0 : 1,
                borderColor: colors.separator,
              }}>
              <AppText
                variant="caption"
                numberOfLines={1}
                style={{
                  fontWeight: active ? '700' : '500',
                  color: active ? colors.onBrand : colors.label,
                  fontSize: 13,
                }}>
                {item.label[language]}
              </AppText>
            </PressableScale>
          );
        })}
      </ScrollView>
    </View>
  );
}
