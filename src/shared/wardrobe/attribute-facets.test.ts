import { describe, expect, it } from 'vitest'
import { colorFamily, facetLabel, matchesFacets, wardrobeFacets } from './attribute-facets'

describe('wardrobe attribute facets', () => {
  it('groups AI colour names into a small set of families', () => {
    expect(colorFamily('white')).toBe('white')
    expect(colorFamily('light blue')).toBe('blue')
    expect(colorFamily('Charcoal')).toBe('gray')
    expect(colorFamily('off-white')).toBe('white')
    expect(colorFamily('iridescent')).toBeNull()
  })

  it('builds chips from what the wardrobe has, colours first, most common first', () => {
    const facets = wardrobeFacets([
      { attributes: { colors: ['black'], styles: ['office'], seasons: ['winter'] } },
      { attributes: { colors: ['white', 'black'], styles: ['office', 'casual'] } },
      { attributes: { colors: ['white'] } },
      { attributes: null },
    ])
    expect(facets.map(facet => `${facet.key}=${facet.count}`)).toEqual([
      'color:white=2', 'color:black=1', 'style:office=2', 'style:casual=1', 'season:winter=1',
    ])
    expect(facetLabel(facets[0]!, 'vi')).toBe('Trắng')
    expect(facetLabel(facets[2]!, 'en')).toBe('Office')
  })

  it('ORs chips of the same kind and ANDs different kinds', () => {
    const item = { colors: ['navy'], styles: ['office'], seasons: ['winter'] }
    expect(matchesFacets(item, [])).toBe(true)
    expect(matchesFacets(item, ['color:navy', 'color:white'])).toBe(true)
    expect(matchesFacets(item, ['color:navy', 'style:party'])).toBe(false)
    expect(matchesFacets(item, ['color:navy', 'style:office', 'season:winter'])).toBe(true)
    expect(matchesFacets(null, ['color:navy'])).toBe(false)
  })
})
