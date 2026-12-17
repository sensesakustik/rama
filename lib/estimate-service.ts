import 'server-only'

import { SQFT_TO_SQM, type Catalog } from './engine/catalog.ts'
import { calculateEstimate, type Estimate, type ReuseLogEntry } from './engine/estimate.ts'
import type { FabricDetail, FabricSummary } from './engine/fabric.ts'
import type { SheetLayout } from './engine/packing.ts'
import { fixed, pySum, sortedBy } from './engine/py.ts'
import { buildSalesAndPurchaseRows, type PurchaseRow, type SalesRow } from './engine/sales.ts'
import { EstimateError, type Deduction, type ProjectDoc, type Wall } from './engine/types.ts'

export interface Calculation {
  estimate: Estimate
  salesRows: SalesRow[]
  purchaseRows: PurchaseRow[]
}

/** Runs the full estimate. Throws EstimateError with a message for the user. */
export function calculate(doc: ProjectDoc, catalog: Catalog): Calculation {
  if (!doc.walls.length) throw new EstimateError('Add at least one wall.')
  const estimate = calculateEstimate(doc.walls, doc.fabric_master, catalog)
  const { salesRows, purchaseRows } = buildSalesAndPurchaseRows(
    estimate.rows,
    estimate.fabric_summary,
    doc.colorline_mappings,
    doc.fabric_color_mappings,
    catalog,
  )
  return { estimate, salesRows, purchaseRows }
}

export interface WallResult {
  wall: Wall
  identity: string
  method: string
  reuse_enabled: boolean
  custom: boolean
  widths: number[]
  heights: number[]
  panel_count: number
  wall_sheet_count: number
  reuse_count: number
  laid_area: number
  deductions: Deduction[]
  deduction_area: number
}

export interface SheetPool {
  key: string
  label: string
  sheets: number
  layouts: SheetLayout[]
}

export interface FabricRoll {
  label: string
  summary: FabricSummary
  details: FabricDetail[]
}

/** A calculation shaped for the screens: plain data, sorted the way the desktop app shows it. */
export interface EstimateView {
  calculatedAt: string
  kpis: {
    sheets: number
    laidSqft: number
    rawSqft: number
    wastagePct: number
    reusedPieces: number
    savedSheets: number
    fabricMeters: number | null
  }
  bySize: { size: [number, number]; sheets: number; raw_area: number; laid_area: number }[]
  walls: WallResult[]
  pools: SheetPool[]
  sales: SalesRow[]
  purchase: PurchaseRow[]
  reuseLog: ReuseLogEntry[]
  fabric: FabricRoll[]
}

export type EstimateOutcome = { ok: true; view: EstimateView } | { ok: false; error: string }

export function toView({ estimate, salesRows, purchaseRows }: Calculation, catalog: Catalog): EstimateView {
  const { rows, groups, total_sheets: sheets, total_raw_area: raw, total_laid_area: laid } = estimate
  const nonCustomPieces = rows
    .filter((r) => !catalog.isCustom(r.wall.panel_type))
    .reduce((s, r) => s + r.panel_count, 0)
  const reusedPieces = rows.reduce((s, r) => s + r.reuse_count, 0)

  const pools = sortedBy(groups, (g) => g.key_repr).map((g): SheetPool => {
    const thick = g.thickness ? ` | ${g.thickness}mm` : ''
    const note = g.pool_note ? ` | ${g.pool_note}` : ''
    return {
      key: g.key_repr,
      label: `${g.panel_type} | ${g.color}${thick} | ${g.sheet_width}×${g.sheet_height} (${g.sheets} sheets)${note}`,
      sheets: g.sheets,
      layouts: g.sheet_layouts,
    }
  })

  const fabric = estimate.fabric_summary.map((s): FabricRoll => ({
    label: `${s.fabric_name} | ${s.color} | Roll ${s.roll_width} mm (${fixed(s.length_m, 3)} m)`,
    summary: s,
    details: estimate.fabric_details.filter(
      (d) => d.fabric_name === s.fabric_name && d.color === s.color && d.roll_width === s.roll_width,
    ),
  }))

  return {
    calculatedAt: new Date().toISOString(),
    kpis: {
      sheets,
      laidSqft: laid,
      rawSqft: raw,
      wastagePct: laid ? Math.max(0, ((raw - laid) / laid) * 100) : 0,
      reusedPieces,
      savedSheets: Math.max(0, nonCustomPieces - sheets),
      fabricMeters: estimate.fabric_summary.length ? pySum(estimate.fabric_summary.map((f) => f.length_m)) : null,
    },
    bySize: sortedBy(estimate.by_size, (s) => s.size),
    walls: rows.map((r) => ({
      wall: r.wall,
      identity: r.identity,
      method: r.method,
      reuse_enabled: r.reuse_enabled,
      custom: catalog.isCustom(r.wall.panel_type),
      widths: r.widths,
      heights: r.heights,
      panel_count: r.panel_count,
      wall_sheet_count: r.wall_sheet_count,
      reuse_count: r.reuse_count,
      laid_area: r.laid_area,
      deductions: r.deductions,
      deduction_area: r.deduction_area,
    })),
    pools,
    sales: salesRows,
    purchase: purchaseRows,
    reuseLog: estimate.reuse_log,
    fabric,
  }
}

/** Calculates and shapes for the screens; a problem with the project comes back as a message. */
export function estimateOutcome(doc: ProjectDoc, catalog: Catalog): EstimateOutcome {
  try {
    return { ok: true, view: toView(calculate(doc, catalog), catalog) }
  } catch (err) {
    if (err instanceof EstimateError) return { ok: false, error: err.message }
    throw err
  }
}

export { SQFT_TO_SQM }
