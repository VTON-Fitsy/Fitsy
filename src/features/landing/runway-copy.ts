import type { LandingLanguage } from './landing-copy'

type LocalizedLook = [title: string, pieces: string[]]

export const runwayNames = {
  'en': [
    ["Olive overshirt",["Olive overshirt","Grey sweatshirt","Navy chinos","Olive canvas backpack","Navy baseball cap","Cream canvas sneakers"]],
    ["Windbreaker and blue jeans",["Beige hooded windbreaker","Waffle-knit henley","Blue jeans","Black belt bag","Grey sneakers"]],
    ["Striped shirt and linen shorts",["Wide-brim straw hat","Blue striped shirt","White linen shorts","Tan cross-strap sandals"]],
    ["Pink jacket and tiered dress",["Beige newsboy cap","Gingham-lined pink jacket","White tiered T-shirt dress","Suede buckle boots"]],
    ["Black blazer and knit dress",["Black double-breasted blazer","Cream turtleneck knit dress","Black shoulder bag","Cream chunky sneakers"]],
    ["Puffer and checkerboard trousers",["Green quilted puffer jacket","Grey fingerless gloves","Black and white checkerboard trousers","Black chelsea boots"]],
    ["Summer linen",["Sage camp-collar linen shirt","White tank top","Braided leather belt","Braided leather bracelet","Linen drawstring shorts","Suede loafers"]],
    ["Mint knit and tulle skirt",["Mint pointelle knit top","Teal tiered tulle skirt","Cream slingbacks"]],
    ["Cream knit polo",["Cream ribbed knit polo","Beige pleated trousers","White leather sneakers"]],
    ["Short trench and lilac shirt",["Short beige trench coat","Lilac blouse","Cream cropped trousers","Tan leather shoulder bag","Tan pointed slingbacks"]],
  ],
} satisfies Record<Exclude<LandingLanguage, 'vi'>, LocalizedLook[]>
