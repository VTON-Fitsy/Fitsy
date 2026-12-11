import { sanitizeGarmentAttributes } from '../garments/garment-attributes.js'
import type { GarmentRecord } from '../garments/garment.js'

type SampleSeed = [id: string, name: string, category: GarmentRecord['category'], originalKey: string, processedKey: string, attributes: Record<string, unknown>]

const SEEDS: SampleSeed[] = [
  ['sample-top-1', 'Áo sơ mi trắng dài tay', 'tops', 'e537dacb-f5e1-41f7-b47a-f6914c757641.png', 'ddc623c6-3b42-488f-8f37-e0a328a82b5d.png',
    { subType: 'shirt', styles: ['office', 'casual'], formality: 3, warmth: 2, colors: ['white'], fit: 'regular', length: 'regular', material: 'cotton' }],
  ['sample-top-2', 'Áo thun cổ tròn trắng basic', 'tops', 'd2e16d2a-8cec-4e6b-baad-13d4041ead8e.png', '03e2d814-28da-40b6-8423-7d562beec36c.png',
    { subType: 't_shirt', styles: ['casual', 'street'], formality: 2, warmth: 1, colors: ['white'], fit: 'regular', length: 'regular', material: 'cotton' }],
  ['sample-top-3', 'Áo croptop hai dây đen', 'tops', '79201619-40c4-4732-8f9b-b80870e6cf24.png', '7bc9abf0-77dc-4a41-9379-1bdd21fe28ca.png',
    { subType: 'tank_top', styles: ['casual', 'party'], formality: 2, warmth: 1, colors: ['black'], fit: 'tight', length: 'crop', material: 'knit' }],
  ['sample-bot-1', 'Quần tây dáng suông đen', 'bottoms', 'acef76d8-f2d6-4e56-8d00-2b0da301ec89.png', 'd7045101-a06f-487a-8b22-962881d9432e.png',
    { subType: 'trousers', styles: ['office', 'formal'], formality: 3, warmth: 2, colors: ['black'], fit: 'loose', length: 'regular', material: 'synthetic' }],
  ['sample-bot-2', 'Quần short phồng trắng', 'bottoms', '0bda1bee-3609-445f-b872-3711815d9f1c.png', '13bc8440-cf3f-43ba-9730-5eb83d05b6af.png',
    { subType: 'shorts', styles: ['casual'], formality: 2, warmth: 1, colors: ['white'], fit: 'loose', length: 'crop', material: 'cotton' }],
  ['sample-bot-3', 'Chân váy chữ A màu đen', 'bottoms', 'c9799f85-a035-46d4-9393-8c85f6a5d8ad.png', 'e67a087a-6ed6-47a5-9b21-2e9ce6282e1e.png',
    { subType: 'skirt', styles: ['casual', 'office', 'party'], formality: 3, warmth: 2, colors: ['black'], fit: 'regular', length: 'regular', material: 'synthetic' }],
  ['sample-outer-1', 'Áo sơ mi caro khoác ngoài', 'outerwear', '79abbe5a-320a-41df-a9e7-bf26455d72eb.png', '94458bf1-529e-422d-9638-73eed94a1eae.png',
    { subType: 'shirt', styles: ['casual', 'street'], formality: 2, warmth: 2, colors: ['red', 'black'], pattern: 'checked', patternScale: 'large', fit: 'loose', length: 'regular', material: 'cotton' }],
  ['sample-shoe-1', 'Giày sneaker trắng', 'shoes', 'b2977491-ce70-4ad7-a579-395777bbfa2f.png', 'b2977491-ce70-4ad7-a579-395777bbfa2f.png',
    { subType: 'sneakers', styles: ['casual', 'street', 'sport'], formality: 2, warmth: 2, colors: ['white'], material: 'leather' }],
  ['sample-shoe-2', 'Giày loafer da màu nâu', 'shoes', '583d340d-f3d2-4183-8a3b-97ff2df11cc3.png', 'd9f45326-f49a-4b45-9f51-608a6f06af83.png',
    { subType: 'loafers', styles: ['office', 'casual'], formality: 3, warmth: 2, colors: ['brown'], material: 'leather' }],
  ['sample-acc-1', 'Kính râm thời trang', 'accessories', '49a8773f-9a9b-4da8-b45f-50b7c06f92ad.png', '7f97797f-b712-4e9e-8e6d-f1e63f68b349.png',
    { subType: 'sunglasses', styles: ['casual', 'street'], formality: 2, warmth: 1, colors: ['black'] }],
]

/**
 * Tủ đồ mẫu để thử gợi ý khi tủ của người dùng còn trống. Cùng ảnh với bản client cũ, kèm thuộc tính
 * phiên bản 2 điền tay để bộ luật chấm được.
 */
export const SAMPLE_GARMENT_RECORDS: GarmentRecord[] = SEEDS.map(([id, name, category, originalKey, processedKey, attributes]) => ({
  id,
  userId: 'sample',
  name,
  category,
  frontOriginalKey: originalKey,
  frontProcessedKey: processedKey,
  backOriginalKey: null,
  backProcessedKey: null,
  createdAt: '2026-01-01T00:00:00Z',
  attributes: sanitizeGarmentAttributes(attributes, category, 'user'),
}))

const SAMPLE_IMAGE_KEYS = new Set(SAMPLE_GARMENT_RECORDS.flatMap((record) => [record.frontOriginalKey, record.frontProcessedKey]))

/** Ảnh của tủ đồ mẫu: ai đăng nhập cũng xem được (dùng cho chế độ "Thử bằng tủ đồ mẫu"). */
export const isSampleImageKey = (key: string) => SAMPLE_IMAGE_KEYS.has(key)
