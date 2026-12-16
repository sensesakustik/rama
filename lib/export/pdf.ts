import 'server-only'

import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { PDFDocument, StandardFonts, rgb, type PDFFont, type PDFPage, type RGB } from 'pdf-lib'
import { fixed, fixedGrouped, pySum } from '../engine/py.ts'
import type { SalesRow } from '../engine/sales.ts'
import { reportTimestamp } from './format.ts'

// The sales quantity PDF for clients and the sales team, laid out like the desktop app's:
// A4 landscape, title with the Senses logo, project strip, three totals, then the sales table.

const MM = 72 / 25.4
const [PAGE_W, PAGE_H] = [841.89, 595.28]
const MARGIN_X = 15 * MM
const MARGIN_TOP = 13 * MM
const MARGIN_BOTTOM = 15 * MM

const hex = (h: string): RGB =>
  rgb(parseInt(h.slice(1, 3), 16) / 255, parseInt(h.slice(3, 5), 16) / 255, parseInt(h.slice(5, 7), 16) / 255)
const CHARCOAL = hex('#1E242B')
const GOLD = hex('#D9A900')
const HEADER_BG = hex('#F7E7B3')
const SOFT_BG = hex('#FAF8F2')
const ZEBRA = hex('#FAFAFA')
const TOTAL_BG = hex('#F3EFE3')
const BORDER = hex('#E2E8F0')
const MUTED = hex('#64748B')

/** Standard PDF fonts only cover Western characters; anything else prints as "?". */
function printable(font: PDFFont, text: string): string {
  return [...text]
    .map((ch) => {
      try {
        font.encodeText(ch)
        return ch
      } catch {
        return '?'
      }
    })
    .join('')
}

function wrap(font: PDFFont, text: string, size: number, width: number): string[] {
  const words = printable(font, text).split(/\s+/).filter(Boolean)
  if (!words.length) return ['']
  const lines: string[] = []
  let line = ''
  for (const word of words) {
    const candidate = line ? `${line} ${word}` : word
    if (font.widthOfTextAtSize(candidate, size) <= width || !line) line = candidate
    else {
      lines.push(line)
      line = word
    }
  }
  lines.push(line)
  return lines
}

type Align = 'left' | 'center' | 'right'

