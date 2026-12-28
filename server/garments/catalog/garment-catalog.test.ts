import { expect, it } from 'vitest'
import { matchGarments, matchOutfits } from '../../closet-search/match.js'
import { ALL_ATTRIBUTE_FIELDS, defaultAttributesFor, mergeAnalyzedAttributes, withCatalog } from '../garment-attributes.js'

it('tìm lại đồ và bộ phối theo nhãn sau khi AI bổ sung thuộc tính', () => {
  const base = defaultAttributesFor('bottoms')
  const personal = withCatalog(base, 'bottoms', { itemType: 'pleated-skirt', tags: ['travel'] })
  const analyzed = mergeAnalyzedAttributes(personal, { ...base, source: 'vision' }, ALL_ATTRIBUTE_FIELDS)
  const item = { id: '1', name: 'A', category: 'bottoms' as const, attributes: analyzed }
  const outfit = { garmentIds: ['1'], backImageUrl: null }
  for (const query of ['xep ly du lich', 'pleated travel', '百褶裙 旅行']) {
    expect(matchGarments([item], query)).toEqual([item])
    expect(matchOutfits([outfit], [item], query)).toEqual([outfit])
  }
})
