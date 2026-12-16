// Sheet and fabric-roll nesting: 2D guillotine packing with fixed orientation (no rotation, no kerf).
// A line-by-line port of the RAMA desktop app (v1.34); several orderings and fit rules are tried
// and the best plan wins, so tie-breaks must follow the original exactly.
import 'server-only'

import { pyCompare, sortedBy, type PyValue } from './py.ts'
import { EstimateError, type Rect } from './types.ts'

export type AllocationStatus =
  | 'Original sheet allocation'
  | 'Offcut reused from another wall'
  | 'Offcut reused within same wall'
  | 'Full sheet consumed - irregular deduction cut'

export interface Placement {
  sheet: number
  source_wall: string
  destination_wall: string
  panel_size: string
  status: AllocationStatus
  x: number
  y: number
  width: number
  height: number
}

export interface SheetLayout {
  sheet_no: number
  width: number
  height: number
  owner: string
  placed: Placement[]
  free: Rect[]
  utilization_pct: number
}

export interface PackItem {
  size: [number, number]
  wall: string
}

/** Joins neighbouring free rectangles that share a whole edge. */
export function mergeFreeRects(freeRects: readonly Rect[]): Rect[] {
  let merged = true
  let rects: Rect[] = freeRects.map((r) => [...r] as Rect)
  while (merged && rects.length > 1) {
    merged = false
    const out: Rect[] = []
    const used = Array<boolean>(rects.length).fill(false)
    for (let i = 0; i < rects.length; i++) {
      if (used[i]) continue
      let [ax, ay, aw, ah] = rects[i]
      for (let j = i + 1; j < rects.length; j++) {
        if (used[j]) continue
        const [bx, by, bw, bh] = rects[j]
        if (ay === by && ah === bh && (ax + aw === bx || bx + bw === ax)) {
          const nx = Math.min(ax, bx)
          ax = nx
          aw = aw + bw
          used[j] = true
          merged = true
        } else if (ax === bx && aw === bw && (ay + ah === by || by + bh === ay)) {
          const ny = Math.min(ay, by)
          ay = ny
          ah = ah + bh
          used[j] = true
          merged = true
        }
      }
      out.push([ax, ay, aw, ah])
    }
    rects = out
  }
  return rects
}

export type SplitMode = 'h' | 'v' | 'shorter_leftover' | 'longer_leftover' | 'max_area'

/** The free rectangles left after placing rw x rh in the corner of a free rectangle. */
export function guillotineSplitRects(
  fx: number,
  fy: number,
  fw: number,
  fh: number,
  rw: number,
  rh: number,
  splitMode: SplitMode,
): Rect[] {
  const rightW = fw - rw
  const bottomH = fh - rh
  if (rightW === 0 && bottomH === 0) return []
  if (rightW === 0) return [[fx, fy + rh, fw, bottomH]]
  if (bottomH === 0) return [[fx + rw, fy, rightW, fh]]

  // Horizontal split: right strip is rightW x rh, bottom strip is fw x bottomH.
  const hPair: Rect[] = [
    [fx + rw, fy, rightW, rh],
    [fx, fy + rh, fw, bottomH],
  ]
  // Vertical split: right strip is rightW x fh, bottom strip is rw x bottomH.
  const vPair: Rect[] = [
    [fx + rw, fy, rightW, fh],
    [fx, fy + rh, rw, bottomH],
  ]
  if (splitMode === 'h') return hPair
  if (splitMode === 'v') return vPair
  if (splitMode === 'shorter_leftover') return rightW < bottomH ? hPair : vPair
  if (splitMode === 'longer_leftover') return rightW >= bottomH ? hPair : vPair
  // max_area: keep the largest single leftover rectangle.
  const hMax = Math.max(rightW * rh, fw * bottomH)
  const vMax = Math.max(rightW * fh, rw * bottomH)
  return hMax >= vMax ? hPair : vPair
}

type FitMode = 'bssf' | 'baf'

interface WorkSheet {
  owner: string
  free: Rect[]
  placed: Placement[]
}

