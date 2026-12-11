import type { LandingLanguage } from './landing-copy'

type LocalizedLook = [title: string, pieces: string[]]

export const runwayNames = {
  'en': [
    ["Pink striped shirt",["Pink striped shirt","Brown and cream striped tie","Brown khaki joggers","High-top canvas shoes"]],
    ["Khaki and white lace",["Checked-trim khaki jacket","White lace skirt","Wool beret","Brick patterned tie","Polka dot silk scarf","Brown leather bag","Suede boots"]],
    ["Cream knit polo",["Knit polo","Pleated cream trousers","White sneakers"]],
    ["Brown turtleneck and flares",["Ribbed turtleneck","High-waisted flares","Black pointed pumps"]],
    ["Black coat and trousers",["Black wool coat","Wrap sweater","Wide-leg trousers","Brown leather belt","Brown shoulder bag","Pointed heels"]],
    ["Contemporary hanbok",["Black jeogori","Black sash","Cream pleated trousers","Lace-up leather shoes"]],
    ["Purple floral kimono",["Peony kimono","White underrobe","White hakama","White obi","Zori sandals"]],
    ["Off-shoulder shirt and boots",["Off-shoulder shirt","Brown tie","Brown A-line skirt","Tall leather boots"]],
    ["Henley and cargo trousers",["Long-sleeved henley","Wide-leg cargo trousers","Lace-up leather shoes"]],
    ["Double-breasted jacket and jeans",["Double-breasted jacket","Black long-sleeved tee","Barrel-leg jeans","Beret","Chain bag"]],
  ],
} satisfies Record<Exclude<LandingLanguage, 'vi'>, LocalizedLook[]>
