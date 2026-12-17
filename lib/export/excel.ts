import 'server-only'

import ExcelJS from 'exceljs'
import type { Catalog } from '../engine/catalog.ts'
import { pyRound, sortedBy, fixed } from '../engine/py.ts'
import type { ProjectDoc } from '../engine/types.ts'
import type { Calculation } from '../estimate-service.ts'
import { reportTimestamp } from './format.ts'

// The quantity workbook, laid out like the desktop app's export: five sheets, Senses yellow banners,
// light zebra rows, totals as live Excel formulas.

const YELLOW = 'FFCC00'
const HEADER_BG = 'FFF0A6'
const SUB_BG = 'FFFAE6'
const ZEBRA = 'FAFAFA'
const TOTAL_BG = 'FFF2B3'
const REUSE_ROW_BG = 'FFF6CC'
const INK = '202020'
const MUTED = '666666'
const FONT = 'Segoe UI'

const argb = (hex: string) => ({ argb: `FF${hex}` })
const fill = (hex: string): ExcelJS.Fill => ({ type: 'pattern', pattern: 'solid', fgColor: argb(hex) })
type Align = 'left' | 'center' | 'right'
type Value = string | number | null

function columnLetter(n: number): string {
  let s = ''
  while (n > 0) {
    const m = (n - 1) % 26
    s = String.fromCharCode(65 + m) + s
    n = Math.floor((n - 1) / 26)
  }
  return s
}

function setupSheet(
  wb: ExcelJS.Workbook,
  name: string,
  title: string,
  subtitle: string,
  headers: string[],
  widths: number[],
) {
  const sh = wb.addWorksheet(name, {
    properties: { tabColor: argb(YELLOW) },
    views: [{ state: 'frozen', ySplit: 4, showGridLines: false, zoomScale: 90 }],
    pageSetup: {
      orientation: 'landscape',
      paperSize: 9,
      fitToPage: true,
      fitToWidth: 1,
      fitToHeight: 0,
      margins: { left: 0.4, right: 0.4, top: 0.5, bottom: 0.5, header: 0.3, footer: 0.3 },
    },
  })
  const n = headers.length
  sh.mergeCells(1, 1, 1, n)
  const t = sh.getCell(1, 1)
  t.value = `  ${title}`
  t.font = { name: FONT, size: 14, bold: true, color: argb(INK) }
  t.alignment = { vertical: 'middle', horizontal: 'left' }
  for (let c = 1; c <= n; c++) {
    sh.getCell(1, c).fill = fill(YELLOW)
    sh.getCell(1, c).border = { bottom: { style: 'medium', color: argb(YELLOW) } }
  }
  sh.getRow(1).height = 30
  sh.mergeCells(2, 1, 2, n)
  const s = sh.getCell(2, 1)
  s.value = `  ${subtitle}`
  s.font = { name: FONT, size: 9.5, color: argb(MUTED) }
  s.fill = fill(SUB_BG)
  s.alignment = { vertical: 'middle', horizontal: 'left' }
  sh.getRow(2).height = 22
  sh.getRow(3).height = 8
  headers.forEach((h, i) => {
    const cell = sh.getCell(4, i + 1)
    cell.value = h
    cell.font = { name: FONT, size: 10, bold: true, color: argb(INK) }
    cell.fill = fill(HEADER_BG)
    cell.alignment = { wrapText: true, vertical: 'middle', horizontal: 'center' }
    cell.border = { top: { style: 'thin', color: argb('E5E7EB') }, bottom: { style: 'thin', color: argb('E6B800') } }
  })
  sh.getRow(4).height = 30
  widths.forEach((w, i) => (sh.getColumn(i + 1).width = w))
  return sh
}

function appendRows(sh: ExcelJS.Worksheet, rows: Value[][]): [number, number] {
  const start = 5
  rows.forEach((values, i) => {
    const row = sh.getRow(start + i)
    values.forEach((v, c) => (row.getCell(c + 1).value = v))
  })
  return [start, start + rows.length - 1]
}

