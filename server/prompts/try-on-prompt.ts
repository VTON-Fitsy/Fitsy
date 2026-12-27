import type { GarmentAttributes } from '../garments/garment-attributes.js'
import type { GarmentPromptInfo, TryOnAngle } from '../providers/image-provider.js'

const angleDescriptions: Record<TryOnAngle, string> = {
  front: 'front view facing the camera',
  back: 'direct back view, seen from behind, facing away from the camera',
}

// Gạch nối tính là một phần của từ để "tie-dye", "cap-sleeve" không bị hiểu là cà vạt, mũ.
function hasWholeWord(text: string, word: string): boolean {
  return new RegExp(`(?<![\\p{L}\\p{N}-])${word}(?:e?s)?(?![\\p{L}\\p{N}-])`, 'u').test(text)
}

const HEADWEAR_WORDS = ['mũ', 'nón', 'hat', 'cap', 'beanie', 'beret', 'helmet', 'fedora']
const NON_HEADWEAR_CATEGORIES = new Set(['tops', 'outerwear', 'onepiece', 'bottoms', 'shoes', 'outfit_set'])

function isHeadwear({ name, category, details }: GarmentPromptInfo): boolean {
  if (NON_HEADWEAR_CATEGORIES.has(category)) return false
  const lower = name.normalize('NFC').toLowerCase()
  return HEADWEAR_WORDS.some((word) => hasWholeWord(lower, word)) || /^hat(;|$)/.test(details ?? '')
}

/**
 * Category is intentionally used ONLY as a coarse anatomical placement hint.
 * The reference image + item name remain the source of truth for what the item is
 * and what it looks like.
 */
function getPlacementHint(name: string, category: string): string {
  if (category === 'outfit_set') {
    // Ảnh "Bộ phối sẵn": nhiều món chụp chung trong một ảnh.
    return 'the whole body: this one reference shows a full outfit; dress the person in every piece it shows (tops, outerwear, bottoms, footwear, accessories), each in its natural place, replacing their own outfit; small pieces such as a bow or clip go in the hair, earrings on the ears, never in a hand'
  }
  const lower = name.normalize('NFC').toLowerCase()
  const has = (word: string) => hasWholeWord(lower, word)

  // Name-specific placement is useful for accessories because many of them may
  // share one broad "accessories" category.
  if (
    has('nịt đùi') ||
    has('đai đùi') ||
    has('thigh garter') ||
    has('thigh strap') ||
    has('leg garter')
  ) {
    return 'upper thigh; keep the exact left/right side shown or implied by the reference'
  }

  if (
    has('thắt lưng') ||
    has('dây lưng') ||
    has('waist belt') ||
    lower === 'belt'
  ) {
    return 'waist / waistband'
  }

  if (
    has('đồng hồ') ||
    has('watch') ||
    has('wristwatch') ||
    has('smartwatch') ||
    has('vòng tay') ||
    has('bracelet')
  ) {
    return 'wrist / arm'
  }

  if (
    has('kẹp tóc') ||
    has('cài tóc') ||
    has('nơ tóc') ||
    has('buộc tóc') ||
    has('hair clip') ||
    has('hair bow') ||
    has('hairpin') ||
    has('barrette') ||
    has('scrunchie') ||
    has('headband')
  ) {
    return 'hair, worn in the hair (never held in a hand)'
  }

  if (
    has('trâm cài') ||
    has('ghim cài') ||
    has('brooch')
  ) {
    return 'chest / lapel, pinned on the clothing'
  }

  // Xét mũ trước kính: "mũ bảo hiểm có kính" là đồ đội đầu.
  if (HEADWEAR_WORDS.some(has)) {
    return 'head'
  }

  if (
    has('kính') ||
    has('glasses') ||
    has('eyeglasses') ||
    has('sunglasses') ||
    has('goggle')
  ) {
    return 'face / eyes'
  }

  if (
    has('vòng cổ') ||
    has('dây chuyền') ||
    has('necklace')
  ) {
    return 'neck / collarbone'
  }

  if (
    has('hoa tai') ||
    has('khuyên tai') ||
    has('earring')
  ) {
    return 'ears'
  }

  if (has('nhẫn') || has('ring')) {
    return 'fingers'
  }

  if (
    has('túi') ||
    has('bag') ||
    has('handbag') ||
    has('purse') ||
    has('tote') ||
    has('clutch') ||
    has('balo') ||
    has('backpack')
  ) {
    if (has('balo') || has('backpack')) {
      return 'back / shoulders'
    }

    if (has('chéo') || has('crossbody')) {
      return 'across the torso'
    }

    if (
      has('cầm tay') ||
      has('clutch') ||
      has('xách')
    ) {
      return 'hand / forearm'
    }

    return 'hand, forearm, shoulder, or torso according to the item reference and item name'
  }

  if (
    has('khăn') ||
    has('scarf') ||
    has('scarves') ||
    has('headscarf') ||
    has('bandana') ||
    has('cà vạt') ||
    has('necktie') ||
    has('bowtie') ||
    has('bow-tie') ||
    has('tie')
  ) {
    return 'neck / collar area'
  }

  if (
    has('tất') ||
    has('vớ') ||
    has('sock')
  ) {
    return 'both feet / ankles, worn as a matching left-and-right pair'
  }

  // Coarse category fallback. This does NOT define the item's visual identity.
  if (category === 'tops') {
    return 'upper body / torso'
  }

  if (category === 'outerwear') {
    return 'over the upper body'
  }

  if (category === 'onepiece') {
    // Đồ một mảnh (váy liền, jumpsuit, kimono, áo dài) thay cả áo lẫn quần đang mặc.
    return 'whole body from shoulders to legs as ONE continuous garment, replacing both the current top and bottom'
  }

  if (category === 'bottoms') {
    return 'lower body'
  }

  if (category === 'shoes') {
    // "shoes" here only means foot placement. It must NOT force sandals,
    // slippers, boots, heels, sneakers, etc. to become generic shoes.
    // Product photos often show a single shoe; the person still wears a pair.
    return 'both feet, worn as one matching left-and-right pair (even if the reference shows only one shoe)'
  }

  return 'infer the natural anatomical position from the reference image and item name'
}

