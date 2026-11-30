import { useInfiniteQuery, useIsMutating, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Image } from 'expo-image';
import * as ImagePicker from 'expo-image-picker';
import { router } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Alert, FlatList, Platform, Pressable, RefreshControl, ScrollView, TextInput, View, useWindowDimensions } from 'react-native';
import Animated, { FadeIn } from 'react-native-reanimated';

import { AppButton } from '@/components/app-button';
import { AppText } from '@/components/app-text';
import { BottomSheet } from '@/components/bottom-sheet';
import { AppIcon } from '@/components/icon';
import { Notice } from '@/components/notice';
import { OutfitAngles } from '@/components/outfit-angles';
import { OutfitExtractCard } from '@/components/outfit-extract-card';
import { ImageViewerModal } from '@/components/image-zoom-viewer';
import { PressableScale } from '@/components/pressable-scale';
import { ScreenError, ScreenLoading } from '@/components/screen-state';
import { useDebouncedValue } from '@/hooks/use-debounced-value';
import { useLegacyOutfitTitles } from '@/hooks/use-legacy-outfit-titles';
import { useSheetItem } from '@/hooks/use-sheet-item';
import { useAuth } from '@/providers/auth-provider';
import { ApiError, apiRequest, protectedImageSource } from '@/services/api-client';
import { clearPendingExtract, markPendingExtract, readPendingExtract, removeOutfitTitle } from '@/services/device-store';
import { haptic } from '@/services/haptics';
import { imageUploadFile } from '@/services/image-upload';
import { useChromeScroll } from '@/providers/chrome-provider';
import { colors, radius, spacing, useBrandColors } from '@/theme';
import type { CreditStatus, Garment, GarmentCategory, OutfitPolicy, OutfitVisibility, PageResponse, PlanSnapshot, SavedOutfit, SocialSnapshot } from '@/types/api';

type AiExtractedGarment = { id: string; category: GarmentCategory; name: string; studioImageUrl: string };
type ExtractKind = 'outfit' | 'single';
type SingleExtract = { category: GarmentCategory };
type FailedExtraction = { category: GarmentCategory; name: string; reason: 'moderated' | 'failed' | 'not_detected' };

export type CatalogMode = 'garments' | 'outfits';
type CategoryFilter = 'all' | GarmentCategory;
type OutfitFilter = 'all' | 'complete' | 'front-only';
type CatalogEntry =
  | { key: string; type: 'garment'; item: Garment }
  | { key: string; type: 'outfit'; item: SavedOutfit };

const garmentEntry = (item: Garment): CatalogEntry => ({ key: 'garment-' + item.id, type: 'garment', item });
const outfitEntry = (item: SavedOutfit): CatalogEntry => ({ key: 'outfit-' + item.id, type: 'outfit', item });
const searchTarget = Platform.OS === 'android' ? 48 : 44;

export const categoryNames: Record<GarmentCategory, string> = {
  tops: 'Áo',
  outerwear: 'Áo khoác',
  bottoms: 'Quần / váy',
  onepiece: 'Đồ một mảnh',
  shoes: 'Giày',
  accessories: 'Phụ kiện',
};
const categoryValues = Object.keys(categoryNames) as GarmentCategory[];

const categories: { value: CategoryFilter; label: string }[] = [
  { value: 'all', label: 'Tất cả' },
  ...categoryValues.map((value) => ({ value, label: categoryNames[value] })),
];

const outfitFilters: { value: OutfitFilter; label: string }[] = [
  { value: 'all', label: 'Tất cả' },
  { value: 'complete', label: 'Đủ hai góc' },
  { value: 'front-only', label: 'Chỉ góc trước' },
];

const visibilityOptions: { value: OutfitVisibility; label: string }[] = [
  { value: 'private', label: 'Chỉ mình tôi' },
  { value: 'friends', label: 'Bạn bè' },
  { value: 'groups', label: 'Nhóm' },
];

const PAGE_SIZE = 40;
/** Số món tối đa AI tách từ một ảnh (khớp MAX_DETECTED_TARGETS ở máy chủ). */
const MAX_EXTRACT_ITEMS = 5;
const EXTRACT_KEY = ['ai-extract'];
const EXTRACT_TIMEOUT_MS = 300_000;
// Bổ sung thuộc tính AI cho đồ cũ: mỗi lần mở app chỉ chạy một lần, tối đa vài lô.
let attributeBackfillStarted = false;
const MAX_BACKFILL_ROUNDS = 5;

