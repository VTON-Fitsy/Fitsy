import type { GarmentCategory } from '../../types/fitting-room'
import { SAMPLE_CLOSET_ITEMS, SAMPLE_CLOSET_LOOK_IDS, SAMPLE_CLOSET_LOOKS, SAMPLE_CLOSET_PACKS, SAMPLE_LOOK_COLLECTIONS } from './catalog.generated'
import type { SampleClosetItem } from './types'

export { SAMPLE_CLOSET_ITEMS, SAMPLE_CLOSET_LOOK_IDS, SAMPLE_CLOSET_PACKS, SAMPLE_LOOK_COLLECTIONS }
export type { SampleClosetItem, SampleClosetPack, SampleLookCollection } from './types'
export type SampleLookId = (typeof SAMPLE_CLOSET_LOOK_IDS)[number]

type Language = 'vi' | 'en'

/** Đường dẫn ảnh (tương đối với gốc web/máy chủ). Ảnh nằm trong public/sample-closet. */
export const sampleItemImagePath = (item: Pick<SampleClosetItem, 'id'>) => `/sample-closet/items/${item.id}.webp`
export const sampleLookImagePath = (id: string) => `/sample-closet/looks/${id}.webp`

export const isSampleLookId = (value: unknown): value is SampleLookId =>
  typeof value === 'string' && (SAMPLE_CLOSET_LOOK_IDS as readonly string[]).includes(value)

const CATEGORY_NAMES: Record<GarmentCategory, Record<Language, string>> = {
  tops: { vi: 'Áo', en: 'Top' },
  outerwear: { vi: 'Áo khoác', en: 'Jacket' },
  bottoms: { vi: 'Quần/váy', en: 'Bottoms' },
  onepiece: { vi: 'Đầm', en: 'Dress' },
  shoes: { vi: 'Giày', en: 'Shoes' },
  accessories: { vi: 'Phụ kiện', en: 'Accessory' },
}

export const samplePackLabel = (packId: string, language: Language) =>
  SAMPLE_CLOSET_PACKS.find((pack) => pack.id === packId)?.label[language] ?? packId

/** Tên món khi thêm vào tủ, đủ hai ngôn ngữ (máy chủ giữ cặp tên này). Vd. "Áo khoác Coquette 3". */
export const sampleItemNames = (item: SampleClosetItem): Record<Language, string> => {
  const index = Number(item.id.match(/-(\d+)$/)?.[1] ?? 0)
  const name = (language: Language) => {
    const pack = item.pack === 'basic' || item.pack === 'shared' ? '' : ' ' + samplePackLabel(item.pack, language)
    return `${CATEGORY_NAMES[item.category][language]}${pack} ${index}`.slice(0, 80)
  }
  return { vi: name('vi'), en: name('en') }
}

export const sampleItemsOfPack = (packId: string) => SAMPLE_CLOSET_ITEMS.filter((item) => item.pack === packId)

/** Giá trị lọc nhóm "Tất cả" của Bộ phối sẵn. */
export const ALL_LOOK_COLLECTIONS = 'all'

export const sampleLooksOf = (collectionId: string): string[] =>
  SAMPLE_CLOSET_LOOKS.filter((look) => collectionId === ALL_LOOK_COLLECTIONS || look.collection === collectionId).map((look) => look.id)

/** Tên hiển thị của bộ phối sẵn theo nhóm và thứ tự trong nhóm, vd. "Thu Đông 4". */
export const sampleLookName = (id: string, language: Language) => {
  const look = SAMPLE_CLOSET_LOOKS.find((entry) => entry.id === id)
  if (!look) return id
  const collection = SAMPLE_LOOK_COLLECTIONS.find((entry) => entry.id === look.collection)
  const index = sampleLooksOf(look.collection).indexOf(id) + 1
  return `${collection?.label[language] ?? look.collection} ${index}`
}