type TryOnPromptInput = {
  angle: TryOnAngle
  garmentCount: number
  hasReferenceImage: boolean
  garments?: GarmentPromptInfo[]
  preservePose?: boolean
  /**
   * Góc sau có ảnh góc trước: ảnh gốc của người dùng được gửi thêm ở CUỐI danh sách ảnh
   * (chỉ để giữ nhận dạng). false/thiếu: ảnh 1 là ảnh góc trước và không có ảnh gốc.
   */
  hasOriginalPersonImage?: boolean
}

/**
 * Mô tả ngắn (tiếng Anh) từ thuộc tính AI đã đọc của món, để model tạo ảnh hiểu đúng món ngay cả khi
 * ảnh tham chiếu nhỏ hoặc mờ. Thuộc tính chỉ suy từ loại ('inferred') không đáng tin nên bỏ qua.
 */
export function describeGarmentAttributes(attributes: GarmentAttributes | null | undefined): string | undefined {
  if (!attributes || attributes.source === 'inferred') return undefined
  const parts: string[] = []
  if (attributes.subType && attributes.subType !== 'other') parts.push(attributes.subType.replace(/_/g, ' '))
  if (attributes.colors.length) parts.push(`colors ${attributes.colors.join(', ')}`)
  if (attributes.pattern && attributes.pattern !== 'solid') parts.push(`${attributes.pattern} pattern`)
  if (attributes.material && attributes.material !== 'other') parts.push(attributes.material)
  if (attributes.length) parts.push(`${attributes.length} length`)
  if (attributes.fit) parts.push(`${attributes.fit} fit`)
  return parts.length ? parts.join('; ') : undefined
}

const lines = (...parts: Array<string | false | undefined>): string => parts.filter(Boolean).join('\n')

/** Danh sách ảnh đầu vào theo đúng thứ tự provider gửi, để model biết ảnh nào là gì. */
function buildImageMap(garmentCount: number, backWithFront: boolean, hasReferenceImage: boolean, hasOriginalPersonImage: boolean): string {
  const items = garmentCount === 1
    ? '- Image 2: Garment Reference 1.'
    : `- Images 2 to ${garmentCount + 1}: Garment References 1 to ${garmentCount}, in the order listed under ITEMS.`
  const last = `- Image ${garmentCount + 2} (last):`
  if (backWithFront) {
    return lines(
      'INPUT IMAGES (in order):',
      '- Image 1: the previously generated FRONT view of this person already wearing the items.',
      items,
      hasOriginalPersonImage && `${last} the original photo of the person, for identity only; ignore its clothes, pose and background.`,
    )
  }
  return lines(
    'INPUT IMAGES (in order):',
    '- Image 1: the person.',
    items,
    hasReferenceImage && `${last} a previously generated front view, for continuity of pose, fit and lighting only.`,
  )
}

const CLOTHING_CATEGORIES = new Set(['tops', 'outerwear', 'onepiece', 'bottoms', 'shoes'])

