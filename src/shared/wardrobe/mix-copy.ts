import type { MixMode } from '../../../server/starter/creative-score'
import type { WardrobeLanguage } from './ui-language'

export const defaultMixMode = 'balanced' satisfies MixMode

const vi = {
  locale: 'Ngôn ngữ Tủ đồ',
  title: 'Phối đồ', preview: 'Thử phối đồ mẫu', board: 'Bộ đang phối',
  touchHint: 'Chạm chọn món hoặc giữ rồi kéo vào khung phối.',
  clickHint: 'Chọn một nhóm rồi chọn món.',
  keep: 'Giữ', unlock: 'Bỏ giữ', remove: 'Bỏ món',
  suggest: 'Gợi ý bộ khác', noAlternative: 'Chưa có cách phối khác. Hãy bỏ giữ món hoặc chọn thêm món.',
  modeLabel: 'Cách gợi ý',
  modes: { safe: 'Cổ điển', balanced: 'Cân bằng', creative: 'Phá cách' } satisfies Record<MixMode, string>,
  slots: { top: 'Áo', bottom: 'Quần hoặc váy', outerwear: 'Áo khoác', shoes: 'Giày', accessory: 'Phụ kiện' },
  harmony: 'Độ hài hòa', novelty: 'Độ mới so với bộ trước', repetition: 'Điểm trừ do lặp', score: 'Điểm phối',
  comparison: 'So sánh hai bộ phối', before: 'Bộ A', after: 'Bộ B',
  restore: 'Dùng lại bộ A', restored: 'Đã chọn lại bộ A.',
  retry: 'Tải lại điểm phối', unavailable: 'Chưa tính được điểm phối.',
}

export const wardrobeMixCopy = {
  vi,
  en: {
    locale: 'Wardrobe language',
    title: 'Mix outfits', preview: 'Style the sample wardrobe', board: 'Current outfit',
    touchHint: 'Tap a piece to select it, or press and hold to drag it to the outfit board.',
    clickHint: 'Choose a category, then select a piece.',
    keep: 'Keep', unlock: 'Unlock', remove: 'Remove piece',
    suggest: 'Suggest another outfit', noAlternative: 'No other outfit is available. Unlock a piece or choose more pieces.',
    modeLabel: 'Suggestion style',
    modes: { safe: 'Classic', balanced: 'Balanced', creative: 'Creative' },
    slots: { top: 'Top', bottom: 'Trousers or skirt', outerwear: 'Outerwear', shoes: 'Shoes', accessory: 'Accessories' },
    harmony: 'Harmony', novelty: 'Change from the previous outfit', repetition: 'Repeat penalty', score: 'Outfit score',
    comparison: 'Compare two outfits', before: 'Outfit A', after: 'Outfit B',
    restore: 'Use outfit A again', restored: 'Outfit A selected.',
    retry: 'Reload outfit score', unavailable: 'The outfit score is unavailable.',
  },
} satisfies Record<WardrobeLanguage, typeof vi>

const itemNames: Record<string, { en: string }> = {
  'starter-white-tee': { en: 'White T-shirt' },
  'starter-black-tee': { en: 'Oversized black T-shirt' },
  'starter-white-shirt': { en: 'White button-up shirt' },
  'starter-beige-polo': { en: 'Beige polo shirt' },
  'starter-grey-hoodie': { en: 'Heather grey hoodie' },
  'starter-blue-jeans': { en: 'Blue straight-leg jeans' },
  'starter-black-trousers': { en: 'Black straight-leg trousers' },
  'starter-khaki-shorts': { en: 'Cream chino shorts' },
  'starter-pleated-skirt': { en: 'Grey pleated skirt' },
  'starter-denim-jacket': { en: 'Dark blue denim jacket' },
  'starter-black-blazer': { en: 'Black blazer' },
  'starter-cream-cardigan': { en: 'Cream knit cardigan' },
  'starter-white-sneakers': { en: 'White sneakers' },
  'starter-black-loafers': { en: 'Black leather loafers' },
  'starter-canvas-tote': { en: 'Cream canvas tote' },
}

export function starterPieceName(item: { id: string; name: string }, language: WardrobeLanguage): string {
  if (language === 'vi') return item.name
  return itemNames[item.id]?.[language] ?? item.name
}

export function wardrobeScoreFormat(language: WardrobeLanguage) {
  const formatter = new Intl.NumberFormat(language, { minimumFractionDigits: 2, maximumFractionDigits: 2 })
  return (score: number | string) => formatter.format(typeof score === 'number' ? score : Number(score.replace(',', '.')))
}
