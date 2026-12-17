import 'server-only'

import ExcelJS from 'exceljs'
import { MAX_RAW_WIDTH, customProductSize, fabricDisplay, type Catalog } from '../engine/catalog.ts'
import { validateDeductions, wholeMm } from '../engine/layout.ts'
import { casefold, strip } from '../engine/py.ts'
import { EstimateError, type ColorlineMapping, type Deduction, type ProjectDoc, type Wall } from '../engine/types.ts'

// Import from the desktop app's Excel template: sheets "Project Info", "Walls", "Deductions" and an
// optional "Fabric Master". Same columns, checks and messages as the desktop app's Import Excel.

const WALL_HEADERS = [
  'Floor',
  'Room',
  'Wall Reference',
  'Wall Width (mm)',
  'Wall Height (mm)',
  'Panel Type',
  'Color',
  'Raw Sheet Width (mm)',
  'Raw Sheet Height (mm)',
  'Installation Method',
]
const OPTIONAL_WALL_HEADERS = ['Fabric Layer', 'Fabric Name', 'Fabric Color (not used)']
const DEDUCTION_HEADERS = [
  'Floor',
  'Room',
  'Wall Reference',
  'Deduction Name',
  'Width (mm)',
  'Height (mm)',
  'Distance from Left Edge (mm)',
  'Distance from Bottom Edge (mm)',
]
const FABRIC_HEADERS = ['Fabric Name', 'Roll Width (mm)']

type Cell = string | number | boolean | null

/** A cell's value as the desktop app sees it (formula results, plain text from rich text). */
function cellValue(v: ExcelJS.CellValue): Cell {
  if (v === null || v === undefined) return null
  if (typeof v === 'string' || typeof v === 'number' || typeof v === 'boolean') return v
  if (v instanceof Date) return v.toISOString()
  if (typeof v === 'object') {
    if ('result' in v) return cellValue((v as ExcelJS.CellFormulaValue).result as ExcelJS.CellValue)
    if ('richText' in v) return (v as ExcelJS.CellRichTextValue).richText.map((r) => r.text).join('')
    if ('text' in v) return String((v as ExcelJS.CellHyperlinkValue).text)
    if ('error' in v) return null
  }
  return String(v)
}

/** str(x or "") from the desktop app. */
const text = (v: Cell): string => (v === null || v === '' || v === 0 || v === false ? '' : String(v))

function rowValues(ws: ExcelJS.Worksheet, r: number, count: number): Cell[] {
  const row = ws.getRow(r)
  return Array.from({ length: count }, (_, i) => cellValue(row.getCell(i + 1).value))
}

export interface ImportedProject {
  name: string
  location: string
  doc: ProjectDoc
  preview: { floors: number; rooms: number; walls: number; deductions: number }
}