function styleRows(
  sh: ExcelJS.Worksheet,
  start: number,
  end: number,
  colCount: number,
  align: Record<number, Align>,
  formats: Record<number, string> = {},
  rowFill?: (r: number) => string,
) {
  for (let r = start; r <= end; r++) {
    const bg = rowFill ? rowFill(r) : r % 2 === 0 ? ZEBRA : 'FFFFFF'
    let maxLines = 1
    for (let c = 1; c <= colCount; c++) {
      const cell = sh.getCell(r, c)
      cell.font = { name: FONT, size: 9.5, color: argb(INK) }
      cell.fill = fill(bg)
      cell.border = { bottom: { style: 'thin', color: argb('E5E7EB') } }
      cell.alignment = { horizontal: align[c] ?? 'left', vertical: 'middle', wrapText: true }
      if (formats[c]) cell.numFmt = formats[c]
      const text = cell.value == null ? '' : String(cell.value)
      const width = sh.getColumn(c).width ?? 14
      let lines = Math.max(1, Math.ceil(text.length / Math.max(1, width - 2)))
      if (text.includes('\n')) lines = Math.max(lines, text.split('\n').length)
      maxLines = Math.max(maxLines, lines)
    }
    sh.getRow(r).height = Math.max(21, Math.min(72, maxLines * 14 + 6))
  }
}

function styleTotalRow(
  sh: ExcelJS.Worksheet,
  r: number,
  colCount: number,
  align: Record<number, Align>,
  formats: Record<number, string>,
) {
  for (let c = 1; c <= colCount; c++) {
    const cell = sh.getCell(r, c)
    cell.font = { name: FONT, size: 10, bold: true, color: argb(INK) }
    cell.fill = fill(TOTAL_BG)
    cell.border = { top: { style: 'thin', color: argb('D6B12C') }, bottom: { style: 'double', color: argb(YELLOW) } }
    cell.alignment = { horizontal: align[c] ?? 'left', vertical: 'middle' }
    if (formats[c]) cell.numFmt = formats[c]
  }
  sh.getRow(r).height = 24
}

function note(sh: ExcelJS.Worksheet, r: number, text: string) {
  const cell = sh.getCell(r, 1)
  cell.value = text
  cell.font = { name: FONT, size: 8.5, italic: true, color: argb(MUTED) }
}

