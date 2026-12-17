// Wall geometry: how a wall is divided into bays and height rows, and how openings (deductions)
// cut the panels. A line-by-line port of the RAMA desktop app (v1.34). This part has no pricing
// or packing logic, so the browser uses it too, to draw walls while they are being entered.

import type { Catalog } from './catalog.ts'
import { casefold, divmod, strip } from './py.ts'
import { EstimateError, type ColorlineMapping, type Deduction, type PieceRect, type Rect, type Wall } from './types.ts'

export function wallIdentity(wall: Pick<Wall, 'floor' | 'room' | 'reference'>): string {
  return `${wall.floor} / ${wall.room} / ${wall.reference}`
}

/** Cara designs are always laid continuously, whatever the wall says. */
export function effectiveMethod(wall: Pick<Wall, 'panel_type' | 'method'>, catalog: Catalog): string {
  return catalog.isCara(wall.panel_type) ? 'Continuous Layout' : wall.method
}

/** Bay widths (left to right), height sections (bottom to top) and the number of grid cells. */
export function wallLayout(wall: Wall, method: string, catalog: Catalog): [number[], number[], number] {
  const product = catalog.product(wall.panel_type)
  if (product.kind === 'piece') throw new EstimateError(`${product.name} can't be added to walls yet.`)
  const [sw, sh] = catalog.usableSize(wall.sheet_width, wall.sheet_height)
  if (product.kind === 'custom') {
    if (!product.limits) throw new EstimateError(`${product.name}: no size limits in the catalogue.`)
    const { minWidth, maxWidth, maxHeight } = product.limits
    let widths: number[]
    if (method === 'Equal Division') {
      const n = Math.ceil(wall.width / maxWidth)
      if (wall.width / n < minWidth) {
        throw new EstimateError(
          `${wall.panel_type}: equal division creates a panel narrower than ${minWidth} mm. Use Continuous Layout or adjust the wall width.`,
        )
      }
      const [q, r] = divmod(wall.width, n)
      widths = Array.from({ length: n }, (_, i) => q + (i < r ? 1 : 0))
    } else {
      const [n, rem] = divmod(wall.width, maxWidth)
      widths = Array<number>(n).fill(maxWidth)
      if (rem) {
        if (rem < minWidth && widths.length) {
          widths[widths.length - 1] -= minWidth - rem
          widths.push(minWidth)
        } else {
          widths.push(rem)
        }
      }
    }
    const heights: number[] = []
    let remaining = wall.height
    while (remaining > 0) {
      const h = Math.min(maxHeight, remaining)
      heights.push(h)
      remaining -= h
    }
    return [widths, heights, widths.length * heights.length]
  }

  let widths: number[]
  if (method === 'Equal Division') {
    // Exact integer division, so no bay can exceed the sheet width through rounding.
    const n = Math.ceil(wall.width / sw)
    const [q, r] = divmod(wall.width, n)
    widths = Array.from({ length: n }, (_, i) => q + (i < r ? 1 : 0))
  } else {
    const [n, rem] = divmod(wall.width, sw)
    widths = [...Array<number>(n).fill(sw), ...(rem ? [rem] : [])]
  }
  const heights: number[] = []
  let remaining = wall.height
  while (remaining > 0) {
    const h = Math.min(sh, remaining)
    heights.push(h)
    remaining -= h
  }
  return [widths, heights, widths.length * heights.length]
}

/** Every opening must have a size, sit fully inside the wall and not overlap another one. */
export function validateDeductions(
  wall: Pick<Wall, 'width' | 'height'>,
  deductions: readonly Deduction[],
): Deduction[] {
  const checked: Deduction[] = []
  for (const d of deductions) {
    if (d.width <= 0 || d.height <= 0) {
      throw new EstimateError(`${d.name}: deduction width and height must be positive.`)
    }
    if (d.left < 0 || d.bottom < 0 || d.left + d.width > wall.width || d.bottom + d.height > wall.height) {
      throw new EstimateError(`${d.name}: deduction must be fully inside wall boundaries.`)
    }
    for (const other of checked) {
      const apart =
        d.left + d.width <= other.left ||
        other.left + other.width <= d.left ||
        d.bottom + d.height <= other.bottom ||
        other.bottom + other.height <= d.bottom
      if (!apart) {
        throw new EstimateError(`Deduction '${d.name}' overlaps '${other.name}'. Adjust its position.`)
      }
    }
    checked.push(d)
  }
  return checked
}

/** Removes openings from a rectangle without counting any area twice. */
export function subtractOpeningsRects(rect: Rect, openings: readonly Rect[]): Rect[] {
  let pieces: Rect[] = [rect]
  for (const [ox, oy, ow, oh] of openings) {
    const next: Rect[] = []
    for (const [x, y, w, h] of pieces) {
      const ix1 = Math.max(x, ox)
      const iy1 = Math.max(y, oy)
      const ix2 = Math.min(x + w, ox + ow)
      const iy2 = Math.min(y + h, oy + oh)
      if (ix1 >= ix2 || iy1 >= iy2) {
        next.push([x, y, w, h])
        continue
      }
      // Left/right strips span the full height; top/bottom strips fill the opening's span.
      if (ix1 > x) next.push([x, y, ix1 - x, h])
      if (ix2 < x + w) next.push([ix2, y, x + w - ix2, h])
      if (iy1 > y) next.push([ix1, y, ix2 - ix1, iy1 - y])
      if (iy2 < y + h) next.push([ix1, iy2, ix2 - ix1, y + h - iy2])
    }
    pieces = next
  }
  return pieces.filter(([, , w, h]) => w > 0 && h > 0)
}

