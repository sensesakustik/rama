// The full estimate: panel pieces per wall, raw sheets per material pool (with offcut reuse),
// L/U cuts on whole sheets, and the fabric roll plan. Port of calculate_estimate() in the RAMA
// desktop app (v1.34); dictionary insertion order is kept with Map so results come out in the same order.
import 'server-only'

import { CARA_TYPES, CUSTOM_PRODUCTS, SQFT_DIVISOR } from './catalog.ts'
import { calculateFabricLayout, type FabricDetail, type FabricSummary } from './fabric.ts'
import { wallIdentity, wallPanelLayoutDetails } from './layout.ts'
import { guillotineSplitRects, packWithTraceDetailed, type Placement, type SheetLayout } from './packing.ts'
import { casefold, pyRepr, pySum, strip, type PyValue } from './py.ts'
import { EstimateError, type Deduction, type PieceRect, type Wall } from './types.ts'

export interface EstimateRow {
  wall: Wall
  identity: string
  method: string
  reuse_enabled: boolean
  widths: number[]
  heights: number[]
  panel_count: number
  piece_rects: PieceRect[]
  piece_sizes: [number, number][]
  deductions: Deduction[]
  deduction_area: number
  gross_area: number
  laid_area: number
  sheet_area: number
  /** Raw sheets first allocated to this wall. */
  wall_sheet_count: number
  /** Pieces cut from offcuts instead of new sheets. */
  reuse_count: number
  full_sheet_cut_count: number
  custom_panel_count?: number
}

/** One material pool of the cut plan: same product, colour, thickness and raw sheet. */
export interface SheetGroup {
  /** The desktop app's dictionary key, as repr() text; the cut plan is sorted by it. */
  key_repr: string
  color: string
  panel_type: string
  sheet_width: number
  sheet_height: number
  /** "Direct allocation" (reuse off), "Full-sheet deduction cuts" (L/U pieces), or null (offcuts reused). */
  pool_note: string | null
  sheets: number
  raw_area: number
  laid_area: number
  wall_refs: string
  sheet_layouts: SheetLayout[]
  thickness: string
  reuse_enabled: boolean
}

export interface SizeTotal {
  size: [number, number]
  sheets: number
  raw_area: number
  laid_area: number
}

export interface ReuseLogEntry extends Placement {
  panel_type: string
  color: string
  thickness: string
  raw_size: string
  floor: string
  room: string
}

export interface Estimate {
  rows: EstimateRow[]
  groups: SheetGroup[]
  by_size: SizeTotal[]
  total_sheets: number
  total_raw_area: number
  total_laid_area: number
  reuse_log: ReuseLogEntry[]
  fabric_summary: FabricSummary[]
  fabric_details: FabricDetail[]
}

interface PoolData {
  sheets: number
  raw_area: number
  laid_area: number
  wall_refs: string[]
  sheet_layouts: SheetLayout[]
  thickness: string
  color_display: string
  panel_type: string
  sw: number
  sh: number
}

function getOrCreate<V>(map: Map<string, V>, key: string, make: () => V): V {
  let value = map.get(key)
  if (value === undefined) {
    value = make()
    map.set(key, value)
  }
  return value
}

const colorOf = (w: Wall) => strip(w.color || w.project_color || '')