/** Chỉ gửi luật của loại món đang có: prompt càng dài và lặp thì model càng dễ bỏ sót luật. */
function itemTraits(garments: GarmentPromptInfo[]) {
  return {
    footwear: garments.some((g) => g.category === 'outfit_set' || getPlacementHint(g.name, g.category).startsWith('both feet')),
    accessory: garments.some((g) => !CLOTHING_CATEGORIES.has(g.category)),
    headwear: garments.some(isHeadwear),
    shopPhoto: garments.some((g) => g.shopPhoto),
  }
}

type ItemTraits = ReturnType<typeof itemTraits>

/** Đặt ngay sau danh sách ảnh: nằm giữa prompt dài thì model hay bỏ qua và vẽ ra khuôn mặt na ná. */
function buildFaceSection(traits: ItemTraits): string {
  return lines(
    'FACE & IDENTITY (most important):',
    '- This is an edit of the photo in Image 1, not a new portrait: carry the head over as it is and change only the clothes, the body where needed, and the background. The result must be the same person, not a look-alike.',
    '- Keep the exact shape, size and spacing of every feature: face outline and jaw, eyes and eyelids and how open they are, eyebrows, nose length and width, lip shape and mouth width, ears, marks, age and expression.',
    '- Keep the natural skin tone and lip color of Image 1: not paler, pinker, redder, sharper or with added makeup.',
    '- Keep the same hair color, length, texture, parting and fringe, and the same body shape and proportions. Do not beautify, slim or smooth the person.',
    '- Take the face only from Image 1, never from a model shown in an item photo.',
    traits.accessory && '- Items worn on the head or neck may cover part of the face or hair; everything they do not cover stays identical to Image 1.',
    // Ảnh mũ thường chụp chính diện, không có đầu: model hay xoay đầu và vẽ lại mặt cho khớp với mũ.
    traits.headwear && `- Headwear: rotate, tilt and scale it to fit the person's head, sitting above the eyebrows; never turn or reshape the head to match the reference. A chin strap passes under the chin without hiding the jaw, and attached goggles or a visor stay up on the headwear.`,
  )
}

/**
 * Có vật thể trong ảnh gốc thì luôn về dáng mặc định, kể cả khi bật giữ dáng. Đầu vẫn giữ góc của ảnh gốc:
 * bắt nhìn thẳng thì model phải bịa phần mặt không thấy và vẽ ra người khác.
 * Giữ dáng thì giữ cả cỡ người và chỗ cắt của ảnh gốc: bắt "toàn thân" với ảnh chỉ chụp tới đùi buộc
 * model vẽ lại cả người, làm đầu to, chân ngắn.
 */
function buildPoseSection(angle: TryOnAngle, preservePose: boolean, traits: ItemTraits): string {
  const front = angle === 'front'
  const otherwise = !preservePose
    ? `a natural, stylish fashion pose${front ? '' : ' seen from behind'}`
    : front
      ? 'keep the exact pose of Image 1, including head tilt, gaze, legs, arms and fingers'
      : 'keep the pose of Image 1, seen from behind and not mirrored'
  return lines(
    'POSE & FRAMING:',
    `- View: ${front && preservePose ? 'the same camera angle as Image 1' : angleDescriptions[angle]}.`,
    `- If the person in Image 1 holds an object (bag, phone, flowers, sword, umbrella...) or sits, leans or rides on one (chair, stairs, motorbike...): use the default pose, standing upright with feet flat on the ground, arms hanging naturally at the sides, hands relaxed, ${front ? 'body facing the camera. Only the body changes: the head keeps the same angle, gaze and expression as in Image 1, even if it looks down or to the side' : 'seen directly from behind'}.`,
    `- Otherwise: ${otherwise}. Background scenery and things worn on the body, such as a shoulder bag, do not count as objects.`,
    '- Erase a removed object completely, including any part between the legs or visible through an open coat, and redraw what was behind it.',
    preservePose
      ? `- Keep the person the same size and cut off at the same body height as in Image 1; do not zoom out to show more${front && traits.footwear ? ', except for footwear (next line)' : ''}.`
      : '- Full body visible from head to feet.',
    preservePose && front && traits.footwear && '- If Image 1 does not show the feet, zoom out by scaling the whole person down evenly until the feet fit with a small margin below. Continue the legs in the same stance, balanced under the hips.',
    // Thiếu câu này model ép ngắn chân cho vừa khung thay vì thu nhỏ cả người.
    front && '- When legs or body must be drawn anew, use natural proportions: an adult is about 7.5 heads tall, and hip to sole is at least half of the height. Never shorten the legs to fit the frame.',
    '- Center the person horizontally, even if Image 1 places them to one side.',
  )
}

