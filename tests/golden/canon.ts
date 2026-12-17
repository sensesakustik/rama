// The comparable shape of an estimate, matching scripts/golden/run_python.py.
import { makeCatalog } from '../../lib/engine/catalog.ts'
import { calculateEstimate } from '../../lib/engine/estimate.ts'
import { sortedBy } from '../../lib/engine/py.ts'
import { buildSalesAndPurchaseRows } from '../../lib/engine/sales.ts'
import type { ColorlineMapping, FabricColorMapping, Wall } from '../../lib/engine/types.ts'
import { DESKTOP_CATALOG } from './desktop-catalog.ts'

export interface Fixture {
  walls: Wall[]
  fabric_master: Record<string, number>
  colorline_mappings: ColorlineMapping[]
  fabric_color_mappings: FabricColorMapping[]
}

const catalog = makeCatalog(DESKTOP_CATALOG)

export function canon(fx: Fixture) {
  try {
    const est = calculateEstimate(fx.walls, fx.fabric_master, catalog)
    const { salesRows, purchaseRows } = buildSalesAndPurchaseRows(
      est.rows,
      est.fabric_summary,
      fx.colorline_mappings,
      fx.fabric_color_mappings,
      catalog,
    )
    return {
      rows: est.rows.map((r) => ({
        identity: r.identity,
        method: r.method,
        reuse_enabled: r.reuse_enabled,
        widths: r.widths,
        heights: r.heights,
        panel_count: r.panel_count,
        piece_rects: r.piece_rects,
        piece_sizes: r.piece_sizes,
        deductions: r.deductions,
        deduction_area: r.deduction_area,
        gross_area: r.gross_area,
        laid_area: r.laid_area,
        sheet_area: r.sheet_area,
        wall_sheet_count: r.wall_sheet_count,
        reuse_count: r.reuse_count,
        full_sheet_cut_count: r.full_sheet_cut_count,
        custom_panel_count: r.custom_panel_count ?? null,
      })),
      groups: est.groups.map((g) => ({
        key_repr: g.key_repr,
        sheets: g.sheets,
        raw_area: g.raw_area,
        laid_area: g.laid_area,
        wall_refs: g.wall_refs,
        thickness: g.thickness,
        reuse_enabled: g.reuse_enabled,
        sheet_layouts: g.sheet_layouts,
      })),
      cut_plan_order: sortedBy(est.groups, (g) => g.key_repr).map((g) => g.key_repr),
      by_size: est.by_size,
      total_sheets: est.total_sheets,
      total_raw_area: est.total_raw_area,
      total_laid_area: est.total_laid_area,
      reuse_log: est.reuse_log,
      fabric_summary: est.fabric_summary,
      fabric_details: est.fabric_details,
      sales_rows: salesRows,
      purchase_rows: purchaseRows,
    }
  } catch (err) {
    if (err instanceof Error && err.name === 'EstimateError') return { error: err.message }
    throw err
  }
}
