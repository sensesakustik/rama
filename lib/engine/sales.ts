// Sales Quantities and Purchase Forecast tables, shared by the screen, the Excel export and the PDF.
// Port of build_sales_and_purchase_rows() in the RAMA desktop app (v1.34).
import 'server-only'

import { SQFT_TO_SQM, SQM_DIVISOR, type Catalog } from './catalog.ts'
import type { EstimateRow } from './estimate.ts'
import type { FabricSummary } from './fabric.ts'
import { casefold, pyRound, sortedBy, strip } from './py.ts'
import type { ColorlineMapping, FabricColorMapping } from './types.ts'

/** [Sr. no, product, drawing code, raw size, thickness, laid sqm, material sqm, wastage (fraction)] */
export type SalesRow = [number, string, string, string, string, number, number, number]

/** [Sr. no, material, project colour, Senses colour, raw size, thickness, unit, required, order +5%] */
export type PurchaseRow = [number, string, string, string, string, string, string, number, number]

export function buildSalesAndPurchaseRows(
  rows: readonly EstimateRow[],
  fabricSummary: readonly FabricSummary[],
  colorlineMappings: readonly ColorlineMapping[],
  fabricColorMappings: readonly FabricColorMapping[],
  catalog: Catalog,
): { salesRows: SalesRow[]; purchaseRows: PurchaseRow[] } {
  const mappingByCode = new Map<string, ColorlineMapping>()
  for (const m of colorlineMappings) {
    if (m.drawing_code) mappingByCode.set(casefold(String(m.drawing_code)), m)
  }
  const fabricMapping = new Map<string, Partial<FabricColorMapping>>()
  for (const m of fabricColorMappings) fabricMapping.set(m.fabric_name ?? '', m)

  // Sales lines are identified by product + drawing code + raw size + thickness. Drawing codes that
  // share one physical project colour draw from a common pool of sheets and offcuts; the pool's
  // material is shared out by laid area, so a code that only got offcuts doesn't show zero material.
  type Key = [string, string, string, string]
  const lineTotals = new Map<string, { key: Key; laid: number }>()
  const poolTotals = new Map<string, { laid: number; material: number }>()
  const lineToPool = new Map<string, string>()
  for (const r of rows) {
    const w = r.wall
    const product = catalog.product(w.panel_type)
    const custom = product.kind === 'custom'
    const fm = fabricMapping.get(w.fabric_name) ?? {}
    const code = w.drawing_color_code || fm.drawing_code || ''
    const size = custom ? 'Custom' : `${w.sheet_width} x ${w.sheet_height}`
    const thick = w.thickness || (custom && product.thicknesses.length ? `${product.thicknesses[0]}mm` : '')
    const lineKey: Key = [w.panel_type, code, size, thick]
    const lineId = JSON.stringify(lineKey)
    const poolColor = casefold(strip(w.color || w.project_color || ''))
    const poolId = JSON.stringify([w.panel_type, poolColor, size, thick])
    const laidSqm = r.laid_area * SQFT_TO_SQM
    const line = lineTotals.get(lineId) ?? { key: lineKey, laid: 0.0 }
    line.laid += laidSqm
    lineTotals.set(lineId, line)
    const pool = poolTotals.get(poolId) ?? { laid: 0.0, material: 0.0 }
    pool.laid += laidSqm
    pool.material += custom ? laidSqm : (r.wall_sheet_count * w.sheet_width * w.sheet_height) / SQM_DIVISOR
    poolTotals.set(poolId, pool)
    lineToPool.set(lineId, poolId)
  }

  const orderedLines = sortedBy([...lineTotals.entries()], ([, v]) => v.key.map((y) => casefold(String(y))))
  const salesRows: SalesRow[] = orderedLines.map(([lineId, line], idx) => {
    const laid = line.laid
    const pool = poolTotals.get(lineToPool.get(lineId)!)!
    const material = pool.laid ? pool.material * (laid / pool.laid) : 0.0
    const waste = laid ? Math.max(0.0, (material - laid) / laid) : 0.0
    const [product, code, size, thick] = line.key
    return [idx + 1, product, code, size, thick, pyRound(laid, 3), pyRound(material, 3), pyRound(waste, 4)]
  })

  type PKey = [string, string, string, string, string, string]
  const req = new Map<string, { key: PKey; qty: number }>()
  const addReq = (key: PKey, qty: number) => {
    const id = JSON.stringify(key)
    const entry = req.get(id) ?? { key, qty: 0.0 }
    entry.qty += qty
    req.set(id, entry)
  }
  for (const r of rows) {
    const w = r.wall
    // Products without a sheet material (made to size, fabric panels) buy no sheets.
    const material = catalog.product(w.panel_type).material
    if (!material) continue
    const fm = mappingByCode.get(casefold(String(w.drawing_color_code || ''))) ?? null
    addReq(
      [
        material,
        w.project_color || w.color,
        w.colorline_name || fm?.colorline_name || '',
        `${w.sheet_width} x ${w.sheet_height}`,
        w.thickness || '',
        'Sheets',
      ],
      r.wall_sheet_count,
    )
  }
  for (const item of fabricSummary) {
    const fm = fabricMapping.get(item.fabric_name) ?? {}
    addReq(
      [
        'Fabric',
        fm.project_color || item.fabric_name,
        fm.senses_color || '',
        `Roll ${item.roll_width} mm`,
        '',
        'Running meters',
      ],
      item.length_m,
    )
  }

  const orderedReq = sortedBy([...req.values()], (e) => [e.key[0], casefold(e.key[1]), e.key[3]])
  const purchaseRows: PurchaseRow[] = orderedReq.map(({ key, qty }, idx) => {
    const orderQty = key[5] === 'Sheets' ? Math.ceil(qty * 1.05) : pyRound(qty * 1.05, 3)
    return [idx + 1, key[0], key[1], key[2], key[3], key[4], key[5], pyRound(qty, 3), orderQty]
  })
  return { salesRows, purchaseRows }
}