function runGuillotinePack(
  items: readonly PackItem[],
  sheetWidth: number,
  sheetHeight: number,
  fitMode: FitMode,
  splitMode: SplitMode,
): { objective: PyValue[]; sheets: WorkSheet[]; placements: Placement[] } {
  const sheets: WorkSheet[] = []
  const placements: Placement[] = []
  for (const item of items) {
    const [rw, rh] = item.size
    const wallRef = item.wall
    let best: { score: number[]; si: number; fi: number; fx: number; fy: number; fw: number; fh: number } | null = null
    for (let si = 0; si < sheets.length; si++) {
      const free = sheets[si].free
      for (let fi = 0; fi < free.length; fi++) {
        const [fx, fy, fw, fh] = free[fi]
        if (rw <= fw && rh <= fh) {
          const score =
            fitMode === 'bssf'
              ? [Math.min(fw - rw, fh - rh), Math.max(fw - rw, fh - rh), si, fy, fx]
              : [fw * fh - rw * rh, Math.min(fw - rw, fh - rh), si, fy, fx]
          if (best === null || pyCompare(score, best.score) < 0) best = { score, si, fi, fx, fy, fw, fh }
        }
      }
    }
    if (best === null) {
      const si = sheets.length
      const freeAfter = guillotineSplitRects(0, 0, sheetWidth, sheetHeight, rw, rh, splitMode)
      const placed: Placement = {
        sheet: si + 1,
        source_wall: wallRef,
        destination_wall: wallRef,
        panel_size: `${rw} x ${rh}`,
        status: 'Original sheet allocation',
        x: 0,
        y: 0,
        width: rw,
        height: rh,
      }
      sheets.push({ owner: wallRef, free: freeAfter, placed: [placed] })
      placements.push(placed)
    } else {
      const { si, fi, fx, fy, fw, fh } = best
      const sheet = sheets[si]
      sheet.free.splice(fi, 1)
      const sourceWall = sheet.owner
      const placed: Placement = {
        sheet: si + 1,
        source_wall: sourceWall,
        destination_wall: wallRef,
        panel_size: `${rw} x ${rh}`,
        status: sourceWall !== wallRef ? 'Offcut reused from another wall' : 'Offcut reused within same wall',
        x: fx,
        y: fy,
        width: rw,
        height: rh,
      }
      sheet.placed.push(placed)
      placements.push(placed)
      const newRects = guillotineSplitRects(fx, fy, fw, fh, rw, rh, splitMode)
      if (newRects.length) sheet.free = mergeFreeRects([...sheet.free, ...newRects])
    }
  }

  const freeAreas = sheets.flatMap((s) => s.free.map(([, , fw, fh]) => fw * fh))
  const maxFree = freeAreas.length ? Math.max(...freeAreas) : 0
  // Python adds these squares as exact integers; BigInt keeps the comparison exact here too.
  const sumSqFree = freeAreas.reduce((sum, a) => sum + BigInt(a) * BigInt(a), BigInt(0))
  const crossSwitches = placements.filter((p) => p.status === 'Offcut reused from another wall').length
  const objective: PyValue[] = [sheets.length, -maxFree, -sumSqFree, crossSwitches]
  return { objective, sheets, placements }
}