export async function buildExcel(
  project: { name: string; location: string },
  doc: ProjectDoc,
  calc: Calculation,
  catalog: Catalog,
  now = new Date(),
): Promise<Buffer> {
  const { estimate, salesRows, purchaseRows } = calc
  const generated = reportTimestamp(now)
  const subtitle = `Project: ${project.name}   •   Location: ${project.location || 'Not specified'}   •   Generated: ${generated}`
  const fabricMapping = new Map(doc.fabric_color_mappings.map((m) => [m.fabric_name, m]))
  const wb = new ExcelJS.Workbook()
  wb.creator = 'RAMA'
  wb.created = now

  // 1. Project Calculations
  const calcHeaders = [
    'Floor',
    'Room',
    'Design Layout',
    'Wall',
    'Width (mm)',
    'Height (mm)',
    'Product',
    'Drawing Code',
    'Color',
    'Thickness (mm)',
    'Raw material size (mm)',
    'Bays',
    'Bay widths (mm)',
    'Height sections bottom-to-top (mm)',
    'Total panels',
    'Wall-laid area (sq. ft.)',
    'Original sheet allocations',
    'Offcut reuse count',
    'Offcut reuse enabled',
    'Deduction count',
    'Deduction area (sq. ft.)',
    'Deduction details',
  ]
  const ws = setupSheet(
    wb,
    'Project Calculations',
    'RAMA  |  PROJECT CALCULATIONS',
    subtitle,
    calcHeaders,
    [15, 16, 18, 18, 12, 12, 16, 17, 19, 14, 21, 8, 22, 26, 12, 18, 17, 15, 16, 13, 18, 46],
  )
  const calcRows: Value[][] = estimate.rows.map((r) => {
    const w = r.wall
    const fm = fabricMapping.get(w.fabric_name)
    const projectColor = w.project_color || fm?.project_color || w.color
    const custom = catalog.isCustom(w.panel_type)
    return [
      w.floor,
      w.room,
      r.method,
      w.reference,
      w.width,
      w.height,
      w.panel_type,
      w.drawing_color_code || fm?.drawing_code || '',
      w.colorline_name || fm?.senses_color || projectColor,
      w.thickness || (custom ? '35mm' : ''),
      custom ? 'Custom' : `${w.sheet_width} x ${w.sheet_height}`,
      r.widths.length,
      r.widths.join(' + '),
      r.heights.join(' + '),
      r.panel_count,
      pyRound(r.laid_area, 3),
      r.wall_sheet_count,
      r.reuse_count,
      r.reuse_enabled ? 'Yes' : 'No',
      r.deductions.length,
      pyRound(r.deduction_area, 3),
      r.deductions.map((d) => `${d.name}: ${d.width}x${d.height} at left ${d.left}, bottom ${d.bottom}`).join('; ') ||
        'None',
    ]
  })
  const [c0, c1] = appendRows(ws, calcRows)
  if (calcRows.length) {
    const align: Record<number, Align> = {
      1: 'left',
      2: 'left',
      3: 'center',
      4: 'left',
      5: 'right',
      6: 'right',
      7: 'left',
      8: 'center',
      9: 'left',
      10: 'center',
      11: 'center',
      12: 'right',
      13: 'left',
      14: 'left',
      15: 'right',
      16: 'right',
      17: 'right',
      18: 'right',
      19: 'center',
      20: 'right',
      21: 'right',
      22: 'left',
    }
    const formats: Record<number, string> = {
      5: '#,##0',
      6: '#,##0',
      12: '#,##0',
      15: '#,##0',
      16: '#,##0.00',
      17: '#,##0',
      18: '#,##0',
      20: '#,##0',
      21: '#,##0.00',
    }
    styleRows(ws, c0, c1, calcHeaders.length, align, formats, (r) =>
      ws.getCell(r, 18).value ? REUSE_ROW_BG : r % 2 === 0 ? ZEBRA : 'FFFFFF',
    )
    ws.autoFilter = `A4:${columnLetter(calcHeaders.length)}${c1}`
    const tot = c1 + 1
    ws.getCell(tot, 1).value = 'TOTAL'
    for (const col of [15, 16, 17, 18, 20, 21]) {
      const L = columnLetter(col)
      ws.getCell(tot, col).value = { formula: `SUM(${L}${c0}:${L}${c1})` }
    }
    styleTotalRow(ws, tot, calcHeaders.length, align, formats)
    note(ws, tot + 1, 'Note: Soft gold rows highlight walls where panel pieces were allocated from reused offcuts.')
  }

  // 2. Sales Quantities
  const salesHeaders = [
    'Sr.no',
    'Product',
    'Drawing Code',
    'Raw Material Size (mm)',
    'Thickness',
    'Actual wall Laid Qty (sqm)',
    'Actual Material Qty (sqm)',
    'Wastage %',
  ]
  const sales = setupSheet(
    wb,
    'Sales Quantities',
    'RAMA  |  SALES QUANTITIES',
    subtitle,
    salesHeaders,
    [8, 20, 18, 22, 13, 23, 23, 13],
  )
  const [s0, s1] = appendRows(sales, salesRows)
  if (salesRows.length) {
    const align: Record<number, Align> = {
      1: 'center',
      2: 'left',
      3: 'center',
      4: 'center',
      5: 'center',
      6: 'right',
      7: 'right',
      8: 'right',
    }
    const formats: Record<number, string> = { 6: '#,##0.00', 7: '#,##0.00', 8: '0.0%' }
    styleRows(sales, s0, s1, salesHeaders.length, align, formats)
    sales.autoFilter = `A4:H${s1}`
    const tot = s1 + 1
    sales.getCell(tot, 2).value = 'TOTAL'
    sales.getCell(tot, 6).value = { formula: `SUM(F${s0}:F${s1})` }
    sales.getCell(tot, 7).value = { formula: `SUM(G${s0}:G${s1})` }
    sales.getCell(tot, 8).value = { formula: `IF(F${tot}>0,MAX(0,(G${tot}-F${tot})/F${tot}),0)` }
    styleTotalRow(sales, tot, salesHeaders.length, align, formats)
  }

  // 3. Purchase Forecast
  const purHeaders = [
    'Sr.no',
    'Raw Material',
    'Project Color',
    'Senses Color',
    'Raw Material Size (mm)',
    'Thickness (in mm)',
    'Unit',
    'Actual Qty Required',
    'Qty to be Ordered (+5%)',
  ]
  const purchase = setupSheet(
    wb,
    'Purchase Forecast',
    'RAMA  |  PURCHASE FORECAST',
    subtitle,
    purHeaders,
    [8, 16, 20, 20, 22, 16, 15, 19, 22],
  )
  const [p0, p1] = appendRows(purchase, purchaseRows)
  if (purchaseRows.length) {
    styleRows(purchase, p0, p1, purHeaders.length, {
      1: 'center',
      2: 'left',
      3: 'left',
      4: 'left',
      5: 'center',
      6: 'center',
      7: 'center',
      8: 'right',
      9: 'right',
    })
    for (let r = p0; r <= p1; r++) {
      const fmt = purchase.getCell(r, 7).value === 'Sheets' ? '#,##0' : '#,##0.000'
      purchase.getCell(r, 8).numFmt = fmt
      purchase.getCell(r, 9).numFmt = fmt
    }
    purchase.autoFilter = `A4:I${p1}`
    note(
      purchase,
      p1 + 2,
      'Note: Ordering quantities include a +5% contingency cushion (sheets rounded up to whole sheets; fabric in running meters).',
    )
  }

  // 4. Offcut Reuse Log
  const offHeaders = [
    'Floor',
    'Room',
    'Panel type',
    'Color',
    'Raw material size (mm)',
    'Raw sheet no.',
    'Source wall / first allocation',
    'Destination wall',
    'Panel section size (mm)',
    'Allocation status',
    'Report Generated On',
  ]
  const off = setupSheet(
    wb,
    'Offcut Reuse Log',
    'RAMA  |  OFFCUT REUSE LOG',
    subtitle,
    offHeaders,
    [15, 16, 17, 16, 21, 13, 30, 30, 21, 28, 21],
  )
  const statusFill: Record<string, string> = {
    'Original sheet allocation': 'FFF9DD',
    'Offcut reused from another wall': 'FFF2B3',
    'Offcut reused within same wall': 'FFE680',
  }
  const [o0, o1] = appendRows(
    off,
    estimate.reuse_log.map((i) => [
      i.floor,
      i.room,
      i.panel_type,
      i.color,
      i.raw_size,
      i.sheet,
      i.source_wall,
      i.destination_wall,
      i.panel_size,
      i.status,
      generated,
    ]),
  )
  if (estimate.reuse_log.length) {
    styleRows(
      off,
      o0,
      o1,
      offHeaders.length,
      {
        1: 'left',
        2: 'left',
        3: 'left',
        4: 'left',
        5: 'center',
        6: 'center',
        7: 'left',
        8: 'left',
        9: 'center',
        10: 'left',
        11: 'center',
      },
      {},
      (r) => statusFill[String(off.getCell(r, 10).value)] ?? 'FFE680',
    )
    off.autoFilter = `A4:K${o1}`
  }
  const legend = Math.max(o1, 4) + 2
  const legendLabel = off.getCell(legend, 1)
  legendLabel.value = 'Status Legend:'
  legendLabel.font = { name: FONT, size: 9.5, bold: true, color: argb(INK) }
  Object.entries(statusFill).forEach(([label, hex], i) => {
    const c = off.getCell(legend, i + 2)
    c.value = label
    c.font = { name: FONT, size: 9, color: argb(INK) }
    c.fill = fill(hex)
    c.alignment = { horizontal: 'center', vertical: 'middle', wrapText: true }
    c.border = { bottom: { style: 'thin', color: argb('E5E7EB') } }
  })

  // 5. Cutting & Fabric Plan
  const cpHeaders = [
    'Category',
    'Material / Product',
    'Color',
    'Raw Size / Roll Width',
    'Sheet / Strip #',
    'X (mm)',
    'Y (mm)',
    'Cut Size (mm)',
    'Panel Size (mm)',
    'Destination Wall',
    'Status / Utilization',
  ]
  const cut = setupSheet(
    wb,
    'Cutting & Fabric Plan',
    'RAMA  |  CUTTING & FABRIC PLAN',
    subtitle,
    cpHeaders,
    [13, 20, 18, 19, 13, 10, 10, 17, 17, 30, 28],
  )
  const cutRows: Value[][] = []
  for (const g of sortedBy(estimate.groups, (x) => x.key_repr)) {
    for (const sl of g.sheet_layouts) {
      for (const p of sl.placed) {
        cutRows.push([
          'Panel Sheet',
          g.panel_type,
          g.color,
          `${g.sheet_width} x ${g.sheet_height}`,
          sl.sheet_no,
          p.x,
          p.y,
          p.panel_size,
          p.panel_size,
          p.destination_wall,
          `${p.status} (${fixed(sl.utilization_pct, 1)}% used)`,
        ])
      }
    }
  }
  for (const d of estimate.fabric_details) {
    cutRows.push([
      'Fabric Roll',
      d.fabric_name,
      d.color,
      `Roll ${d.roll_width} mm`,
      d.strip,
      d.position_x,
      d.position_y,
      d.cut_size,
      d.panel_size,
      d.wall,
      `Unused strip width ${d.unused_width} mm`,
    ])
  }
  const [k0, k1] = appendRows(cut, cutRows)
  if (cutRows.length) {
    styleRows(
      cut,
      k0,
      k1,
      cpHeaders.length,
      {
        1: 'center',
        2: 'left',
        3: 'left',
        4: 'center',
        5: 'center',
        6: 'right',
        7: 'right',
        8: 'center',
        9: 'center',
        10: 'left',
        11: 'left',
      },
      { 5: '#,##0', 6: '#,##0', 7: '#,##0' },
    )
    cut.autoFilter = `A4:K${k1}`
  }

  return Buffer.from(await wb.xlsx.writeBuffer())
}