/** `fixedMode` khoá màn ở một chế độ và ẩn công tắc Món đồ/Outfit (segment Tủ đồ, tab Outfit). */
export function WardrobeScreen({ fixedMode }: { fixedMode?: CatalogMode } = {}) {
  const brand = useBrandColors();
  // Cuộn xuống thu header và thanh tab, cuộn lên thì hiện lại.
  const onChromeScroll = useChromeScroll();
  const queryClient = useQueryClient();
  const { session } = useAuth();
  const { width } = useWindowDimensions();
  const [selectedMode, setMode] = useState<CatalogMode>('garments');
  const mode = fixedMode ?? selectedMode;
  const [category, setCategory] = useState<CategoryFilter>('all');
  const [outfitFilter, setOutfitFilter] = useState<OutfitFilter>('all');
  const [query, setQuery] = useState('');
  const queryText = query.trim();
  const searchActive = Boolean(queryText);
  const debounced = useDebouncedValue(queryText);
  const searchReady = searchActive && debounced === queryText;
  const searchFilter = mode === 'garments' ? category : outfitFilter;
  const [message, setMessage] = useState<string | null>(null);
  // Đang tách cả bộ (outfit) hay chỉ thêm 1 món theo loại.
  const [extractKind, setExtractKind] = useState<ExtractKind>('outfit');
  // Các món của lần tách gần nhất, hiện ngay trong mục "Tách đồ từ outfit" để sửa tên/loại nhanh.
  const [recentExtracted, setRecentExtracted] = useState<Garment[]>([]);
  // Giữ mục đang sửa trong lúc tấm trượt chạy hiệu ứng đóng, nội dung không biến mất giữa chừng.
  const extractSheet = useSheetItem<ImagePicker.ImagePickerAsset>();
  const garmentSheet = useSheetItem<Garment>();
  const outfitSheet = useSheetItem<SavedOutfit>();
  const columns = width >= 700 ? 3 : 2;
  // Bề rộng cố định mỗi ô: hàng chỉ có 1 món không bị giãn ra cả màn.
  const itemWidth = Math.floor((width - spacing.md * 2 - spacing.md * (columns - 1)) / columns);

  // Lần tách đồ đang chờ máy chủ (kể cả khi app đã tắt giữa chừng): máy chủ vẫn xử lý và tự lưu món đồ.
  const extractRunning = useIsMutating({ mutationKey: EXTRACT_KEY }) > 0;
  const pendingExtract = useQuery({
    queryKey: ['pending-extract'],
    queryFn: readPendingExtract,
    enabled: mode === 'garments',
    refetchInterval: (query) => query.state.data ? 15_000 : false,
  });
  const awaitingServer = !extractRunning && Boolean(pendingExtract.data);

  const garments = useInfiniteQuery({
    queryKey: ['garments', 'catalog'],
    initialPageParam: 0,
    queryFn: ({ pageParam }) => apiRequest<PageResponse<Garment>>(`/api/garments?limit=${PAGE_SIZE}&offset=${pageParam}`),
    getNextPageParam: (lastPage) => lastPage.nextOffset ?? undefined,
    refetchInterval: awaitingServer ? 8_000 : false,
  });
  const outfits = useInfiniteQuery({
    queryKey: ['saved-outfits', 'catalog', session?.user.id],
    enabled: Boolean(session),
    staleTime: 0,
    refetchOnMount: 'always',
    initialPageParam: 0,
    queryFn: ({ pageParam, signal }) => apiRequest<PageResponse<SavedOutfit>>(`/api/generations/outfits?limit=${PAGE_SIZE}&offset=${pageParam}`, { signal }),
    getNextPageParam: (lastPage) => lastPage.nextOffset ?? undefined,
  });
  const search = useInfiniteQuery({
    queryKey: [mode === 'garments' ? 'garments' : 'saved-outfits', 'search', session?.user.id, debounced, searchFilter],
    enabled: Boolean(session) && searchReady,
    initialPageParam: 0,
    gcTime: 60_000,
    getNextPageParam: (page: PageResponse<CatalogEntry>) => page.nextOffset ?? undefined,
    queryFn: async ({ pageParam, signal }): Promise<PageResponse<CatalogEntry>> => {
      const parameters = new URLSearchParams({ q: debounced, limit: String(PAGE_SIZE), offset: String(pageParam) });
      if (mode === 'garments') {
        if (category !== 'all') parameters.set('category', category);
        const page = await apiRequest<PageResponse<Garment>>('/api/garments?' + parameters, { signal });
        return { ...page, items: page.items.map(garmentEntry) };
      }
      if (outfitFilter !== 'all') parameters.set('angle', outfitFilter);
      const page = await apiRequest<PageResponse<SavedOutfit>>('/api/generations/outfits?' + parameters, { signal });
      return { ...page, items: page.items.map(outfitEntry) };
    },
  });
  const plans = useQuery({ queryKey: ['plans'], queryFn: () => apiRequest<PlanSnapshot>('/api/plans') });
  const credits = useQuery({
    queryKey: ['credits'],
    queryFn: () => apiRequest<CreditStatus>('/api/generations/credits'),
    enabled: mode === 'garments',
  });
  const social = useQuery({
    queryKey: ['social'],
    queryFn: () => apiRequest<SocialSnapshot>('/api/social'),
    enabled: mode === 'outfits',
  });

  const maxItems = plans.data?.current.entitlements.wardrobeItems ?? 0;
  const unlimited = plans.data?.current.unlimited ?? false;
  const garmentItems = useMemo(() => garments.data?.pages.flatMap((page) => page.items) ?? [], [garments.data?.pages]);
  const outfitItems = useMemo(() => outfits.data?.pages.flatMap((page) => page.items) ?? [], [outfits.data?.pages]);
  const garmentTotal = garments.data?.pages[0]?.total ?? 0;
  const outfitTotal = outfits.data?.pages[0]?.total ?? 0;
  const remainingSlots = unlimited ? Number.MAX_SAFE_INTEGER : Math.max(0, maxItems - garmentTotal);
  const localTitles = useLegacyOutfitTitles(mode === 'outfits' ? session?.user.id : undefined, outfitItems);

  // Đồ thêm trước khi có thuộc tính AI: nhờ máy chủ phân tích lại (không tốn lượt), xong thì tải lại tủ.
  const needsAttributes = garmentItems.some((item) => !item.attributes);
  useEffect(() => {
    if (!needsAttributes || attributeBackfillStarted) return;
    attributeBackfillStarted = true;
    void (async () => {
      let changed = false;
      try {
        for (let round = 0; round < MAX_BACKFILL_ROUNDS; round++) {
          const result = await apiRequest<{ items: Garment[]; remaining: number }>('/api/garments/attributes/backfill', { method: 'POST', timeoutMs: 120_000 });
          if (result.items.length > 0) changed = true;
          if (result.remaining === 0 || result.items.length === 0) break;
        }
      } catch {
        // Không bổ sung được (hết hạn mức, mất mạng…): gợi ý vẫn chạy bằng cách suy ra từ tên.
      }
      if (changed) void queryClient.invalidateQueries({ queryKey: ['garments'] });
    })();
  }, [needsAttributes, queryClient]);

  // Món đồ của lần tách đang chờ đã về: dọn trạng thái chờ và báo cho người dùng.
  const pendingBase = pendingExtract.data?.baseTotal;
  useEffect(() => {
    if (extractRunning || pendingBase === undefined || garmentTotal <= pendingBase) return;
    void clearPendingExtract().then(() => {
      void queryClient.invalidateQueries({ queryKey: ['pending-extract'] });
      void queryClient.invalidateQueries({ queryKey: ['credits'] });
      setMessage('Món đồ vừa tách đã có trong tủ.');
    });
  }, [extractRunning, garmentTotal, pendingBase, queryClient]);

  const extract = useMutation({
    mutationKey: EXTRACT_KEY,
    mutationFn: async ({ asset, baseTotal, single }: { asset: ImagePicker.ImagePickerAsset; baseTotal: number; single: SingleExtract | null }) => {
      await markPendingExtract(baseTotal);
      void queryClient.invalidateQueries({ queryKey: ['pending-extract'] });
      const form = new FormData();
      form.append('file', imageUploadFile(asset, 'garment.jpg'));
      form.append('category', single?.category ?? 'tops');
      // Thêm 1 món: chỉ tách đúng món thuộc loại đã chọn, kể cả khi ảnh lộ các món khác.
      if (single) form.append('mode', 'single');
      form.append('persist', 'true');
      const result = await apiRequest<{ items: AiExtractedGarment[]; garments: Garment[]; failed?: FailedExtraction[] }>('/api/garments/ai-extract', {
        method: 'POST',
        body: form,
        timeoutMs: EXTRACT_TIMEOUT_MS,
      });
      return { garments: result.garments, failed: result.failed ?? [] };
    },
    onSuccess: async ({ garments: items, failed }) => {
      await clearPendingExtract();
      setRecentExtracted(items);
      if (items.length === 0 && failed.some((item) => item.reason === 'not_detected')) {
        setMessage('AI chưa nhận ra món đồ nào trong ảnh (đã hoàn lượt). Thử ảnh rõ hơn, thấy hết bộ đồ, hoặc dùng "Chỉ thêm 1 món".');
        return;
      }
      const added = items.length === 0
        ? (failed.length > 0 ? 'Chưa thêm được món nào.' : 'Không nhận diện được món đồ nào trong ảnh. Lượt chưa dùng đã được hoàn lại.')
        : items.length === 1 ? 'Đã thêm 1 món đồ vào tủ.' : 'Đã thêm ' + items.length + ' món đồ vào tủ.';
      // Món AI nhận ra nhưng không tạo được ảnh sản phẩm: nói rõ để người dùng chụp lại riêng món đó.
      const skipped = failed.length > 0
        ? ' Chưa tách được: ' + failed.map((item) => item.name).join(', ') + ' (đã hoàn lượt). Thử chụp riêng món này.'
        : '';
      setMessage(added + skipped);
    },
    onError: async (error) => {
      // Mất kết nối giữa chừng: máy chủ có thể vẫn đang xử lý, giữ trạng thái chờ để tự tải lại khi xong.
      if (!(error instanceof ApiError && error.status === 0)) await clearPendingExtract();
    },
    onSettled: () => {
      void queryClient.invalidateQueries({ queryKey: ['garments'] });
      void queryClient.invalidateQueries({ queryKey: ['credits'] });
      void queryClient.invalidateQueries({ queryKey: ['pending-extract'] });
    },
  });

  const pickImage = async (source: 'camera' | 'library', kind: ExtractKind) => {
    setMessage(null);
    extract.reset();
    setExtractKind(kind);
    if (source === 'camera') {
      const permission = await ImagePicker.requestCameraPermissionsAsync();
      if (!permission.granted) {
        Alert.alert('Cần quyền dùng camera', 'Hãy cho phép Fitsy dùng camera để chụp ảnh.');
        return;
      }
      const shot = await ImagePicker.launchCameraAsync({ mediaTypes: ['images'], allowsEditing: false, quality: 0.9 });
      if (!shot.canceled) extractSheet.show(shot.assets[0]);
      return;
    }
    const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!permission.granted) {
      Alert.alert('Cần quyền truy cập ảnh', 'Hãy cho phép Fitsy truy cập thư viện ảnh để chọn ảnh.');
      return;
    }
    const picked = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], allowsEditing: false, quality: 0.9 });
    if (!picked.canceled) extractSheet.show(picked.assets[0]);
  };
  // Thêm 1 món: hỏi nguồn ảnh bằng hộp thoại hệ thống, loại đồ chọn ở bước xác nhận.
  const addSingleItem = () => Alert.alert('Thêm 1 món đồ', 'Chụp hoặc chọn ảnh món đồ. Ảnh có lộ món khác cũng chỉ tách đúng loại bạn chọn.', [
    { text: 'Chụp ảnh', onPress: () => void pickImage('camera', 'single') },
    { text: 'Chọn ảnh', onPress: () => void pickImage('library', 'single') },
    { text: 'Huỷ', style: 'cancel' },
  ]);

  const entries = useMemo<CatalogEntry[]>(() => {
    if (mode === 'garments') {
      return garmentItems
        .filter((item) => category === 'all' || item.category === category)
        .map(garmentEntry);
    }
    return outfitItems
      .filter((item) => (
        outfitFilter === 'all'
        || (outfitFilter === 'complete' && Boolean(item.backImageUrl))
        || (outfitFilter === 'front-only' && !item.backImageUrl)
      ))
      .map(outfitEntry);
  }, [category, garmentItems, mode, outfitFilter, outfitItems]);

  const resultEntries = searchReady ? search.data?.pages.flatMap(page => page.items) ?? [] : [];
  const resultCount = searchReady ? search.data?.pages[0]?.total : undefined;
  const searchPending = searchActive && (!searchReady || search.isPending);
  const searchError = searchReady ? search.error : null;
  const isFetchingMore = searchActive ? search.isFetchingNextPage
    : mode === 'garments' ? garments.isFetchingNextPage : outfits.isFetchingNextPage;
  const loadError = garments.error ?? outfits.error ?? plans.error;
  if (loadError) {
    return <ScreenError
      message={loadError instanceof Error ? loadError.message : 'Không thể tải kho đồ.'}
      onRetry={() => { void garments.refetch(); void outfits.refetch(); void plans.refetch(); }}
    />;
  }
  if (garments.data === undefined || outfits.data === undefined || plans.data === undefined) {
    return <ScreenLoading variant="grid" label={mode === 'garments' ? 'Đang mở tủ đồ…' : 'Đang tải outfit…'}/>;
  }

  const currentCount = mode === 'garments' ? garmentTotal : outfitTotal;
  const currentLimit = mode === 'garments' ? plans.data.current.entitlements.wardrobeItems : plans.data.current.entitlements.savedOutfits;
  const extracting = extractRunning || awaitingServer;
  const extractError = extract.error;
  const policies = social.data?.policies ?? [];

  return (
    <View collapsable={false} style={{ flex: 1, backgroundColor: colors.background }}>
      <FlatList
        key={mode + '-' + columns}
        data={searchActive ? resultEntries : entries}
        keyboardShouldPersistTaps="handled"
        numColumns={columns}
        keyExtractor={(entry) => entry.key}
        contentInsetAdjustmentBehavior="automatic"
        scrollEventThrottle={16}
        onScroll={onChromeScroll}
        style={{ backgroundColor: colors.background }}
        contentContainerStyle={{ padding: spacing.md, paddingBottom: spacing.xxl, gap: spacing.md, flexGrow: 1 }}
        columnWrapperStyle={{ gap: spacing.md }}
        onEndReachedThreshold={0.45}
        onEndReached={() => {
          if (searchActive) {
            if (searchReady && search.hasNextPage && !search.isFetching) void search.fetchNextPage();
            return;
          }
          if (mode === 'garments' && garments.hasNextPage && !garments.isFetchingNextPage) void garments.fetchNextPage();
          if (mode === 'outfits' && outfits.hasNextPage && !outfits.isFetchingNextPage) void outfits.fetchNextPage();
        }}
        refreshControl={<RefreshControl
          refreshing={searchActive ? searchReady && search.isRefetching
            : mode === 'garments' ? garments.isRefetching && !awaitingServer : outfits.isRefetching}
          onRefresh={() => {
            if (searchActive) {
              if (searchReady) void search.refetch();
            } else if (mode === 'garments') void garments.refetch();
            else void outfits.refetch();
          }}
          tintColor={brand.primary as string}
        />}
        ListHeaderComponent={<View style={{ gap: spacing.md, marginBottom: spacing.sm }}>
          {!fixedMode && <View accessibilityRole="tablist" style={{ flexDirection: 'row', minHeight: 44, padding: 2, borderWidth: 1, borderColor: colors.separator, borderRadius: radius.full, backgroundColor: colors.surface }}>
            {([
              { value: 'garments' as const, label: 'Món đồ' },
              { value: 'outfits' as const, label: 'Outfit' },
            ]).map((option) => {
              const selected = mode === option.value;
              return <Pressable
                key={option.value}
                accessibilityRole="tab"
                accessibilityState={{ selected }}
                onPress={() => { if (!selected) haptic.select(); setMode(option.value); setQuery(''); setMessage(null); }}
                style={{ flex: 1, minHeight: 44, alignItems: 'center', justifyContent: 'center', borderRadius: radius.full, backgroundColor: selected ? brand.primary : 'transparent' }}>
                <AppText variant="body" style={{ color: selected ? colors.onBrand : colors.label, fontWeight: selected ? '700' : '500' }}>{option.label}</AppText>
              </Pressable>;
            })}
          </View>}

          <View style={{ flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between' }}>
            <AppText variant="headline">{mode === 'garments' ? 'Món đồ đã thêm' : 'Outfit đã lưu'}</AppText>
            <AppText variant="caption" style={{ fontVariant: ['tabular-nums'] }}>{currentCount}/{unlimited ? '∞' : currentLimit}</AppText>
          </View>

          <View style={{ gap: spacing.xs }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', minHeight: searchTarget, paddingLeft: spacing.sm,
              gap: spacing.sm, backgroundColor: colors.surface, borderColor: colors.separator, borderWidth: 1, borderRadius: radius.md }}>
              <AppIcon name="search" size={18} color={colors.secondaryLabel} />
              <TextInput value={query} onChangeText={setQuery}
                accessibilityLabel={mode === 'garments' ? 'Tìm trong tủ đồ' : 'Tìm bộ đồ đã lưu'}
                placeholder={mode === 'garments' ? 'Tìm trang phục hoặc phụ kiện…' : 'Tìm theo tên bộ hoặc món trong bộ…'}
                placeholderTextColor={colors.secondaryLabel} autoCorrect={false} returnKeyType="search" maxLength={96}
                style={{ flex: 1, minHeight: searchTarget, fontSize: 16, color: colors.label, paddingRight: query ? 0 : spacing.sm }} />
              {!!query && <Pressable accessibilityRole="button" accessibilityLabel="Xóa từ khóa"
                onPress={() => setQuery('')} style={{ width: searchTarget, height: searchTarget, alignItems: 'center', justifyContent: 'center' }}>
                <AppIcon name="close" size={18} color={colors.label} />
              </Pressable>}
            </View>
            {searchPending && <AppText variant="caption" accessibilityLiveRegion="polite">Đang tìm…</AppText>}
            {!searchError && resultCount !== undefined && <AppText variant="caption" accessibilityLiveRegion="polite">
              {resultCount} {mode === 'garments' ? 'món' : 'bộ'} phù hợp
            </AppText>}
            {searchError && <View style={{ gap: spacing.xs }}>
              <AppText accessibilityLiveRegion="polite">Chưa tải được kết quả.</AppText>
              <AppButton title="Thử lại" variant="secondary" onPress={() => void search.refetch()} />
            </View>}
          </View>
          {!searchActive && mode === 'garments' && <OutfitExtractCard
            extracting={extracting}
            full={remainingSlots === 0}
            maxItems={Math.min(MAX_EXTRACT_ITEMS, Math.max(remainingSlots, 0))}
            // Món đã xoá hoặc đổi tên sau đó: lấy bản mới nhất từ danh sách tủ đồ.
            recent={recentExtracted
              .map((item) => garmentItems.find((garment) => garment.id === item.id))
              .filter((item): item is Garment => Boolean(item))}
            accessToken={session?.access_token}
            onCapture={() => void pickImage('camera', 'outfit')}
            onPick={() => void pickImage('library', 'outfit')}
            onAddSingle={addSingleItem}
            onOpenGarment={(garment) => garmentSheet.show(garment)}
          />}
          {!searchActive && mode === 'garments' && <InsightTeaser icon="sparkles" title="Tủ đồ mẫu" text="Thử phối và lưu các món vào tài khoản" onPress={() => router.push('/starter-closet')}/>}
          {!searchActive && mode === 'garments' && currentCount >= 3 && <InsightTeaser icon="sparkles" title="Thống kê tủ đồ" text="Màu sắc và tần suất sử dụng" onPress={() => router.push('/wardrobe-insights')}/>}
          {!searchActive && mode === 'outfits' && currentCount >= 2 && <InsightTeaser icon="people" title="Tạo bình chọn" onPress={() => router.push('/poll-create')}/>}

          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: spacing.sm }}>
            {(mode === 'garments' ? categories : outfitFilters).map((filter) => {
              const active = mode === 'garments' ? category === filter.value : outfitFilter === filter.value;
              return <Chip key={filter.value} label={filter.label} active={active} onPress={() => {
                if (mode === 'garments') setCategory(filter.value as CategoryFilter);
                else setOutfitFilter(filter.value as OutfitFilter);
              }}/>;
            })}
          </ScrollView>

          {mode === 'garments' && extractError && <Notice
            tone="error"
            text={extractError instanceof ApiError && extractError.status === 0
              ? 'Mất kết nối khi đang tách đồ.'
              : extractError instanceof Error ? extractError.message : 'Không thể tách đồ từ ảnh này.'}
          />}
          {message && <Notice key={message} tone="success" text={message} onDismiss={() => setMessage(null)} autoHideMs={4500}/>}
        </View>}
        ListEmptyComponent={searchPending || searchError ? undefined : <Animated.View entering={FadeIn.duration(220)} style={{ flex: 1, minHeight: 300, alignItems: 'center', justifyContent: 'center', gap: spacing.sm, padding: spacing.xl }}>
          <View style={{ width: 64, height: 64, borderRadius: 32, marginBottom: spacing.xs, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.groupedBackground }}>
            <AppIcon name={mode === 'garments' ? 'hanger' : 'sparkles'} size={30} color={brand.primary}/>
          </View>
          <AppText variant="headline">{searchActive ? 'Chưa tìm thấy kết quả'
            : mode === 'garments' ? 'Chưa có món đồ nào' : 'Chưa có bộ đồ nào'}</AppText>
          <AppText variant="subhead" style={{ textAlign: 'center' }}>
            {searchActive ? 'Đổi từ khóa hoặc chọn bộ lọc khác.' : mode === 'garments'
              ? garmentTotal === 0 ? 'Chụp hoặc chọn ảnh outfit ở trên để tách đồ vào tủ.' : 'Thử chọn bộ lọc khác.'
              : outfitTotal === 0 ? 'Tạo outfit trong mục Thử đồ AI.' : 'Thử chọn bộ lọc khác.'}
          </AppText>
        </Animated.View>}
        ListFooterComponent={isFetchingMore
          ? <View style={{ paddingVertical: spacing.lg }}><ActivityIndicator color={brand.primary as string}/></View>
          : undefined}
        renderItem={({ item: entry, index }) => <Animated.View entering={index < 12 ? FadeIn.duration(240).delay(index * 30) : FadeIn.duration(200)}>
          {entry.type === 'garment'
          ? <PressableScale
              accessibilityRole="button"
              accessibilityLabel={'Sửa ' + entry.item.name}
              onPress={() => garmentSheet.show(entry.item)}
              style={{ width: itemWidth, gap: spacing.xs, padding: spacing.sm, borderRadius: radius.xl, borderCurve: 'continuous', backgroundColor: colors.surface, boxShadow: '0 1px 3px rgba(20, 26, 60, 0.05)' }}>
              <Image
                source={protectedImageSource(entry.item.frontProcessedUrl || entry.item.frontOriginalUrl, session?.access_token, 320)}
                recyclingKey={entry.key}
                style={{ width: '100%', aspectRatio: 1, borderRadius: radius.lg, backgroundColor: colors.groupedBackground }}
                contentFit="contain"
                transition={200}
              />
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.xs, paddingHorizontal: spacing.xs, paddingBottom: spacing.xs }}>
                <View style={{ flex: 1, gap: 2 }}>
                  <AppText variant="headline" numberOfLines={1}>{entry.item.name}</AppText>
                  <AppText variant="caption" style={{ color: colors.secondaryLabel }}>{categoryNames[entry.item.category]}</AppText>
                </View>
                <AppIcon name="edit" size={18} color={colors.secondaryLabel}/>
              </View>
            </PressableScale>
          : <PressableScale
              accessibilityRole="button"
              accessibilityLabel="Sửa outfit"
              onPress={() => outfitSheet.show(entry.item)}
              style={{ width: itemWidth, gap: spacing.sm, padding: spacing.sm, borderRadius: radius.xl, borderCurve: 'continuous', backgroundColor: colors.surface, boxShadow: '0 1px 3px rgba(20, 26, 60, 0.05)' }}>
              <OutfitAngles compact front={entry.item.frontImageUrl} back={entry.item.backImageUrl}/>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.xs, paddingHorizontal: spacing.xs, paddingBottom: spacing.xs }}>
                <View style={{ flex: 1, gap: 2 }}>
                  <AppText variant="headline" numberOfLines={1}>{(entry.item.title ?? localTitles?.[entry.item.id]) || (entry.item.backImageUrl ? 'Bộ đồ hai góc' : 'Bộ đồ góc trước')}</AppText>
                  <AppText variant="caption" numberOfLines={1}>
                    {entry.item.garmentIds.length} món · {new Date(entry.item.createdAt).toLocaleDateString('vi-VN')}
                    {social.data ? ' · ' + visibilityLabel(policies.find((policy) => policy.outfitId === entry.item.id)?.visibility ?? social.data.me.defaultVisibility) : ''}
                  </AppText>
                </View>
                <AppIcon name="edit" size={18} color={colors.secondaryLabel}/>
              </View>
            </PressableScale>}
        </Animated.View>}
      />

      <ExtractConfirmSheet
        key={extractKind}
        kind={extractKind}
        asset={extractSheet.item}
        visible={extractSheet.visible}
        credits={credits.data}
        maxItems={Math.min(MAX_EXTRACT_ITEMS, remainingSlots)}
        onClose={extractSheet.hide}
        onClosed={extractSheet.clear}
        onConfirm={(asset, singleCategory) => {
          extractSheet.hide();
          setMessage(null);
          extract.mutate({ asset, baseTotal: garmentTotal, single: singleCategory ? { category: singleCategory } : null });
        }}
      />
      {garmentSheet.item && <GarmentEditor
        key={garmentSheet.item.id}
        garment={garmentSheet.item}
        setItems={garmentSheet.item.attributes?.setId
          ? garmentItems.filter((item) => item.id !== garmentSheet.item?.id && item.attributes?.setId === garmentSheet.item?.attributes?.setId)
          : []}
        onOpenGarment={(item) => garmentSheet.show(item)}
        visible={garmentSheet.visible}
        onClose={garmentSheet.hide}
        onClosed={garmentSheet.clear}
        onDone={setMessage}
      />}
      {outfitSheet.item && <OutfitEditor
        key={outfitSheet.item.id}
        outfit={outfitSheet.item}
        visible={outfitSheet.visible}
        title={outfitItems.find(item => item.id === outfitSheet.item?.id)?.title ?? outfitSheet.item.title ?? localTitles?.[outfitSheet.item.id] ?? ''}
        policy={policies.find((policy) => policy.outfitId === outfitSheet.item?.id)}
        social={social.data}
        onClose={outfitSheet.hide}
        onClosed={outfitSheet.clear}
        onDone={setMessage}
      />}
    </View>
  );
}

