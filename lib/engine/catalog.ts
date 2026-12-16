import {
  CARA_TYPES as CARA_LIST,
  COLORLINE_CATALOG,
  CUSTOM_PRODUCTS as CUSTOM_LIST,
  FABRIC_CATALOG,
  RAW_TO_USABLE_SIZES as RAW_TO_USABLE_LIST,
  STANDARD_SIZES,
  TYPES,
} from './catalog-data.ts'

export { COLORLINE_CATALOG, FABRIC_CATALOG, STANDARD_SIZES, TYPES }

export const APP_NAME = 'RAMA'

/** Cara designs: always Continuous Layout, never reuse offcuts. */
export const CARA_TYPES: ReadonlySet<string> = new Set(CARA_LIST)

/** Arcstick A/B and Plush: made to size, no raw sheet or colour, always fabric-wrapped. */
export const CUSTOM_PRODUCTS: ReadonlySet<string> = new Set(CUSTOM_LIST)

export const FABRIC_PANEL = 'Fabric Panel'

export const LAYOUT_METHODS = ['Equal Division', 'Continuous Layout'] as const

export const SIZE_LABELS: readonly string[] = [...STANDARD_SIZES.map(([w, h]) => `${w} x ${h}`), 'Custom']

const RAW_TO_USABLE = new Map<string, readonly [number, number]>(
  RAW_TO_USABLE_LIST.map(([raw, usable]) => [`${raw[0]}x${raw[1]}`, usable]),
)

/** Largest bay a raw sheet can give (sheets lose 20 mm of edge each way); other sizes are used whole. */
export function rawToUsableSize(rawWidth: number, rawHeight: number): [number, number] {
  const usable = RAW_TO_USABLE.get(`${rawWidth}x${rawHeight}`)
  return usable ? [usable[0], usable[1]] : [rawWidth, rawHeight]
}

/** Fixed module size of a custom product, used in place of a raw sheet. */
export function customProductSize(panelType: string): [number, number] {
  return panelType === 'Arcstick A' ? [200, 2700] : [1200, 2700]
}

export const SQFT_DIVISOR = 92903.04
export const SQM_DIVISOR = 1_000_000.0
export const SQFT_TO_SQM = 0.09290304

/** Largest raw sheet width the factory handles. */
export const MAX_RAW_WIDTH = 1220

export function fabricDisplay(category: string, heading: string, item: string): string {
  return `${category} | ${heading} | ${item}`
}

/** Splits "Category | Heading | Item"; fabrics added before the catalogue existed come back as Legacy. */
export function parseFabricName(display: string): { category: string; heading: string; item: string; legacy: boolean } {
  const parts = display.split(' | ')
  if (parts.length >= 3) {
    return { category: parts[0], heading: parts[1], item: parts.slice(2).join(' | '), legacy: false }
  }
  return { category: 'Legacy', heading: 'Custom', item: display, legacy: true }
}