/** Packs panel pieces onto as few raw sheets as possible and records where every piece came from. */
export function packWithTraceDetailed(
  items: readonly PackItem[],
  sheetWidth: number,
  sheetHeight: number,
): { sheetCount: number; placements: Placement[]; sheetLayouts: SheetLayout[] } {
  if (!items.length) return { sheetCount: 0, placements: [], sheetLayouts: [] }
  for (const item of items) {
    const [rw, rh] = item.size
    if (rw > sheetWidth || rh > sheetHeight) {
      throw new EstimateError(
        `Panel section ${rw} x ${rh} mm is larger than raw sheet ${sheetWidth} x ${sheetHeight} mm. Select a larger raw material size.`,
      )
    }
  }

  const indexed = items.map((item, i) => ({ i, item }))
  type Indexed = (typeof indexed)[number]
  const area = (x: Indexed) => x.item.size[0] * x.item.size[1]
  const orderings: Indexed[][] = [
    sortedBy(indexed, (x) => [-area(x), -Math.max(...x.item.size), -x.item.size[1], x.i]),
    sortedBy(indexed, (x) => [-Math.max(...x.item.size), -Math.min(...x.item.size), -area(x), x.i]),
    sortedBy(indexed, (x) => [-x.item.size[1], -x.item.size[0], x.i]),
    sortedBy(indexed, (x) => [-x.item.size[0], -x.item.size[1], x.i]),
    sortedBy(indexed, (x) => [-(x.item.size[0] + x.item.size[1]), -area(x), x.i]),
    indexed,
  ]
  const fits: FitMode[] = ['bssf', 'baf']
  const splits: SplitMode[] = ['max_area', 'shorter_leftover', 'h', 'v']
  const strategies: [Indexed[], FitMode, SplitMode][] =
    items.length <= 250
      ? orderings.flatMap((ord) =>
          fits.flatMap((fit) => splits.map((split): [Indexed[], FitMode, SplitMode] => [ord, fit, split])),
        )
      : [
          [orderings[0], 'bssf', 'max_area'],
          [orderings[0], 'baf', 'shorter_leftover'],
          [orderings[1], 'bssf', 'max_area'],
          [orderings[2], 'bssf', 'h'],
          [orderings[3], 'bssf', 'v'],
        ]

  let best: ReturnType<typeof runGuillotinePack> | null = null
  for (const [ord, fit, split] of strategies) {
    const result = runGuillotinePack(
      ord.map((x) => x.item),
      sheetWidth,
      sheetHeight,
      fit,
      split,
    )
    if (best === null || pyCompare(result.objective, best.objective) < 0) best = result
  }

  const sheetLayouts = best!.sheets.map((sheet, idx): SheetLayout => {
    const usedArea = sheet.placed.reduce((sum, p) => sum + p.width * p.height, 0)
    const totalArea = sheetWidth * sheetHeight
    return {
      sheet_no: idx + 1,
      width: sheetWidth,
      height: sheetHeight,
      owner: sheet.owner,
      placed: sheet.placed,
      free: sheet.free,
      utilization_pct: totalArea ? (usedArea / totalArea) * 100.0 : 0.0,
    }
  })
  return { sheetCount: best!.sheets.length, placements: best!.placements, sheetLayouts }
}

export interface RollPiece {
  name: string
  color: string
  roll_width: number
  cut_width: number
  cut_height: number
  panel_size: string
  wall: string
}

/** One piece on the roll: [piece, x across the roll, y along the roll, strip number, unused width]. */
export type RollPlacement = [RollPiece, number, number, number, number]

/** Packs fabric pieces across a fixed-width roll, keeping the used length as short as possible. */
export function packRollGuillotine(
  pieces: readonly RollPiece[],
  rollWidth: number,
  splitMode: SplitMode,
): { length: number; placed: RollPlacement[] } {
  let currentLength = 0
  let freeRects: Rect[] = []
  const placed: RollPlacement[] = []
  let stripCounter = 0
  for (const piece of pieces) {
    const cw = piece.cut_width
    const ch = piece.cut_height
    let best: { score: number[]; fi: number; fx: number; fy: number; fw: number; fh: number } | null = null
    for (let fi = 0; fi < freeRects.length; fi++) {
      const [fx, fy, fw, fh] = freeRects[fi]
      if (cw <= fw && ch <= fh) {
        const score = [fy, Math.min(fw - cw, fh - ch), fx]
        if (best === null || pyCompare(score, best.score) < 0) best = { score, fi, fx, fy, fw, fh }
      }
    }
    if (best !== null) {
      const { fi, fx, fy, fw, fh } = best
      freeRects.splice(fi, 1)
      placed.push([piece, fx, fy, stripCounter, fw - cw])
      const newRects = guillotineSplitRects(fx, fy, fw, fh, cw, ch, splitMode)
      if (newRects.length) freeRects = mergeFreeRects([...freeRects, ...newRects])
    } else {
      stripCounter += 1
      const fy = currentLength
      currentLength += ch
      const remW = rollWidth - cw
      placed.push([piece, 0, fy, stripCounter, remW])
      if (remW > 0) freeRects = mergeFreeRects([...freeRects, [cw, fy, remW, ch]])
    }
  }
  return { length: currentLength, placed }
}
