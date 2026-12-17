// The product and finish catalogue as the engine sees it. The data comes from the database
// (lib/catalog.ts loads it); the golden tests pass the desktop app's own catalogue instead.
// Everything here is plain data plus lookups, so the browser can use it too.
import { EstimateError } from './types.ts'

export const APP_NAME = 'RAMA'

/**
 * How a product is laid out and bought:
 * - sheet: cut from a raw sheet; offcuts can be reused
 * - cara: Cara design modules; always Continuous Layout, offcuts never reused
 * - custom: made to size within limits, always fabric-wrapped, no raw sheet
 * - piece: counted pieces in fixed sizes; listed only, not estimated yet
 */
export type ProductKind = 'sheet' | 'cara' | 'custom' | 'piece'

export interface ProductSize {
  width: number
  height: number
  usableWidth: number
  usableHeight: number
  label: string
}

export interface CatalogProduct {
  name: string
  category: string
  kind: ProductKind
  thicknesses: number[]
  /** Material its sheets are bought as in the Purchase Forecast; null when none are bought. */
  material: string | null
  /** Always fabric-wrapped, whatever the wall form says. */
  fabricRequired: boolean
  /** Fabric allowance on each side of a wrapped piece. */
  fabricWrap: number
  sizes: ProductSize[]
  allowCustomSize: boolean
  /** custom products: the size range of one made-to-size piece. */
  limits: { minWidth: number; maxWidth: number; minHeight: number | null; maxHeight: number } | null
  /** Older names for this product, e.g. "Plain Panel" in desktop project files. */
  aliases: string[]
  /** Rules RAMA assumed that the client's master file doesn't state. */
  assumptions: string
}

export interface CatalogFinish {
  group: string
  series: string
  /** Fabric heading, e.g. "Brooklyn S"; empty for colours. */
  heading: string
  code: string
  forColour: boolean
  forFabric: boolean
}

/** The catalogue as loaded: plain data, safe to send to the browser. */
export interface CatalogData {
  products: CatalogProduct[]
  finishes: CatalogFinish[]
}

export interface SensesColour {
  group: string
  series: string
  name: string
}

export interface Catalog {
  data: CatalogData
  products: readonly CatalogProduct[]
  /** Products that can be put on a wall (everything except listed-only pieces). */
  wallProducts: readonly CatalogProduct[]
  /** The product, also found by an older name. Undefined when it isn't in the catalogue. */
  find(name: string): CatalogProduct | undefined
  /** The product, or an error for the user when it isn't in the catalogue. */
  product(name: string): CatalogProduct
  isCara(name: string): boolean
  isCustom(name: string): boolean
  /** Made to size or always wrapped: the wall must name a fabric. */
  needsFabric(name: string): boolean
  /** The size labels the wall form offers for a product, plus "Custom" where allowed. */
  sizeLabels(name: string): string[]
  /** Largest bay a raw sheet gives once its edges are trimmed; unknown sizes are used whole. */
  usableSize(rawWidth: number, rawHeight: number): [number, number]
  /** Senses colours offered in the Colorline Master. */
  colours: readonly SensesColour[]
  /** Fabrics offered in the Fabric Master: category → heading → codes. */
  fabrics: Readonly<Record<string, Readonly<Record<string, readonly string[]>>>>
}

export const CUSTOM_SIZE = 'Custom'

export function sizeLabel(width: number, height: number): string {
  return `${width} x ${height}`
}

export function makeCatalog(data: CatalogData): Catalog {
  const byName = new Map<string, CatalogProduct>()
  for (const p of data.products) byName.set(p.name.toLowerCase(), p)
  for (const p of data.products) {
    for (const a of p.aliases) if (!byName.has(a.toLowerCase())) byName.set(a.toLowerCase(), p)
  }
  const usable = new Map<string, [number, number]>()
  for (const p of data.products) {
    if (p.kind === 'piece') continue
    for (const s of p.sizes) {
      const key = sizeLabel(s.width, s.height)
      if (!usable.has(key)) usable.set(key, [s.usableWidth, s.usableHeight])
    }
  }

  const find = (name: string) => byName.get(String(name ?? '').toLowerCase())
  const product = (name: string) => {
    const p = find(name)
    if (!p) throw new EstimateError(`'${name}' is not in the product catalogue.`)
    return p
  }

  const colours: SensesColour[] = data.finishes
    .filter((f) => f.forColour)
    .map((f) => ({ group: f.group, series: f.series, name: f.code }))
  const fabrics: Record<string, Record<string, string[]>> = {}
  for (const f of data.finishes) {
    if (!f.forFabric) continue
    // Fabrics: category A+…E, then heading. Other groups (gradients, felt): the group, then its series.
    const category = f.heading ? f.series : f.group
    const heading = f.heading || f.series
    ;((fabrics[category] ??= {})[heading] ??= []).push(f.code)
  }

  return {
    data,
    products: data.products,
    wallProducts: data.products.filter((p) => p.kind !== 'piece'),
    find,
    product,
    isCara: (name) => find(name)?.kind === 'cara',
    isCustom: (name) => find(name)?.kind === 'custom',
    needsFabric: (name) => {
      const p = find(name)
      return !!p && (p.kind === 'custom' || p.fabricRequired)
    },
    sizeLabels: (name) => {
      const p = find(name)
      if (!p || p.kind === 'custom' || p.kind === 'piece') return []
      return [...p.sizes.map((s) => sizeLabel(s.width, s.height)), ...(p.allowCustomSize ? [CUSTOM_SIZE] : [])]
    },
    usableSize: (w, h) => {
      const u = usable.get(sizeLabel(w, h))
      return u ? [u[0], u[1]] : [w, h]
    },
    colours,
    fabrics,
  }
}

/** The size of one made-to-size piece at most, used in place of a raw sheet. */
export function customProductSize(product: CatalogProduct): [number, number] {
  if (!product.limits) throw new EstimateError(`${product.name}: no size limits in the catalogue.`)
  return [product.limits.maxWidth, product.limits.maxHeight]
}

/** Gives a wall its catalogue product's current name, e.g. "Plain Panel" → "Solid Panel". */
export function canonicalProductName(catalog: Catalog, name: string): string {
  return catalog.find(name)?.name ?? name
}

export const LAYOUT_METHODS = ['Equal Division', 'Continuous Layout'] as const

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
