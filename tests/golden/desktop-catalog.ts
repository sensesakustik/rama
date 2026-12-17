// The desktop app's catalogue in the shape the engine takes, so the golden tests compare against
// the desktop app with exactly its own products and rules.
import type { CatalogData, CatalogProduct, ProductSize } from '../../lib/engine/catalog.ts'
import { CARA_TYPES, CUSTOM_PRODUCTS, RAW_TO_USABLE_SIZES, STANDARD_SIZES, TYPES } from './desktop-catalog-data.ts'

const usable = new Map(RAW_TO_USABLE_SIZES.map(([raw, use]) => [`${raw[0]}x${raw[1]}`, use]))
const sizes: ProductSize[] = STANDARD_SIZES.map(([w, h]) => {
  const [uw, uh] = usable.get(`${w}x${h}`) ?? [w, h]
  return { width: w, height: h, usableWidth: uw, usableHeight: uh, label: `${w} x ${h}` }
})

function product(name: string): CatalogProduct {
  const custom = (CUSTOM_PRODUCTS as readonly string[]).includes(name)
  const cara = (CARA_TYPES as readonly string[]).includes(name)
  const base = {
    name,
    category: '',
    thicknesses: custom ? [35] : [12, 24],
    aliases: [],
    assumptions: '',
  }
  if (custom) {
    const slat = name === 'Arcstick A'
    return {
      ...base,
      kind: 'custom',
      material: null,
      fabricRequired: true,
      fabricWrap: slat ? 30 : 60,
      sizes: [],
      allowCustomSize: false,
      limits: { minWidth: 75, maxWidth: slat ? 200 : 1200, minHeight: null, maxHeight: 2700 },
    }
  }
  const fabricPanel = name === 'Fabric Panel'
  return {
    ...base,
    kind: cara ? 'cara' : 'sheet',
    material: fabricPanel ? null : 'Colorline',
    fabricRequired: fabricPanel,
    fabricWrap: 60,
    sizes,
    allowCustomSize: true,
    limits: null,
  }
}

export const DESKTOP_CATALOG: CatalogData = { products: TYPES.map(product), finishes: [] }
