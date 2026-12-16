// Fabric roll plan: every fabric-wrapped piece gets a wrap allowance on each side, then pieces of the
// same fabric, colour and roll width are nested on the roll. Port of the RAMA desktop app (v1.34).
import 'server-only'

import { wallIdentity } from './layout.ts'
import { packRollGuillotine, type RollPiece, type RollPlacement, type SplitMode } from './packing.ts'
import { casefold, sortedBy, strip } from './py.ts'
import { EstimateError, type Wall } from './types.ts'

export interface FabricSummary {
  fabric_name: string
  color: string
  roll_width: number
  length_m: number
  length_mm: number
  piece_count: number
  efficiency_pct: number
}

export interface FabricDetail {
  fabric_name: string
  color: string
  roll_width: number
  strip: number
  position_x: number
  position_y: number
  strip_height: number
  cut_width: number
  cut_height: number
  cut_size: string
  panel_size: string
  wall: string
  unused_width: number
}

/** Fabric wrap per side: Arcstick A slats are thin, so they need less. */
export function fabricWrap(panelType: string): number {
  return panelType === 'Arcstick A' ? 30 : 60
}

export function calculateFabricLayout(
  rows: readonly { wall: Wall; pieceSizes: [number, number][] }[],
  fabricMaster: Readonly<Record<string, number>>,
): { summaries: FabricSummary[]; details: FabricDetail[] } {
  const grouped = new Map<string, RollPiece[]>()
  for (const row of rows) {
    const wall = row.wall
    if (!wall.has_fabric) continue
    const name = strip(wall.fabric_name)
    const color = strip(wall.color) || strip(wall.project_color)
    if (!name) throw new EstimateError(`${wall.floor} / ${wall.room} / ${wall.reference}: select a fabric name.`)
    if (!Object.prototype.hasOwnProperty.call(fabricMaster, name)) {
      throw new EstimateError(`Fabric '${name}' is missing from Fabric Master.`)
    }
    const rollWidth = Math.trunc(Number(fabricMaster[name]))
    const key = JSON.stringify([casefold(name), casefold(color), rollWidth])
    const buffer = fabricWrap(wall.panel_type)
    for (const [pw, ph] of row.pieceSizes) {
      const cutW = pw + 2 * buffer
      const cutH = ph + 2 * buffer
      if (cutW > rollWidth) {
        throw new EstimateError(
          `Fabric piece ${cutW} x ${cutH} mm for ${wall.reference} exceeds ${name} roll width ${rollWidth} mm. Rotation is not allowed.`,
        )
      }
      if (!grouped.has(key)) grouped.set(key, [])
      grouped.get(key)!.push({
        name,
        color,
        roll_width: rollWidth,
        cut_width: cutW,
        cut_height: cutH,
        panel_size: `${pw} x ${ph}`,
        wall: wallIdentity(wall),
      })
    }
  }

  const summaries: FabricSummary[] = []
  const details: FabricDetail[] = []
  for (const pieces of grouped.values()) {
    const rollWidth = pieces[0].roll_width
    const indexed = pieces.map((p, i) => ({ i, p }))
    const orderings = [
      sortedBy(indexed, (x) => [-x.p.cut_height, -x.p.cut_width, x.p.wall, x.i]),
      sortedBy(indexed, (x) => [-x.p.cut_width * x.p.cut_height, -x.p.cut_height, x.i]),
      sortedBy(indexed, (x) => [-x.p.cut_width, -x.p.cut_height, x.i]),
      sortedBy(indexed, (x) => [
        -Math.max(x.p.cut_width, x.p.cut_height),
        -Math.min(x.p.cut_width, x.p.cut_height),
        x.i,
      ]),
    ]
    let bestLen: number | null = null
    let bestPlaced: RollPlacement[] = []
    const splits: SplitMode[] = ['max_area', 'h', 'v', 'shorter_leftover']
    for (const ord of orderings) {
      const ordPieces = ord.map((x) => x.p)
      for (const split of splits) {
        const { length, placed } = packRollGuillotine(ordPieces, rollWidth, split)
        if (bestLen === null || length < bestLen) {
          bestLen = length
          bestPlaced = placed
        }
      }
    }

    const fabricName = pieces[0].name
    const panelColor = pieces[0].color
    const usedArea = pieces.reduce((sum, p) => sum + p.cut_width * p.cut_height, 0)
    const length = bestLen ?? 0
    const rollArea = length ? rollWidth * length : 0
    summaries.push({
      fabric_name: fabricName,
      color: panelColor,
      roll_width: rollWidth,
      length_m: length / 1000.0,
      length_mm: length,
      piece_count: pieces.length,
      efficiency_pct: rollArea ? (usedArea / rollArea) * 100.0 : 0.0,
    })
    for (const [piece, px, py, stripNo, remW] of bestPlaced) {
      details.push({
        fabric_name: fabricName,
        color: panelColor,
        roll_width: rollWidth,
        strip: stripNo,
        position_x: px,
        position_y: py,
        strip_height: piece.cut_height,
        cut_width: piece.cut_width,
        cut_height: piece.cut_height,
        cut_size: `${piece.cut_width} x ${piece.cut_height}`,
        panel_size: piece.panel_size,
        wall: piece.wall,
        unused_width: remW,
      })
    }
  }
  return { summaries, details }
}
