import { useMutation, useQuery } from '@tanstack/react-query';
import { useRef, useState, type ComponentRef } from 'react';
import { Platform, Pressable, StyleSheet, View, useWindowDimensions } from 'react-native';
import { GestureDetector, usePanGesture } from 'react-native-gesture-handler';
import Animated, { useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';

import { AppButton } from '@/components/app-button';
import { AppText } from '@/components/app-text';
import { apiRequest } from '@/services/api-client';
import { colors, radius, spacing, useBrandColors } from '@/theme';
import type { StarterClosetOptions, StarterPreviewResult, StarterMixMode } from '../../../../server/starter/closet';

type Item = StarterClosetOptions['catalog'][number];
type Slot = Item['category'];

const labels: Partial<Record<Slot, string>> = {
  top: 'Áo', bottom: 'Quần hoặc váy', outerwear: 'Áo khoác', shoes: 'Giày', accessory: 'Phụ kiện',
};
const modes: { id: StarterMixMode | undefined; name: string }[] = [
  { id: undefined, name: 'Mặc định' },
  { id: 'safe', name: 'An toàn' },
  { id: 'balanced', name: 'Cân bằng' },
  { id: 'creative', name: 'Phá cách' },
];

function preview(body: unknown, signal?: AbortSignal) {
  return apiRequest<StarterPreviewResult>('/api/starter-closet/preview', {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body), signal,
  });
}

function Choice({ label, selected = false, disabled = false, onPress, color }: {
  label: string; selected?: boolean; disabled?: boolean; onPress: () => void; color?: string;
}) {
  const brand = useBrandColors();
  return <Pressable accessibilityRole="button" accessibilityState={{ selected, disabled }}
    disabled={disabled} onPress={onPress}
    style={[styles.choice, selected && { backgroundColor: brand.secondary, borderColor: brand.accent },
      disabled && styles.disabled]}>
    {color && <View style={[styles.swatch, { backgroundColor: color }]} />}
    <AppText variant="subhead" style={styles.choiceLabel} selectable={false}>{label}</AppText>
  </Pressable>;
}

function DraggableItem({ item, disabled, selected, onSelect, onDrop }: {
  item: Item; disabled: boolean; selected: boolean; onSelect: () => void; onDrop: (x: number, y: number) => void;
}) {
  const translation = useSharedValue({ x: 0, y: 0 });
  const dragging = useSharedValue(false);
  const gesture = usePanGesture({
    enabled: !disabled && Platform.OS !== 'web',
    activateAfterLongPress: 240,
    maxPointers: 1,
    onActivate: () => { dragging.set(true); },
    onUpdate: ({ translationX, translationY }) => { translation.set({ x: translationX, y: translationY }); },
    onDeactivate: ({ absoluteX, absoluteY, canceled }) => {
      if (!canceled) scheduleOnRN(onDrop, absoluteX, absoluteY);
    },
    onFinalize: () => {
      dragging.set(false);
      translation.set(withTiming({ x: 0, y: 0 }, { duration: 130 }));
    },
  });
  const movement = useAnimatedStyle(() => ({
    zIndex: dragging.get() ? 4 : 0,
    opacity: dragging.get() ? 0.88 : 1,
    transform: [{ translateX: translation.get().x }, { translateY: translation.get().y }],
  }));

  return <GestureDetector gesture={gesture}>
    <Animated.View style={[styles.piece, movement]}>
      <Choice label={item.name} color={item.dominantHex} selected={selected} disabled={disabled} onPress={onSelect} />
    </Animated.View>
  </GestureDetector>;
}