function buildRearPoseSection(preservePose: boolean): string {
  return lines(
    'POSE & FRAMING:',
    '- True rear view: turn the person 180 degrees, facing away from the camera. Do not mirror; left and right stay on the correct side of the body.',
    preservePose
      ? '- Same stance, hips, shoulders, head tilt and arm positions as Image 1. Hands or a bag in front of the body may be hidden; do not move them to the back.'
      : '- A natural fashion pose seen from behind.',
    preservePose
      ? '- Same camera distance, framing and crop as Image 1, the person centered horizontally.'
      : '- Full body visible from head to feet, the person centered horizontally.',
    '- Same hair, skin tone, body shape and proportions as Image 1.',
  )
}

function buildItemsSection(garments: GarmentPromptInfo[], angle: TryOnAngle, traits: ItemTraits): string {
  return lines(
    'ITEMS:',
    ...garments.map((g, index) => lines(
      `- Garment Reference ${index + 1} (image ${index + 2}): "${g.name}"`,
      g.details && `  Details: ${g.details}`,
      g.shopPhoto && '  Source: shop product photo',
      `  Placement hint: ${getPlacementHint(g.name, g.category)}`,
    )),
    '- The reference image decides how an item looks: shape, color, pattern, logo, material, closures, and sleeve and hem length (a long-sleeved item stays long-sleeved). The name and details only help identify it; if they disagree with the image, follow the image. The placement hint only says where it is worn.',
    '- Show each item once and unchanged. Do not merge items, turn one type into another, or invent logos, text or decoration.',
    traits.accessory && '- Accessories are worn in their natural place, never held in a hand or floating; only a bag may be carried in a hand.',
    traits.shopPhoto && `- From a shop product photo take only the named item; never copy the model's face, hair, body or pose, other items, text or background.`,
    angle === 'front' && '- Do not mirror an item: details on the left or right of the reference stay on that side.',
    angle === 'back' && '- Back details: copy them if a reference shows them; otherwise keep the back plain and plausible.',
  )
}

function buildOutfitSection(traits: ItemTraits): string {
  return lines(
    'OUTFIT:',
    '- Each item replaces what the person wears in the same place, with no trace of the old piece. A top also replaces their jacket unless outerwear is supplied; a one-piece replaces top, jacket and bottoms.',
    traits.accessory && "- A hair accessory replaces the person's own hair clip, bow or headband.",
    '- Where no item is supplied, keep their own clothing and footwear from Image 1. Remove their own bag and hat.',
    '- Layer naturally, inner pieces under outer ones. Each item keeps its own length and its open or closed state from the reference.',
  )
}

const SCENE = `SCENE:
- Plain light-gray studio background with nothing from the original surroundings. Even, soft studio lighting on the body and clothes to match; on the face only soften hard shadows, without changing its colors or features.`

export function buildTryOnPrompt({
  angle,
  garmentCount,
  hasReferenceImage,
  garments = [],
  preservePose = true,
  hasOriginalPersonImage = false,
}: TryOnPromptInput): string {
  const backWithFront = angle === 'back' && hasReferenceImage
  const traits = itemTraits(garments)
  const imageMap = buildImageMap(garmentCount, backWithFront, hasReferenceImage, hasOriginalPersonImage)
  const items = buildItemsSection(garments, angle, traits)
  const ending = (match: string) => `FINAL CHECK:
- ${match}
- Correct anatomy, no duplicated or floating items, no leftover piece of a removed object.

Return exactly one image and no text.`

  if (backWithFront) {
    return [
      `TASK:\nGenerate exactly one photorealistic BACK VIEW of the person in Image 1 wearing the same ${garmentCount} supplied item(s), with the same outfit and fit.`,
      imageMap,
      buildRearPoseSection(preservePose),
      items,
      SCENE,
      ending('Same person and same outfit as Image 1. If Image 1 and a garment reference differ, the reference wins.'),
    ].join('\n\n')
  }

  return [
    `TASK:\nVirtual try-on. Generate exactly one photorealistic image of the same person from Image 1 wearing exactly the ${garmentCount} supplied item(s).`,
    imageMap,
    angle === 'front'
      ? buildFaceSection(traits)
      : 'IDENTITY:\n- Keep the same hair, skin tone, body shape and proportions as Image 1.',
    buildPoseSection(angle, preservePose, traits),
    items,
    buildOutfitSection(traits),
    SCENE,
    ending(angle === 'front' ? 'Compared side by side with Image 1, the face has the same features, skin tone, expression and hair.' : 'Same person as Image 1, seen from behind.'),
  ].join('\n\n')
}

export { angleDescriptions }