function visibilityLabel(value: OutfitVisibility) {
  return visibilityOptions.find((option) => option.value === value)?.label ?? 'Chỉ mình tôi';
}

function Chip({ label, active, onPress }: { label: string; active: boolean; onPress: () => void }) {
  const brand = useBrandColors();
  return <PressableScale
    accessibilityRole="button"
    accessibilityState={{ selected: active }}
    onPress={onPress}
    scaleTo={0.94}
    style={{ minHeight: 44, justifyContent: 'center', paddingHorizontal: spacing.md, paddingVertical: spacing.sm, borderRadius: radius.full, borderWidth: 1, borderColor: active ? brand.primary : colors.separator, backgroundColor: active ? brand.primary : colors.surface }}>
    {/* Độ đậm giữ nguyên khi đổi trạng thái để chip không đổi bề rộng (Android). */}
    <AppText selectable={false} variant="caption" style={{ color: active ? colors.onBrand : colors.label, fontWeight: '700' }}>{label}</AppText>
  </PressableScale>;
}

function ExtractConfirmSheet({ kind, asset, visible, credits, maxItems, onClose, onClosed, onConfirm }: {
  kind: ExtractKind;
  asset: ImagePicker.ImagePickerAsset | null;
  visible: boolean;
  credits: CreditStatus | undefined;
  maxItems: number;
  onClose: () => void;
  onClosed: () => void;
  onConfirm: (asset: ImagePicker.ImagePickerAsset, singleCategory: GarmentCategory | null) => void;
}) {
  const single = kind === 'single';
  // Loại đồ của món cần thêm (chỉ ở chế độ thêm 1 món).
  const [singleCategory, setSingleCategory] = useState<GarmentCategory>('tops');
  const noCredits = Boolean(credits && !credits.unlimited && (credits.remaining ?? 0) <= 0);
  const limit = Math.min(single ? 1 : maxItems, credits && !credits.unlimited ? credits.remaining ?? 0 : Number.MAX_SAFE_INTEGER);
  return <BottomSheet visible={visible} title={single ? 'Thêm món đồ từ ảnh này?' : 'Tách món đồ từ ảnh này?'} onClose={onClose} onClosed={onClosed}>
    {asset && <Image source={{ uri: asset.uri }} style={{ width: '100%', height: 260, borderRadius: radius.lg, backgroundColor: colors.surface }} contentFit="contain"/>}
    {single && <View style={{ gap: spacing.xs }}>
      <AppText variant="subhead" style={{ fontWeight: '700', color: colors.label }}>Món này là</AppText>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm }}>
        {categoryValues.map((value) => <Chip key={value} label={categoryNames[value]} active={singleCategory === value} onPress={() => setSingleCategory(value)}/>)}
      </View>
    </View>}
    <View style={{ gap: spacing.xs }}>
      <AppText variant="body">{single
        ? 'AI chỉ tách 1 món loại ' + categoryNames[singleCategory].toLowerCase() + ', bỏ qua các món khác trong ảnh.'
        : 'AI tự tách tối đa ' + Math.max(limit, 0) + ' món từ ảnh.'}</AppText>
      <AppText variant="subhead">{single ? 'Dùng một lượt tạo ảnh.' : 'Mỗi món dùng một lượt tạo ảnh.'}</AppText>
      <AppText variant="subhead" style={{ fontWeight: '700', color: colors.label }}>
        {credits === undefined ? 'Đang kiểm tra lượt còn lại…' : credits.unlimited ? 'Gói của bạn không giới hạn lượt.' : 'Bạn còn ' + (credits.remaining ?? 0) + ' lượt.'}
      </AppText>
    </View>
    {noCredits && <AppText variant="subhead" style={{ color: colors.destructive }}>Đã hết lượt tạo, hãy nâng gói.</AppText>}
    <AppButton title={single ? 'Thêm món này' : 'Tách đồ bằng AI'} icon="sparkles" disabled={!asset || noCredits || credits === undefined || limit <= 0} onPress={() => { if (asset) onConfirm(asset, single ? singleCategory : null); }}/>
    <AppButton title="Huỷ" variant="secondary" onPress={onClose}/>
  </BottomSheet>;
}