export async function importExcel(buffer: ArrayBuffer, catalog: Catalog): Promise<ImportedProject> {
  const wb = new ExcelJS.Workbook()
  try {
    await wb.xlsx.load(buffer)
  } catch {
    throw new EstimateError('This file could not be read as an Excel workbook (.xlsx).')
  }
  for (const required of ['Project Info', 'Walls', 'Deductions']) {
    if (!wb.getWorksheet(required)) throw new EstimateError(`Missing required worksheet: ${required}`)
  }
  const info = wb.getWorksheet('Project Info')!
  const name = strip(text(cellValue(info.getCell('B2').value)))
  const location = strip(text(cellValue(info.getCell('B3').value)))
  if (!name) throw new EstimateError('Project Info!B2 must contain a project name.')

  const ws = wb.getWorksheet('Walls')!
  const headers = rowValues(ws, 1, WALL_HEADERS.length)
  if (WALL_HEADERS.some((h, i) => headers[i] !== h)) {
    throw new EstimateError(
      'Walls worksheet headers do not match the standard template. Do not rename or reorder columns.',
    )
  }

  const fabricMaster: Record<string, number> = {}
  const fws = wb.getWorksheet('Fabric Master')
  if (fws) {
    const fh = rowValues(fws, 1, 2)
    if (fh[0] !== FABRIC_HEADERS[0] || fh[1] !== FABRIC_HEADERS[1]) {
      throw new EstimateError('Fabric Master headers must be Fabric Name and Roll Width (mm).')
    }
    for (let fr = 2; fr <= fws.rowCount; fr++) {
      const [fn, fwRaw] = rowValues(fws, fr, 2)
      if (fn === null && fwRaw === null) continue
      if (!strip(text(fn))) throw new EstimateError(`Fabric Master row ${fr}: fabric name is required.`)
      let fw: number
      try {
        fw = wholeMm(fwRaw, `Fabric Master row ${fr} roll width`)
      } catch {
        throw new EstimateError(`Fabric Master row ${fr}: roll width must be a whole number in mm.`)
      }
      if (fw <= 0) throw new EstimateError(`Fabric Master row ${fr}: roll width must be positive.`)
      const key = strip(String(fn))
      if (Object.keys(fabricMaster).some((k) => casefold(k) === casefold(key))) {
        throw new EstimateError(`Fabric Master row ${fr}: duplicate fabric name.`)
      }
      fabricMaster[key] = fw
    }
  }

  const walls: Wall[] = []
  const keys = new Set<string>()
  const maxCol = Math.min(ws.columnCount, 13)
  for (let rn = 2; rn <= ws.rowCount; rn++) {
    const vals = rowValues(ws, rn, maxCol)
    if (!vals.some((v) => v !== null)) continue
    while (vals.length < 13) vals.push(null)
    const [floor, room, ref, wwRaw, whRaw, ptypeRaw, color, swRaw, shRaw, methodRaw, fabricFlag, fabricName] = vals
    if (![floor, room, ref, ptypeRaw, color, methodRaw].every((x) => strip(text(x)))) {
      throw new EstimateError(
        `Walls row ${rn}: floor, room, wall reference, panel type, color and method are required.`,
      )
    }
    // Older names (e.g. "Plain Panel") are read as the catalogue's product.
    const product = catalog.find(strip(String(ptypeRaw)))
    if (!product) throw new EstimateError(`Walls row ${rn}: unsupported panel type '${String(ptypeRaw)}'.`)
    if (product.kind === 'piece')
      throw new EstimateError(`Walls row ${rn}: ${product.name} can't be added to walls yet.`)
    const ptype = product.name
    const cara = product.kind === 'cara'
    const custom = product.kind === 'custom'
    let method = String(methodRaw)
    if (method !== 'Equal Division' && method !== 'Continuous Layout')
      throw new EstimateError(`Walls row ${rn}: invalid installation method.`)
    let ww: number, wh: number, sw: number, sh: number
    try {
      ;[ww, wh, sw, sh] = [wwRaw, whRaw, swRaw, shRaw].map((x) => wholeMm(x, `Walls row ${rn} dimension`))
    } catch {
      throw new EstimateError(`Walls row ${rn}: dimensions must be whole numbers in mm.`)
    }
    if (Math.min(ww, wh, sw, sh) <= 0 || sw > MAX_RAW_WIDTH) {
      throw new EstimateError(
        `Walls row ${rn}: dimensions must be positive and raw sheet width cannot exceed ${MAX_RAW_WIDTH} mm.`,
      )
    }
    const key = [floor, room, ref].map((x) => casefold(strip(text(x)))).join('\u0000')
    if (keys.has(key)) throw new EstimateError(`Walls row ${rn}: duplicate wall reference in the same floor and room.`)
    const flag = casefold(strip(text(fabricFlag) || 'No'))
    if (!['yes', 'no', 'y', 'n', 'true', 'false', '1', '0'].includes(flag)) {
      throw new EstimateError(`Walls row ${rn}: Fabric Layer must be Yes or No.`)
    }
    let hasFabric = ['yes', 'y', 'true', '1'].includes(flag)
    if (catalog.needsFabric(ptype)) hasFabric = true
    if (hasFabric && !strip(text(fabricName)))
      throw new EstimateError(`Walls row ${rn}: fabric name is required when Fabric Layer is Yes.`)
    if (cara) method = 'Continuous Layout'
    if (custom) [sw, sh] = customProductSize(product)
    keys.add(key)
    const col = strip(String(color))
    walls.push({
      reference: strip(String(ref)),
      width: ww,
      height: wh,
      panel_type: ptype,
      color: col,
      sheet_width: sw,
      sheet_height: sh,
      room: strip(String(room)),
      floor: strip(String(floor)),
      method,
      reuse_enabled: !cara && !custom,
      deductions: [],
      has_fabric: hasFabric,
      fabric_name: strip(text(fabricName)),
      drawing_color_code: '',
      thickness: '',
      project_color: col,
      colorline_series: '',
      colorline_name: '',
    })
  }
  if (!walls.length) throw new EstimateError('No wall rows found in the Walls worksheet.')

  const dws = wb.getWorksheet('Deductions')!
  const dh = rowValues(dws, 1, DEDUCTION_HEADERS.length)
  if (DEDUCTION_HEADERS.some((h, i) => dh[i] !== h))
    throw new EstimateError('Deductions worksheet headers do not match the standard template.')
  const wallMap = new Map(walls.map((w) => [[w.floor, w.room, w.reference].map(casefold).join('\u0000'), w]))
  for (let rn = 2; rn <= dws.rowCount; rn++) {
    const vals = rowValues(dws, rn, 8)
    if (!vals.some((v) => v !== null)) continue
    const [floor, room, ref, dname, dw, dhh, left, bottom] = vals
    const key = [floor, room, ref].map((x) => casefold(strip(text(x)))).join('\u0000')
    const wall = wallMap.get(key)
    if (!wall) throw new EstimateError(`Deductions row ${rn}: matching wall not found in Walls worksheet.`)
    if ([dname, dw, dhh, left, bottom].some((v) => v === null)) {
      throw new EstimateError(
        `Deductions row ${rn}: all deduction fields and both positions are required; use 0 for an edge position.`,
      )
    }
    let d: Deduction
    try {
      d = {
        name: strip(String(dname)),
        width: wholeMm(dw, `Deductions row ${rn} width`),
        height: wholeMm(dhh, `Deductions row ${rn} height`),
        left: wholeMm(left, `Deductions row ${rn} left position`),
        bottom: wholeMm(bottom, `Deductions row ${rn} bottom position`),
      }
    } catch {
      throw new EstimateError(`Deductions row ${rn}: dimensions and positions must be whole millimeters.`)
    }
    wall.deductions.push(d)
  }
  for (const w of walls) {
    validateDeductions(w, w.deductions)
    if (w.has_fabric && !Object.prototype.hasOwnProperty.call(fabricMaster, w.fabric_name)) {
      throw new EstimateError(
        `Fabric '${w.fabric_name}' used by ${w.reference} is missing from Fabric Master worksheet.`,
      )
    }
  }

  // Each distinct colour becomes a Colorline Master entry (IMP-01, IMP-02…) so the walls stay editable.
  const mappings: ColorlineMapping[] = []
  const byColor = new Map<string, ColorlineMapping>()
  for (const colorName of new Set(walls.filter((w) => !catalog.isCustom(w.panel_type)).map((w) => w.color))) {
    const record = {
      drawing_code: `IMP-${String(mappings.length + 1).padStart(2, '0')}`,
      thickness: '9',
      project_color: colorName,
      series: '',
      colorline_name: '',
    }
    mappings.push(record)
    byColor.set(casefold(colorName), record)
  }
  for (const w of walls) {
    if (catalog.isCustom(w.panel_type)) continue
    const mapped = byColor.get(casefold(w.project_color || w.color))
    if (mapped) {
      w.drawing_color_code = mapped.drawing_code
      w.thickness = mapped.thickness
      w.project_color = mapped.project_color
    }
  }

  const floors = [...new Set(walls.map((w) => w.floor))].map((n) => ({ name: n }))
  const roomPairs = [
    ...new Map(walls.map((w) => [JSON.stringify([w.floor, w.room]), [w.floor, w.room] as const])).values(),
  ]
  const doc: ProjectDoc = {
    floors,
    rooms: roomPairs.map(([floor, room]) => ({ name: room, floor, method: 'Equal Division' })),
    walls,
    current_method: 'Equal Division',
    reuse: 'Yes',
    fabric_master: fabricMaster,
    colorline_mappings: mappings,
    fabric_color_mappings: [],
  }
  return {
    name,
    location,
    doc,
    preview: {
      floors: floors.length,
      rooms: roomPairs.length,
      walls: walls.length,
      deductions: walls.reduce((s, w) => s + w.deductions.length, 0),
    },
  }
}

