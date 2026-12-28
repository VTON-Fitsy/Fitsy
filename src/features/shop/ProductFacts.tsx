import { shopDetailTextLimits, type ShopDetailField, type ShopProductDetails } from '../../../server/shop/types'
import { extractPhotoCopy } from '../../shared/wardrobe/intake-copy'
import type { WardrobeLanguage } from '../../shared/wardrobe/ui-language'
import { shopDetailsCopy } from './shop-details-copy'

const fields = Object.keys(shopDetailTextLimits) as ShopDetailField[]

export function ProductFacts({ details, language }: { details: ShopProductDetails; language: WardrobeLanguage }) {
  const copy = shopDetailsCopy[language]
  return (
    <div className="mt-2 space-y-1.5 text-sm">
      <p className="text-xs text-ink/70">{copy.provided}</p>
      <dl className="space-y-1.5">
        {details.collection && <div>
          <dt className="text-xs font-semibold text-ink/75">{copy.collection}</dt>
          <dd>{copy.collections[details.collection]}</dd>
        </div>}
        {details.garmentCategory && <div>
          <dt className="text-xs font-semibold text-ink/75">{copy.category}</dt>
          <dd>{extractPhotoCopy[language].categories[details.garmentCategory]}</dd>
        </div>}
        {fields.map(field => details[field] && <div key={field}>
          <dt className="text-xs font-semibold text-ink/75">{copy.fields[field]}</dt>
          <dd className="break-words">{details[field]}</dd>
        </div>)}
      </dl>
    </div>
  )
}