/** Tên tiếng Việt của phong cách AI nhận ra (thuộc tính món đồ). */
const STYLE_NAMES: Record<NonNullable<Garment['attributes']>['styles'][number], string> = {
  casual: 'Thường ngày',
  street: 'Đường phố',
  sport: 'Thể thao',
  office: 'Công sở',
  formal: 'Trang trọng',
  party: 'Dự tiệc',
  traditional: 'Truyền thống',
  cosplay: 'Hóa trang',
  loungewear: 'Mặc nhà',
};
const WARMTH_NAMES = ['', 'Rất mát', 'Mát', 'Vừa', 'Ấm', 'Rất ấm'];

function GarmentEditor({ garment, setItems, visible, onClose, onClosed, onDone, onOpenGarment }: {
  garment: Garment;
  /** Các món khác tách từ cùng một ảnh outfit (cùng bộ gốc). */
  setItems: Garment[];
  visible: boolean;
  onClose: () => void;
  onClosed: () => void;
  onDone: (message: string) => void;
  onOpenGarment: (garment: Garment) => void;
}) {
  const queryClient = useQueryClient();
  const { session } = useAuth();
  const [name, setName] = useState(garment.name);
  const [category, setCategory] = useState<GarmentCategory>(garment.category);
  const [viewing, setViewing] = useState<string | null>(null);
  const trimmed = name.trim();
  const changed = trimmed !== garment.name || category !== garment.category;
  const save = useMutation({
    mutationFn: () => apiRequest<Garment>('/api/garments/' + encodeURIComponent(garment.id), {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: trimmed, category }),
    }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['garments'] });
      onDone('Đã lưu thay đổi cho món đồ.');
      onClose();
    },
  });
  const remove = useMutation({
    mutationFn: () => apiRequest<void>('/api/garments/' + encodeURIComponent(garment.id), { method: 'DELETE' }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['garments'] });
      onDone('Đã xoá món đồ.');
      onClose();
    },
  });
  const busy = save.isPending || remove.isPending;
  const error = save.error ?? remove.error;
  return <BottomSheet visible={visible} title="Sửa món đồ" onClose={onClose} onClosed={onClosed} dismissable={!busy}>
    <ImageViewerModal uri={viewing} title={garment.name} onClose={() => setViewing(null)}/>
    <Pressable accessibilityRole="imagebutton" accessibilityLabel="Xem ảnh toàn màn hình" onPress={() => setViewing(garment.frontProcessedUrl || garment.frontOriginalUrl)}>
      <Image source={protectedImageSource(garment.frontProcessedUrl || garment.frontOriginalUrl, session?.access_token, 320)} style={{ width: '100%', height: 220, borderRadius: radius.lg, backgroundColor: colors.surface }} contentFit="contain"/>
    </Pressable>
    <View style={{ gap: spacing.xs }}>
      <AppText variant="caption">Tên món đồ</AppText>
      <TextInput
        value={name}
        onChangeText={setName}
        maxLength={80}
        placeholder="Ví dụ: Áo sơ mi trắng"
        placeholderTextColor={colors.secondaryLabel}
        returnKeyType="done"
        style={{ minHeight: 48, paddingHorizontal: spacing.md, borderRadius: radius.md, borderWidth: 1, borderColor: colors.separator, backgroundColor: colors.surface, color: colors.label, fontSize: 16 }}
      />
    </View>
    <View style={{ gap: spacing.xs }}>
      <AppText variant="caption">Loại đồ</AppText>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm }}>
        {categoryValues.map((value) => <Chip key={value} label={categoryNames[value]} active={category === value} onPress={() => setCategory(value)}/>)}
      </View>
    </View>
    {/* Thuộc tính AI đọc từ ảnh: chỉ để xem, bộ máy gợi ý dùng để phối đúng phong cách. */}
    {garment.attributes && garment.attributes.source !== 'inferred' && <View style={{ gap: spacing.xs }}>
      <AppText variant="caption">AI nhận ra</AppText>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs }}>
        {[...garment.attributes.styles.map((style) => STYLE_NAMES[style]), WARMTH_NAMES[garment.attributes.warmth]].filter(Boolean).map((label) => <View
          key={label}
          style={{ paddingHorizontal: spacing.sm, paddingVertical: 4, borderRadius: radius.full, backgroundColor: colors.groupedBackground }}>
          <AppText variant="caption" style={{ color: colors.label, fontWeight: '600' }}>{label}</AppText>
        </View>)}
      </View>
    </View>}
    {setItems.length > 0 && <View style={{ gap: spacing.xs }}>
      <AppText variant="caption">Cùng bộ gốc ({setItems.length + 1} món), gợi ý sẽ ưu tiên mặc lại nguyên bộ</AppText>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: spacing.sm }}>
        {setItems.map((item) => <PressableScale
          key={item.id}
          accessibilityRole="button"
          accessibilityLabel={'Mở ' + item.name}
          disabled={busy}
          onPress={() => onOpenGarment(item)}
          style={{ width: 72, gap: 4 }}>
          <Image source={protectedImageSource(item.frontProcessedUrl || item.frontOriginalUrl, session?.access_token, 160)} style={{ width: 72, height: 72, borderRadius: radius.md, backgroundColor: colors.surface }} contentFit="contain"/>
          <AppText variant="caption" numberOfLines={1} style={{ color: colors.label }}>{item.name}</AppText>
        </PressableScale>)}
      </ScrollView>
    </View>}
    {error && <Notice tone="error" text={error instanceof Error ? error.message : 'Không thể cập nhật món đồ.'}/>}
    <AppButton title="Lưu thay đổi" loading={save.isPending} disabled={!changed || !trimmed || busy} onPress={() => save.mutate()}/>
    <Pressable
      accessibilityRole="button"
      disabled={busy}
      onPress={() => Alert.alert('Xoá món đồ?', 'Món đồ sẽ bị xoá khỏi tủ.', [
        { text: 'Huỷ', style: 'cancel' },
        { text: 'Xoá', style: 'destructive', onPress: () => remove.mutate() },
      ])}
      style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: spacing.xs, minHeight: 44 }}>
      {remove.isPending ? <ActivityIndicator color={colors.destructive}/> : <AppIcon name="trash" size={18} color={colors.destructive}/>}
      <AppText variant="headline" style={{ color: colors.destructive }}>Xoá món đồ</AppText>
    </Pressable>
  </BottomSheet>;
}