export function StarterMixBoard({ closet, userId }: {
  closet: StarterClosetOptions; userId: string | undefined;
}) {
  const { width, fontScale } = useWindowDimensions();
  const brand = useBrandColors();
  const catalog = closet.catalog.filter(item => !closet.revision || closet.itemIds.includes(item.id));
  const [slot, setSlot] = useState<Slot>('top');
  const [itemIds, setIds] = useState(() => ['top', 'bottom'].flatMap(category => {
    const item = catalog.find(entry => entry.category === category);
    return item ? [item.id] : [];
  }));
  const [lockedIds, setLockedIds] = useState<string[]>([]);
  const [mode, setMode] = useState<StarterMixMode>();
  const [recent, setRecent] = useState<string[]>([]);
  const [comparison, setComparison] = useState<{ before: string[]; result: StarterPreviewResult }>();
  const [notice, setNotice] = useState('');
  const dropArea = useRef<ComponentRef<typeof View>>(null);
  const input = { itemIds, lockedIds };
  const ready = itemIds.length >= 2;

  const score = useQuery({
    queryKey: ['starter-preview', userId, closet.revision, itemIds],
    queryFn: ({ signal }) => preview(input, signal),
    enabled: Boolean(userId) && ready,
  });
  const suggest = useMutation({
    mutationFn: () => preview({ ...input, mode, recent, suggest: true }),
    onSuccess: next => {
      if (!next.changed) {
        setNotice('Hãy bỏ giữ một món hoặc chọn thêm món để tìm bộ phối khác.');
        return;
      }
      setComparison({ before: itemIds, result: next });
      setRecent(current => [...current, itemIds.slice().sort().join(',')].slice(-8));
      setIds(next.itemIds);
      setNotice('');
    },
  });

  const active = catalog.find(item => item.category === slot && itemIds.includes(item.id));
  const held = active !== undefined && lockedIds.includes(active.id);
  const selectable = catalog.filter(item => item.category === slot);
  const categoryNames = catalog.filter(item => itemIds.includes(item.id)).map(item => item.name);
  const details = comparison?.result.comparison;
  const row = width >= 370 && fontScale < 1.35;

  const select = (item: Item) => {
    if (suggest.isPending || held || active?.id === item.id) return;
    setIds(current => [...current.filter(id => id !== active?.id), item.id]);
    setComparison(undefined);
    setNotice('');
    suggest.reset();
  };

  return <>
    <AppText accessibilityRole="header" variant="headline">Phối đồ</AppText>
    <View ref={dropArea} collapsable={false} style={[styles.board, { borderColor: brand.accent }]}>
      <AppText variant="headline">Bộ đang phối</AppText>
      <AppText variant="subhead">{categoryNames.join(', ')}</AppText>
      <AppText variant="subhead">{Platform.OS === 'web' ? 'Chọn một nhóm rồi chọn món.'
        : 'Chạm chọn món hoặc giữ rồi kéo vào ô này.'}</AppText>
    </View>

    <View style={styles.choices}>
      {Object.entries(labels).filter(([category]) => catalog.some(item => item.category === category)).map(([category, label]) =>
        <Choice key={category} label={label} selected={slot === category} disabled={suggest.isPending}
          onPress={() => setSlot(category as Slot)} />)}
    </View>

    <View style={[styles.choices, styles.pieces]}>
      {selectable.map(item => <DraggableItem key={item.id} item={item}
        selected={active?.id === item.id} disabled={suggest.isPending || held}
        onSelect={() => select(item)} onDrop={(x, y) => {
          dropArea.current?.measureInWindow((left, top, w, h) => {
            if (x >= left && x <= left + w && y >= top && y <= top + h) select(item);
          });
        }} />)}
    </View>

    {active && <View style={styles.choices}>
      <Choice label={(held ? 'Bỏ giữ ' : 'Giữ ') + active.name} selected={held} disabled={suggest.isPending}
        onPress={() => setLockedIds(current => held ? current.filter(id => id !== active.id) : [...current, active.id])} />
      {slot !== 'top' && slot !== 'bottom' && <Choice label="Bỏ món" disabled={held || suggest.isPending}
        onPress={() => {
          setIds(current => current.filter(id => id !== active.id));
          setComparison(undefined);
          setNotice('');
          suggest.reset();
        }} />}
    </View>}

    <AppText accessibilityRole="header" variant="headline">Cách gợi ý</AppText>
    <View style={styles.choices}>{modes.map(choice => <Choice key={choice.name} label={choice.name}
      selected={choice.id === mode} disabled={suggest.isPending}
      onPress={() => { setMode(choice.id); setComparison(undefined); setNotice(''); suggest.reset(); }} />)}</View>
    {score.data && <View style={styles.score}>
      <AppText variant="headline">Điểm phối {score.data.evaluation.formattedScore}/100</AppText>
      <AppText variant="subhead">{score.data.evaluation.vetoReason || score.data.evaluation.reason}</AppText>
    </View>}
    {score.isError && <AppButton title="Tải lại điểm phối" variant="secondary" onPress={() => void score.refetch()} />}
    <AppButton title="Gợi ý bộ khác" disabled={!ready} loading={suggest.isPending} onPress={() => suggest.mutate()} />
    {(notice || suggest.error) && <AppText accessibilityLiveRegion="polite">{suggest.error?.message ?? notice}</AppText>}

    {comparison && details && <View style={styles.board}>
      <AppText variant="headline" accessibilityRole="header">So sánh hai bộ phối</AppText>
      <View style={{ flexDirection: row ? 'row' : 'column', gap: spacing.md }}>
        <View style={row ? styles.column : undefined}>
          <AppText variant="headline">Bộ A · {details.before}/100</AppText>
          <AppText variant="subhead">{catalog.filter(item => comparison.before.includes(item.id)).map(item => item.name).join(', ')}</AppText>
        </View>
        <View style={row ? styles.column : undefined}>
          <AppText variant="headline">Bộ B · {details.after}/100</AppText>
          <AppText variant="subhead">{categoryNames.join(', ')}</AppText>
        </View>
      </View>
      {comparison.result.creative && <AppText variant="subhead">
        Độ mới so với bộ trước {comparison.result.creative.novelty}%
      </AppText>}
      <AppButton title="Dùng lại bộ A" variant="secondary" disabled={suggest.isPending} onPress={() => {
        setIds(comparison.before);
        setLockedIds(current => current.filter(id => comparison.before.includes(id)));
        setComparison(undefined);
        setNotice('Đã chọn lại bộ A.');
        suggest.reset();
      }} />
    </View>}
  </>;
}

const styles = StyleSheet.create({
  board: { gap: spacing.sm, padding: spacing.md, backgroundColor: colors.surface,
    borderRadius: radius.lg, borderWidth: 1, borderColor: colors.separator },
  choices: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  pieces: { zIndex: 1 },
  piece: { maxWidth: '100%' },
  choice: {
    flexDirection: 'row', gap: spacing.sm, alignItems: 'center',
    minHeight: Platform.OS === 'android' ? 48 : 44, borderRadius: radius.md, borderWidth: 1,
    borderColor: colors.separator, backgroundColor: colors.surface, paddingHorizontal: spacing.sm,
    paddingVertical: spacing.xs, maxWidth: '100%',
  },
  choiceLabel: { flexShrink: 1, color: colors.label },
  swatch: { width: 16, height: 16, borderRadius: radius.full, borderWidth: 1, borderColor: colors.separator },
  disabled: { opacity: 0.6 },
  column: { flex: 1 },
  score: { gap: spacing.xs },
});