export async function buildSalesPdf(
  project: { name: string; location: string },
  salesRows: SalesRow[],
  now = new Date(),
): Promise<Uint8Array> {
  const pdf = await PDFDocument.create()
  pdf.setTitle(`RAMA - ${project.name} Sales Quantities`)
  pdf.setAuthor('Senses Akustik')
  pdf.setCreator('RAMA')
  const regular = await pdf.embedFont(StandardFonts.Helvetica)
  const bold = await pdf.embedFont(StandardFonts.HelveticaBold)
  const logo = await pdf.embedPng(await readFile(join(process.cwd(), 'lib/assets/senses-logo.png')))

  const pages: PDFPage[] = []
  let page!: PDFPage
  let y = 0
  const newPage = () => {
    page = pdf.addPage([PAGE_W, PAGE_H])
    pages.push(page)
    y = PAGE_H - MARGIN_TOP
  }
  const text = (s: string, x: number, top: number, size: number, font: PDFFont, color = CHARCOAL) =>
    page.drawText(printable(font, s), { x, y: top - size * 0.8, size, font, color })
  const contentW = PAGE_W - 2 * MARGIN_X

  newPage()
  // Title and logo
  text('SALES QUANTITY ESTIMATE', MARGIN_X, y, 16, bold)
  text('RAMA Acoustic Panel Estimator  •  Senses Akustik', MARGIN_X, y - 21, 8.5, regular, MUTED)
  const logoH = 11.8 * MM
  const logoW = (logo.width / logo.height) * logoH
  page.drawImage(logo, { x: PAGE_W - MARGIN_X - logoW, y: y - logoH, width: logoW, height: logoH })
  y -= logoH + 2.5 * MM
  page.drawLine({ start: { x: MARGIN_X, y }, end: { x: PAGE_W - MARGIN_X, y }, thickness: 1.5, color: GOLD })
  y -= 4 * MM

  // Project strip
  const metaH = 34
  page.drawRectangle({
    x: MARGIN_X,
    y: y - metaH,
    width: contentW,
    height: metaH,
    color: SOFT_BG,
    borderColor: BORDER,
    borderWidth: 0.5,
  })
  const meta: [string, string, number][] = [
    ['PROJECT', project.name || 'Untitled Project', 105],
    ['LOCATION', project.location || 'Not specified', 95],
    ['GENERATED ON', reportTimestamp(now, '  |  '), 67],
  ]
  let mx = MARGIN_X
  for (const [label, value, wmm] of meta) {
    text(label, mx + 8, y - 6, 7.5, regular, MUTED)
    text(wrap(bold, value, 9.5, wmm * MM - 16)[0], mx + 8, y - 17, 9.5, bold)
    mx += wmm * MM
  }
  y -= metaH + 4 * MM

  // Totals
  const totLaid = pySum(salesRows.map((r) => r[5]))
  const totMat = pySum(salesRows.map((r) => r[6]))
  const totWaste = totLaid ? Math.max(0, (totMat - totLaid) / totLaid) : 0
  const kpis: [string, string][] = [
    ['ACTUAL WALL LAID QTY', `${fixedGrouped(totLaid, 2)} sqm`],
    ['ACTUAL MATERIAL QTY', `${fixedGrouped(totMat, 2)} sqm`],
    ['OVERALL WASTAGE', `${fixed(totWaste * 100, 1)}%`],
  ]
  const kpiW = contentW / 3
  const kpiH = 40
  kpis.forEach(([label, value], i) => {
    const x = MARGIN_X + i * kpiW
    page.drawRectangle({
      x,
      y: y - kpiH,
      width: kpiW,
      height: kpiH,
      color: rgb(1, 1, 1),
      borderColor: BORDER,
      borderWidth: 0.5,
    })
    page.drawLine({ start: { x, y }, end: { x: x + kpiW, y }, thickness: 2, color: GOLD })
    text(label, x + 10, y - 8, 7.5, regular, MUTED)
    text(value, x + 10, y - 21, 12.5, bold)
  })
  y -= kpiH + 5 * MM

  // Sales table
  text('Sales Quantities Breakdown', MARGIN_X, y, 10.5, bold)
  y -= 10.5 + 2.5 * MM
  const colsMm: { w: number; align: Align; title: string }[] = [
    { w: 14, align: 'center', title: 'Sr.No' },
    { w: 48, align: 'left', title: 'Product' },
    { w: 35, align: 'center', title: 'Drawing Code' },
    { w: 44, align: 'center', title: 'Raw Material Size (mm)' },
    { w: 24, align: 'center', title: 'Thickness' },
    { w: 39, align: 'right', title: 'Actual Wall Laid Qty (sqm)' },
    { w: 39, align: 'right', title: 'Actual Material Qty (sqm)' },
    { w: 24, align: 'right', title: 'Wastage' },
  ]
  const cols = colsMm.map((c) => ({ ...c, w: c.w * MM }))
  const tableW = cols.reduce((s, c) => s + c.w, 0)
  const PAD = 6

  const drawRow = (cells: string[], opts: { font: PDFFont; size: number; bg?: RGB; padY: number }) => {
    const wrapped = cells.map((c, i) => wrap(opts.font, c, opts.size, cols[i].w - 2 * PAD))
    const lineH = opts.size * 1.25
    const h = Math.max(...wrapped.map((l) => l.length)) * lineH + 2 * opts.padY
    if (opts.bg) page.drawRectangle({ x: MARGIN_X, y: y - h, width: tableW, height: h, color: opts.bg })
    let x = MARGIN_X
    wrapped.forEach((lines, i) => {
      const blockH = lines.length * lineH
      let top = y - (h - blockH) / 2
      for (const line of lines) {
        const w = opts.font.widthOfTextAtSize(line, opts.size)
        const tx =
          cols[i].align === 'left'
            ? x + PAD
            : cols[i].align === 'right'
              ? x + cols[i].w - PAD - w
              : x + (cols[i].w - w) / 2
        page.drawText(line, { x: tx, y: top - opts.size * 0.85, size: opts.size, font: opts.font, color: CHARCOAL })
        top -= lineH
      }
      x += cols[i].w
    })
    return h
  }
  const header = () => {
    page.drawLine({ start: { x: MARGIN_X, y }, end: { x: MARGIN_X + tableW, y }, thickness: 0.6, color: BORDER })
    const h = drawRow(
      cols.map((c) => c.title),
      { font: bold, size: 8.5, bg: HEADER_BG, padY: 7 },
    )
    y -= h
    page.drawLine({ start: { x: MARGIN_X, y }, end: { x: MARGIN_X + tableW, y }, thickness: 1, color: GOLD })
  }
  header()
  salesRows.forEach(([sr, prod, code, size, thick, laid, mat, waste], i) => {
    const cells = [
      String(sr),
      prod,
      code || '—',
      size,
      thick || '—',
      fixedGrouped(laid, 2),
      fixedGrouped(mat, 2),
      `${fixed(waste * 100, 1)}%`,
    ]
    const estimate =
      Math.max(...cells.map((c, k) => wrap(regular, c, 8.5, cols[k].w - 2 * PAD).length)) * 8.5 * 1.25 + 12
    if (y - estimate < MARGIN_BOTTOM + 40) {
      newPage()
      header()
    }
    const h = drawRow(cells, { font: regular, size: 8.5, bg: i % 2 === 1 ? ZEBRA : undefined, padY: 6 })
    y -= h
    page.drawLine({ start: { x: MARGIN_X, y }, end: { x: MARGIN_X + tableW, y }, thickness: 0.4, color: BORDER })
  })
  if (y < MARGIN_BOTTOM + 60) {
    newPage()
    header()
  }
  page.drawLine({ start: { x: MARGIN_X, y }, end: { x: MARGIN_X + tableW, y }, thickness: 0.8, color: MUTED })
  const th = drawRow(
    ['', 'TOTAL', '', '', '', fixedGrouped(totLaid, 2), fixedGrouped(totMat, 2), `${fixed(totWaste * 100, 1)}%`],
    {
      font: bold,
      size: 9,
      bg: TOTAL_BG,
      padY: 7,
    },
  )
  y -= th
  page.drawLine({ start: { x: MARGIN_X, y }, end: { x: MARGIN_X + tableW, y }, thickness: 1.2, color: CHARCOAL })

  // Footer on every page
  const year = new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Kolkata', year: 'numeric' }).format(now)
  pages.forEach((p, i) => {
    p.drawLine({
      start: { x: MARGIN_X, y: 12 * MM },
      end: { x: PAGE_W - MARGIN_X, y: 12 * MM },
      thickness: 0.5,
      color: BORDER,
    })
    p.drawText(`© ${year} Senses Akustik Pvt. Ltd.  |  All Rights Reserved.`, {
      x: MARGIN_X,
      y: 7.5 * MM,
      size: 7.5,
      font: regular,
      color: MUTED,
    })
    const label = `Page ${i + 1}`
    p.drawText(label, {
      x: PAGE_W - MARGIN_X - regular.widthOfTextAtSize(label, 7.5),
      y: 7.5 * MM,
      size: 7.5,
      font: regular,
      color: MUTED,
    })
  })
  return pdf.save()
}