function listNames(products: readonly { name: string }[]): string {
  const names = products.map((p) => p.name)
  return names.length > 1
    ? `${names.slice(0, -1).join(', ')} and ${names.at(-1)}`
    : (names[0] ?? 'Made-to-size products')
}

/** A blank workbook with the sheets and headers the import expects, plus an example row. */
export async function buildImportTemplate(catalog: Catalog): Promise<Buffer> {
  const products = catalog.wallProducts
  const sheetProduct = products.find((p) => p.kind === 'sheet' && !p.fabricRequired) ?? products[0]
  const fabricProduct = products.find((p) => p.kind === 'sheet' && p.fabricRequired) ?? sheetProduct
  const [category, headings] = Object.entries(catalog.fabrics)[0] ?? ['A+', { Soho: ['100'] }]
  const [heading, codes] = Object.entries(headings)[0] ?? ['Soho', ['100']]
  const exampleFabric = fabricDisplay(category, heading, codes[0] ?? '100')
  const firstSize = (p: typeof sheetProduct) => [p?.sizes[0]?.width ?? 1220, p?.sizes[0]?.height ?? 2740]
  const wb = new ExcelJS.Workbook()
  wb.creator = 'RAMA'
  const head = (ws: ExcelJS.Worksheet, headers: string[], widths: number[]) => {
    ws.addRow(headers)
    ws.getRow(1).font = { bold: true }
    ws.getRow(1).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF4C542' } }
    widths.forEach((w, i) => (ws.getColumn(i + 1).width = w))
    ws.views = [{ state: 'frozen', ySplit: 1 }]
  }
  const info = wb.addWorksheet('Project Info')
  info.getColumn(1).width = 18
  info.getColumn(2).width = 40
  info.getCell('A1').value = 'Field'
  info.getCell('B1').value = 'Value'
  info.getRow(1).font = { bold: true }
  info.getCell('A2').value = 'Project Name'
  info.getCell('B2').value = 'Example Office'
  info.getCell('A3').value = 'Location'
  info.getCell('B3').value = 'Mumbai'

  const walls = wb.addWorksheet('Walls')
  head(walls, [...WALL_HEADERS, ...OPTIONAL_WALL_HEADERS], [14, 14, 16, 16, 16, 16, 16, 20, 21, 20, 13, 34, 22])
  walls.addRow([
    'Ground Floor',
    'Boardroom',
    'W1',
    4800,
    2700,
    sheetProduct?.name ?? '',
    'Ivory',
    ...firstSize(sheetProduct),
    'Equal Division',
    'No',
    '',
    '',
  ])
  walls.addRow([
    'Ground Floor',
    'Boardroom',
    'W2',
    3000,
    2700,
    fabricProduct?.name ?? '',
    'Grey',
    ...firstSize(fabricProduct),
    'Equal Division',
    'Yes',
    exampleFabric,
    '',
  ])
  // Lists, so people pick valid values in Excel. Products sit on a hidden sheet: an inline list is
  // limited to 255 characters.
  const lists = wb.addWorksheet('Lists', { state: 'hidden' })
  products.forEach((p, i) => (lists.getCell(i + 1, 1).value = p.name))
  const productRange = `Lists!$A$1:$A$${Math.max(products.length, 1)}`
  for (let r = 2; r <= 1000; r++) {
    walls.getCell(r, 6).dataValidation = { type: 'list', allowBlank: true, formulae: [productRange] }
    walls.getCell(r, 10).dataValidation = {
      type: 'list',
      allowBlank: true,
      formulae: ['"Equal Division,Continuous Layout"'],
    }
    walls.getCell(r, 11).dataValidation = { type: 'list', allowBlank: true, formulae: ['"Yes,No"'] }
  }

  const deds = wb.addWorksheet('Deductions')
  head(deds, DEDUCTION_HEADERS, [14, 14, 16, 18, 12, 12, 26, 28])
  deds.addRow(['Ground Floor', 'Boardroom', 'W1', 'Door', 1000, 2100, 600, 0])

  const fab = wb.addWorksheet('Fabric Master')
  head(fab, FABRIC_HEADERS, [36, 18])
  fab.addRow([exampleFabric, 1500])

  const notes = wb.addWorksheet('How to fill this in')
  notes.getColumn(1).width = 110
  ;[
    'RAMA import template. Keep the sheet names and the header rows exactly as they are.',
    'Walls: one row per wall. All sizes are whole millimetres. Raw sheet width cannot exceed 1220 mm.',
    `Panel Type must be one of: ${products.map((p) => p.name).join(', ')}.`,
    `${listNames(products.filter((p) => p.kind === 'custom'))} are made to size: they ignore the raw sheet size and always need a fabric. Cara designs are always laid continuously.`,
    'Fabric Layer: Yes or No. Fabric Name must match a row in the Fabric Master sheet.',
    'Deductions: openings such as doors and windows. Distances are from the wall’s left and bottom edges; use 0 at an edge.',
    'Every colour becomes a drawing code (IMP-01, IMP-02…) with 9 mm thickness. Change them under Colours & fabrics after importing.',
  ].forEach((line, i) => (notes.getCell(i + 1, 1).value = line))

  return Buffer.from(await wb.xlsx.writeBuffer())
}