export function calculateEstimate(
  walls: readonly Wall[],
  fabricMaster: Readonly<Record<string, number>> = {},
): Estimate {
  const rows: EstimateRow[] = []
  const groups = new Map<string, SheetGroup>()
  const bySize = new Map<string, SizeTotal>()
  const reusablePools = new Map<
    string,
    {
      color_key: string
      thick_key: string
      panel_type: string
      sw: number
      sh: number
      items: { size: [number, number]; wall: string }[]
    }
  >()
  const directGroups = new Map<string, PoolData>()
  const fullSheetGroups = new Map<string, PoolData>()
  const newPool = (panelType: string, sw: number, sh: number): PoolData => ({
    sheets: 0,
    raw_area: 0.0,
    laid_area: 0.0,
    wall_refs: [],
    sheet_layouts: [],
    thickness: '',
    color_display: '',
    panel_type: panelType,
    sw,
    sh,
  })
  const addToSize = (sw: number, sh: number, sheets: number, raw: number, laid: number) => {
    const t = getOrCreate(bySize, `${sw}x${sh}`, () => ({
      size: [sw, sh] as [number, number],
      sheets: 0,
      raw_area: 0.0,
      laid_area: 0.0,
    }))
    t.sheets += sheets
    t.raw_area += raw
    t.laid_area += laid
  }

  for (const wall of walls) {
    const method = CARA_TYPES.has(wall.panel_type) ? 'Continuous Layout' : wall.method
    const reuseEnabled = wall.reuse_enabled && !CARA_TYPES.has(wall.panel_type) && !CUSTOM_PRODUCTS.has(wall.panel_type)
    const { widths, heights, pieceRects, pieceSizes, deductions } = wallPanelLayoutDetails(wall, method)
    const sw = wall.sheet_width
    const sh = wall.sheet_height
    const customProduct = CUSTOM_PRODUCTS.has(wall.panel_type)
    const grossArea = (wall.width * wall.height) / SQFT_DIVISOR
    const deductionArea = deductions.reduce((sum, d) => sum + d.width * d.height, 0) / SQFT_DIVISOR
    const laidArea = grossArea - deductionArea
    const identity = wallIdentity(wall)

    const panels = pieceSizes.map((size, idx) => {
      const [px, py, pw, ph, isIrregular, netArea] = pieceRects[idx]
      return { size, wall: identity, full_sheet: isIrregular, net_area: netArea, bounds: [px, py, pw, ph] }
    })
    const fullSheetPanels = customProduct ? [] : panels.filter((p) => p.full_sheet)
    const rectangularPanels = customProduct ? panels : panels.filter((p) => !p.full_sheet)

    const row: EstimateRow = {
      wall,
      identity,
      method,
      reuse_enabled: reuseEnabled,
      widths,
      heights,
      panel_count: pieceSizes.length,
      piece_rects: pieceRects,
      piece_sizes: pieceSizes,
      deductions,
      deduction_area: deductionArea,
      gross_area: grossArea,
      laid_area: laidArea,
      sheet_area: (sw * sh) / SQFT_DIVISOR,
      wall_sheet_count: 0,
      reuse_count: 0,
      full_sheet_cut_count: fullSheetPanels.length,
    }
    rows.push(row)

    const thickKey = casefold(strip(wall.thickness || ''))
    const thickDisplay = strip(wall.thickness || '')
    const colorDisplay = colorOf(wall)
    const poolKey = JSON.stringify([casefold(colorDisplay), thickKey, wall.panel_type, sw, sh])

    // L/U and other irregular cuts each use up a whole raw sheet.
    for (const panel of fullSheetPanels) {
      const d = getOrCreate(fullSheetGroups, poolKey, () => newPool(wall.panel_type, sw, sh))
      d.color_display = colorDisplay
      d.thickness = thickDisplay
      const sheetNo = d.sheets + 1
      const [pw, ph] = panel.size
      d.sheet_layouts.push({
        sheet_no: sheetNo,
        width: sw,
        height: sh,
        owner: identity,
        placed: [
          {
            sheet: sheetNo,
            source_wall: identity,
            destination_wall: identity,
            panel_size: `${pw} x ${ph} mm — L/U deduction`,
            status: 'Full sheet consumed - irregular deduction cut',
            x: 0,
            y: 0,
            width: sw,
            height: sh,
          },
        ],
        free: [],
        utilization_pct: 100.0,
      })
      d.sheets += 1
      d.raw_area += (sw * sh) / SQFT_DIVISOR
      d.laid_area += panel.net_area / SQFT_DIVISOR
      if (!d.wall_refs.includes(identity)) d.wall_refs.push(identity)
    }
    row.wall_sheet_count += fullSheetPanels.length

    if (customProduct) {
      row.wall_sheet_count = 0
      row.custom_panel_count = pieceSizes.length
    } else if (reuseEnabled) {
      const pool = getOrCreate(reusablePools, poolKey, () => ({
        color_key: casefold(colorDisplay),
        thick_key: thickKey,
        panel_type: wall.panel_type,
        sw,
        sh,
        items: [],
      }))
      pool.items.push(...rectangularPanels.map((p) => ({ size: p.size, wall: identity })))
    } else if (rectangularPanels.length) {
      const d = getOrCreate(directGroups, poolKey, () => newPool(wall.panel_type, sw, sh))
      d.color_display = colorDisplay
      d.thickness = thickDisplay
      for (const panel of rectangularPanels) {
        const [pw, ph] = panel.size
        if (pw > sw || ph > sh) {
          throw new EstimateError(
            `Panel section ${pw} x ${ph} mm for ${identity} is larger than raw sheet ${sw} x ${sh} mm. Select a larger raw material size.`,
          )
        }
        const sheetNo = d.sheets + 1
        d.sheet_layouts.push({
          sheet_no: sheetNo,
          width: sw,
          height: sh,
          owner: identity,
          placed: [
            {
              sheet: sheetNo,
              source_wall: identity,
              destination_wall: identity,
              panel_size: `${pw} x ${ph}`,
              status: 'Original sheet allocation',
              x: 0,
              y: 0,
              width: pw,
              height: ph,
            },
          ],
          free: guillotineSplitRects(0, 0, sw, sh, pw, ph, 'max_area'),
          utilization_pct: sw * sh ? ((pw * ph) / (sw * sh)) * 100.0 : 0.0,
        })
        d.sheets += 1
        d.raw_area += (sw * sh) / SQFT_DIVISOR
        d.laid_area += panel.net_area / SQFT_DIVISOR
        if (!d.wall_refs.includes(identity)) d.wall_refs.push(identity)
        row.wall_sheet_count += 1
      }
    }
  }

  const setGroup = (key: PyValue[], group: Omit<SheetGroup, 'key_repr'>) => {
    const keyRepr = pyRepr(key)
    groups.set(keyRepr, { key_repr: keyRepr, ...group })
  }

  const reuseLog: ReuseLogEntry[] = []
  for (const pool of reusablePools.values()) {
    const { color_key, thick_key, panel_type, sw, sh, items } = pool
    if (!items.length) continue
    const matching = rows.filter(
      (r) =>
        r.reuse_enabled &&
        r.wall.panel_type === panel_type &&
        casefold(colorOf(r.wall)) === color_key &&
        casefold(strip(r.wall.thickness || '')) === thick_key &&
        r.wall.sheet_width === sw &&
        r.wall.sheet_height === sh,
    )
    if (!matching.length) continue
    const color = colorOf(matching[0].wall)
    const thickDisp = strip(matching[0].wall.thickness || '')
    const { sheetCount, placements, sheetLayouts } = packWithTraceDetailed(items, sw, sh)
    const rawArea = (sheetCount * sw * sh) / SQFT_DIVISOR
    const laidArea = pySum(
      matching.map((r) => r.piece_rects.filter((p) => !p[4]).reduce((s, p) => s + p[5], 0) / SQFT_DIVISOR),
    )
    setGroup([color, panel_type, [sw, sh], thickDisp], {
      color,
      panel_type,
      sheet_width: sw,
      sheet_height: sh,
      pool_note: null,
      sheets: sheetCount,
      raw_area: rawArea,
      laid_area: laidArea,
      wall_refs: [...new Set(items.map((i) => i.wall))].join(', '),
      sheet_layouts: sheetLayouts,
      thickness: thickDisp,
      reuse_enabled: true,
    })
    for (const placement of placements) {
      const destRow = matching.find((r) => r.identity === placement.destination_wall)
      reuseLog.push({
        panel_type,
        color,
        thickness: thickDisp,
        raw_size: `${sw} x ${sh}`,
        floor: destRow ? destRow.wall.floor : '',
        room: destRow ? destRow.wall.room : '',
        ...placement,
      })
    }
    for (const row of matching) {
      row.wall_sheet_count += placements.filter(
        (p) => p.destination_wall === row.identity && p.status === 'Original sheet allocation',
      ).length
      row.reuse_count = placements.filter(
        (p) => p.destination_wall === row.identity && p.status !== 'Original sheet allocation',
      ).length
    }
    addToSize(sw, sh, sheetCount, rawArea, laidArea)
  }

  for (const [note, pools] of [
    ['Direct allocation', directGroups],
    ['Full-sheet deduction cuts', fullSheetGroups],
  ] as const) {
    for (const data of pools.values()) {
      // A separate pool, so offcut reuse can never use a sheet kept for an L/U-shaped cut.
      setGroup([data.color_display, data.panel_type, [data.sw, data.sh], data.thickness, note], {
        color: data.color_display,
        panel_type: data.panel_type,
        sheet_width: data.sw,
        sheet_height: data.sh,
        pool_note: note,
        sheets: data.sheets,
        raw_area: data.raw_area,
        laid_area: data.laid_area,
        wall_refs: data.wall_refs.join(', '),
        sheet_layouts: data.sheet_layouts,
        thickness: data.thickness,
        reuse_enabled: false,
      })
      addToSize(data.sw, data.sh, data.sheets, data.raw_area, data.laid_area)
    }
  }

  const groupList = [...groups.values()]
  const { summaries, details } = calculateFabricLayout(
    rows.map((r) => ({ wall: r.wall, pieceSizes: r.piece_sizes })),
    fabricMaster,
  )
  return {
    rows,
    groups: groupList,
    by_size: [...bySize.values()],
    total_sheets: groupList.reduce((sum, g) => sum + g.sheets, 0),
    total_raw_area: pySum(groupList.map((g) => g.raw_area)),
    total_laid_area: pySum(rows.map((r) => r.laid_area)),
    reuse_log: reuseLog,
    fabric_summary: summaries,
    fabric_details: details,
  }
}