function OutfitEditor({ outfit, visible, title: initialTitle, policy, social, onClose, onClosed, onDone }: {
  outfit: SavedOutfit;
  visible: boolean;
  onClosed: () => void;
  title: string;
  policy: OutfitPolicy | undefined;
  social: SocialSnapshot | undefined;
  onClose: () => void;
  onDone: (message: string) => void;
}) {
  const queryClient = useQueryClient();
  const { height: windowHeight } = useWindowDimensions();
  const groups = social?.groups ?? [];
  const initialVisibility: OutfitVisibility = policy?.visibility ?? social?.me.defaultVisibility ?? 'private';
  const [title, setTitle] = useState(initialTitle);
  const [originalTitle] = useState(initialTitle);
  const [visibility, setVisibility] = useState<OutfitVisibility>(initialVisibility);
  const [groupIds, setGroupIds] = useState<string[]>(policy?.groupIds ?? []);
  const [viewing, setViewing] = useState<string | null>(null);
  const policyChanged = Boolean(social) && (visibility !== initialVisibility || groupIds.slice().sort().join(',') !== (policy?.groupIds ?? []).slice().sort().join(','));
  const titleChanged = title.trim() !== originalTitle.trim();
  const changed = titleChanged || policyChanged;
  const needsGroup = visibility === 'groups' && groupIds.length === 0;

  const save = useMutation({
    mutationFn: async () => {
      if (policyChanged) {
        const snapshot = await apiRequest<SocialSnapshot>('/api/social/outfit-policy', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ outfitId: outfit.id, visibility, groupIds: visibility === 'groups' ? groupIds : [] }),
        });
        queryClient.setQueryData(['social'], snapshot);
      }
      if (titleChanged) {
        await apiRequest('/api/generations/outfits/' + encodeURIComponent(outfit.id) + '/title', {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ title: title.trim() }),
        });
        await removeOutfitTitle(outfit.id);
      }
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['saved-outfits'] });
      onDone('Đã lưu thay đổi cho outfit.');
      onClose();
    },
  });
  const remove = useMutation({
    mutationFn: () => apiRequest<{ deleted: boolean }>('/api/generations/outfits/' + encodeURIComponent(outfit.id), { method: 'DELETE' }),
    onSuccess: async () => {
      await removeOutfitTitle(outfit.id);
      void queryClient.invalidateQueries({ queryKey: ['saved-outfits'] });
      onDone('Đã xoá outfit.');
      onClose();
    },
  });
  const busy = save.isPending || remove.isPending;
  const error = save.error ?? remove.error;

  return <BottomSheet visible={visible} title="Sửa outfit" onClose={onClose} onClosed={onClosed} dismissable={!busy}>
    <ImageViewerModal uri={viewing} title="Outfit" onClose={() => setViewing(null)}/>
    <View style={{ width: '100%', alignItems: 'center', justifyContent: 'center', paddingVertical: spacing.xs }}>
      <OutfitAngles front={outfit.frontImageUrl} back={outfit.backImageUrl} maxHeight={Math.round(windowHeight * 0.45)} onPressImage={(uri) => setViewing(uri)}/>
    </View>
    <View style={{ gap: spacing.xs }}>
      <AppText variant="caption">Tên bộ đồ</AppText>
      <TextInput
        value={title}
        onChangeText={setTitle}
        maxLength={60}
        placeholder={outfit.backImageUrl ? 'Outfit hai góc' : 'Outfit góc trước'}
        placeholderTextColor={colors.secondaryLabel}
        returnKeyType="done"
        style={{ minHeight: 48, paddingHorizontal: spacing.md, borderRadius: radius.md, borderWidth: 1, borderColor: colors.separator, backgroundColor: colors.surface, color: colors.label, fontSize: 16 }}
      />
    </View>
    {social
      ? <View style={{ gap: spacing.xs }}>
          <AppText variant="caption">Ai được xem outfit này</AppText>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm }}>
            {visibilityOptions.filter((option) => option.value !== 'groups' || groups.length > 0).map((option) => <Chip key={option.value} label={option.label} active={visibility === option.value} onPress={() => setVisibility(option.value)}/>)}
          </View>
          {visibility === 'groups' && <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm, marginTop: spacing.xs }}>
            {groups.map((group) => <Chip key={group.id} label={group.name} active={groupIds.includes(group.id)} onPress={() => setGroupIds((current) => current.includes(group.id) ? current.filter((id) => id !== group.id) : [...current, group.id])}/>)}
          </View>}
          {needsGroup && <AppText variant="caption" style={{ color: colors.destructive }}>Chọn ít nhất một nhóm.</AppText>}
        </View>
      : <AppText variant="caption">Chưa tải được quyền xem outfit này.</AppText>}
    {error && <Notice tone="error" text={error instanceof Error ? error.message : 'Không thể cập nhật outfit.'}/>}
    <AppButton title="Lưu thay đổi" loading={save.isPending} disabled={!changed || needsGroup || busy} onPress={() => save.mutate()}/>
    <Pressable
      accessibilityRole="button"
      disabled={busy}
      onPress={() => Alert.alert('Xoá outfit?', 'Outfit sẽ bị xoá khỏi danh sách.', [
        { text: 'Huỷ', style: 'cancel' },
        { text: 'Xoá', style: 'destructive', onPress: () => remove.mutate() },
      ])}
      style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: spacing.xs, minHeight: 44 }}>
      {remove.isPending ? <ActivityIndicator color={colors.destructive}/> : <AppIcon name="trash" size={18} color={colors.destructive}/>}
      <AppText variant="headline" style={{ color: colors.destructive }}>Xoá outfit</AppText>
    </Pressable>
  </BottomSheet>;
}

function InsightTeaser({ icon, title, text, onPress }: { icon: 'sparkles' | 'people'; title: string; text?: string; onPress: () => void }) {
  const brand = useBrandColors();
  return <PressableScale accessibilityRole="button" accessibilityLabel={title} onPress={onPress} scaleTo={0.98}
    style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.md, minHeight: 44, padding: spacing.md, borderRadius: radius.lg, borderCurve: 'continuous', backgroundColor: colors.groupedBackground }}>
    <View style={{ width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.surface }}>
      <AppIcon name={icon} size={20} color={brand.primary}/>
    </View>
    <View style={{ flex: 1, gap: 2 }}>
      <AppText variant="headline" style={{ fontSize: 15 }}>{title}</AppText>
      {text ? <AppText variant="caption">{text}</AppText> : null}
    </View>
    <AppIcon name="chevronRight" size={18} color={brand.primary}/>
  </PressableScale>;
}