function rectanglesShareEdge(a: Rect, b: Rect): boolean {
  const [ax, ay, aw, ah] = a
  const [bx, by, bw, bh] = b
  const eps = 1e-7
  const verticalTouch = Math.abs(ax + aw - bx) <= eps || Math.abs(bx + bw - ax) <= eps
  const verticalOverlap = Math.min(ay + ah, by + bh) - Math.max(ay, by)
  const horizontalTouch = Math.abs(ay + ah - by) <= eps || Math.abs(by + bh - ay) <= eps
  const horizontalOverlap = Math.min(ax + aw, bx + bw) - Math.max(ax, bx)
  return (verticalTouch && verticalOverlap > eps) || (horizontalTouch && horizontalOverlap > eps)
}

/**
 * Groups rectangles that share an edge (a corner touch doesn't count).
 * Mirrors the desktop app's set-based walk: each group starts from the lowest index left.
 */
function connectedRectComponents(rects: readonly Rect[]): Rect[][] {
  const remaining = new Set(rects.map((_, i) => i))
  const components: Rect[][] = []
  while (remaining.size) {
    const seed = Math.min(...remaining)
    remaining.delete(seed)
    const stack = [seed]
    const component = [seed]
    while (stack.length) {
      const current = stack.pop()!
      const linked = [...remaining].sort((a, b) => a - b).filter((i) => rectanglesShareEdge(rects[current], rects[i]))
      for (const i of linked) {
        remaining.delete(i)
        stack.push(i)
        component.push(i)
      }
    }
    components.push(component.map((i) => rects[i]))
  }
  return components
}

/** Connected panel pieces left in one grid cell. An L/U-shaped piece needs a whole sheet. */
function panelCutComponents(rect: Rect, openings: readonly Rect[]): PieceRect[] {
  const cutRects = subtractOpeningsRects(rect, openings)
  return connectedRectComponents(cutRects).map((component) => {
    const minX = Math.min(...component.map((r) => r[0]))
    const minY = Math.min(...component.map((r) => r[1]))
    const maxX = Math.max(...component.map((r) => r[0] + r[2]))
    const maxY = Math.max(...component.map((r) => r[1] + r[3]))
    const width = maxX - minX
    const height = maxY - minY
    const netArea = component.reduce((sum, r) => sum + r[2] * r[3], 0)
    // A piece that doesn't fill its bounding box is an irregular cut (L/U shape, or around an opening).
    const irregular = netArea < width * height - 1e-6
    return [minX, minY, width, height, irregular, netArea]
  })
}

export interface PanelLayout {
  widths: number[]
  heights: number[]
  pieceRects: PieceRect[]
  pieceSizes: [number, number][]
  deductions: Deduction[]
}

/** The wall's bays and rows, and every panel piece left after cutting out the openings. */
export function wallPanelLayoutDetails(wall: Wall, method: string, catalog: Catalog): PanelLayout {
  const [widths, heights] = wallLayout(wall, method, catalog)
  const deductions = validateDeductions(wall, wall.deductions ?? [])
  const openings: Rect[] = deductions.map((d) => [d.left, d.bottom, d.width, d.height])
  const pieceRects: PieceRect[] = []
  let x = 0
  for (const bw of widths) {
    let y = 0
    for (const hh of heights) {
      const cell: Rect = [x, y, bw, hh]
      const cellOpenings = openings.filter(
        (op) => !(op[0] + op[2] <= x || x + bw <= op[0] || op[1] + op[3] <= y || y + hh <= op[1]),
      )
      pieceRects.push(...panelCutComponents(cell, cellOpenings))
      y += hh
    }
    x += bw
  }
  const pieceSizes = pieceRects.map(([, , w, h]): [number, number] => [w, h])
  return { widths, heights, pieceRects, pieceSizes, deductions }
}

/** Reads a size typed by a person: must be a whole number of millimetres. */
export function wholeMm(value: unknown, label: string): number {
  const text = typeof value === 'number' ? String(value) : strip(String(value ?? ''))
  const number = /^[+-]?(\d+\.?\d*|\.\d+)([eE][+-]?\d+)?$/.test(text) ? Number(text) : NaN
  if (!Number.isFinite(number) || !Number.isInteger(number)) {
    throw new EstimateError(`${label} must be a whole number in millimeters.`)
  }
  return number
}

/** How a colour mapping appears in the wall form: drawing code, then project colour. */
export function colorMappingDisplay(
  mapping: Pick<ColorlineMapping, 'drawing_code' | 'project_color'> | null | undefined,
): string {
  if (!mapping) return ''
  return `${strip(String(mapping.drawing_code ?? ''))}(${strip(String(mapping.project_color ?? ''))})`
}

/** Finds the Colorline Master row picked in the wall form; old projects may only name the colour. */
export function findProjectColorMapping(
  mappings: readonly ColorlineMapping[],
  selectedOption: string,
): ColorlineMapping | null {
  const selected = strip(selectedOption ?? '')
  if (!selected) return null
  const exact = mappings.filter((m) => casefold(colorMappingDisplay(m)) === casefold(selected))
  if (exact.length === 1) return exact[0]
  if (exact.length > 1) {
    throw new EstimateError('Duplicate Drawing Code found in Colorline Master. Each Drawing Code must be unique.')
  }
  const legacy = mappings.filter((m) => casefold(strip(String(m.project_color ?? ''))) === casefold(selected))
  if (legacy.length === 1) return legacy[0]
  if (legacy.length > 1) {
    throw new EstimateError(
      'This Project Color has multiple Drawing Codes. Select the combined Drawing Code (Project Color) option from the dropdown.',
    )
  }
  return null
}
