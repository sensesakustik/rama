// Turns the client's Product & Finish Master (data/product-finish-master.xlsx) into SQL that loads the
// catalogue tables. The file lists products, thicknesses, sizes and finishes; it doesn't say how RAMA
// should lay out or buy each product, so RULES below supplies that, and every rule the file doesn't
// state is written to the product's `assumptions` for the client to confirm.
//
//   node scripts/catalog/master-to-sql.mjs [path/to/master.xlsx] > seed.sql
import { createHash } from 'node:crypto'
import ExcelJS from 'exceljs'

const file = process.argv[2] ?? 'data/product-finish-master.xlsx'

// ─── Rules the master file doesn't give ──────────────────────────────────────

const SHEET_TRIM =
  'Usable size assumed as the raw sheet less 20 mm on the width and 40 mm on the height, as in the desktop app.'
const CARA = 'Sizes used whole and sheets bought as Colorline, as for Cara in the desktop app.'
const CUSTOM_HEIGHT =
  'Walls taller than the maximum height are split into rows; the minimum height is stored but not checked yet.'
const FABRIC_PANEL = 'Sizes used whole, and no Colorline sheets are bought for it, as in the desktop app.'
const PIECE =
  'Listed only: how Plush shapes are estimated is still to be confirmed, so they cannot be added to walls yet.'

/** Category column → product rules. */
const CATEGORY = {
  colorline: { category: 'Colorline', kind: 'SHEET', material: 'Colorline', assumptions: [SHEET_TRIM] },
  'felt panel': {
    category: 'Felt',
    kind: 'SHEET',
    material: 'Felt',
    assumptions: [SHEET_TRIM, 'Sheets bought as Felt in the Purchase Forecast.'],
  },
  cara: { category: 'Cara', kind: 'CARA', material: 'Colorline', assumptions: [CARA] },
  plush: { category: 'Plush', kind: 'PIECE', material: null, assumptions: [PIECE] },
  'fabric panel': {
    category: 'Fabric Panel',
    kind: 'SHEET',
    material: null,
    fabricRequired: true,
    trim: false,
    assumptions: [FABRIC_PANEL],
  },
}

/** Product-specific rules, on top of the category's. */
const PRODUCT = {
  'Solid Panel': { aliases: ['Plain Panel'] },
  'Cara Magma': { assumptions: ['New product: rules copied from the other Cara designs.'] },
  'Arcstick Round': {
    kind: 'CUSTOM',
    fabricRequired: true,
    fabricWrapMm: 30,
    aliases: ['Arcstick A'],
    assumptions: ['Fabric wrap of 30 mm per side, copied from Arcstick A.', CUSTOM_HEIGHT],
  },
  'Arcstick Beveled': {
    kind: 'CUSTOM',
    fabricRequired: true,
    assumptions: ['Fabric wrap of 60 mm per side, copied from Arcstick B.', CUSTOM_HEIGHT],
  },
  'Arcstick Flat': {
    kind: 'CUSTOM',
    fabricRequired: true,
    aliases: ['Arcstick B'],
    assumptions: [
      'Fabric wrap of 60 mm per side, copied from Arcstick B. Desktop projects with Arcstick B open as Arcstick Flat.',
      CUSTOM_HEIGHT,
    ],
  },
}

/** Finish sheets: display name and where each is offered. */
const FINISH_SHEETS = {
  Colorline: { name: 'Colorline', forColour: true, forFabric: false },
  wood: { name: 'Wood', forColour: true, forFabric: false },
  'colorline Gradient': { name: 'Colorline Gradient', forColour: true, forFabric: false },
  'Felt 1.2': { name: 'Felt 1.2', forColour: true, forFabric: true },
  'Felt 2.5': { name: 'Felt 2.5', forColour: true, forFabric: true },
  Fabrics: { name: 'Fabrics', forColour: false, forFabric: true },
  'Fabric Gradient': { name: 'Fabric Gradient', forColour: false, forFabric: true },
}

// ─── Reading the file ────────────────────────────────────────────────────────

const tidy = (v) =>
  String(v ?? '')
    .replace(/\s+/g, ' ')
    .trim()
const cell = (row, i) => {
  const v = row.getCell(i).value
  return tidy(v && typeof v === 'object' ? (v.result ?? v.text ?? v.richText?.map((t) => t.text).join('')) : v)
}
const id = (...parts) => 'cat_' + createHash('sha1').update(parts.join('\u0000')).digest('hex').slice(0, 22)
const sql = (v) =>
  v === null || v === undefined
    ? 'NULL'
    : typeof v === 'number' || typeof v === 'boolean'
      ? String(v)
      : Array.isArray(v)
        ? v.length
          ? `ARRAY[${v.map(sql).join(', ')}]`
          : `ARRAY[]::${v.type ?? 'TEXT'}[]`
        : `'${String(v).replace(/'/g, "''")}'`
const intArray = (xs) => (xs.length ? `ARRAY[${xs.join(', ')}]` : 'ARRAY[]::INTEGER[]')

/** "1220x2740", "600*600", "600mm Dia" → { w, h, label }. "Width - 75-200" → a range. */
function parseSize(text) {
  const t = tidy(text)
  if (!t) return null
  if (t.toLowerCase() === 'custom') return { custom: true }
  const range = t.match(/^(Width|Height)\s*-\s*(\d+)\s*-\s*(\d+)$/i)
  if (range) return { range: range[1].toLowerCase(), min: Number(range[2]), max: Number(range[3]) }
  const dia = t.match(/^(\d+)\s*mm\s*dia$/i)
  if (dia) return { w: Number(dia[1]), h: Number(dia[1]), label: `${dia[1]} mm dia` }
  const box = t.match(/^(\d+)\s*[x*×]\s*(\d+)$/i)
  if (box) return { w: Number(box[1]), h: Number(box[2]), label: `${box[1]} x ${box[2]}` }
  throw new Error(`Can't read the size "${t}"`)
}

const wb = new ExcelJS.Workbook()
await wb.xlsx.readFile(file)
const sheet = (name) => {
  const ws = wb.worksheets.find((w) => tidy(w.name) === name)
  if (!ws) throw new Error(`Sheet "${name}" not found in ${file}`)
  return ws
}

const out = ["-- Catalogue loaded from the client's Product & Finish Master by scripts/catalog/master-to-sql.mjs."]

// Products
const productNames = new Set()
let order = 0
sheet('Product List').eachRow((row, rn) => {
  if (rn === 1) return
  const categoryKey = cell(row, 1).toLowerCase()
  const name = cell(row, 2)
  if (!name) return
  const base = CATEGORY[categoryKey]
  if (!base) throw new Error(`Product List row ${rn}: unknown category "${cell(row, 1)}"`)
  if (productNames.has(name)) throw new Error(`Product List row ${rn}: "${name}" is listed twice`)
  productNames.add(name)
  const extra = PRODUCT[name] ?? {}
  const p = { fabricRequired: false, fabricWrapMm: 60, trim: true, aliases: [], ...base, ...extra }
  p.assumptions = [...(extra.kind ? [] : base.assumptions), ...(extra.assumptions ?? [])]
  if (p.kind === 'CUSTOM') p.material = null

  const thicknesses = [...cell(row, 3).matchAll(/(\d+)\s*mm/gi)].map((m) => Number(m[1]))
  if (!thicknesses.length) throw new Error(`Product List row ${rn}: no thickness for "${name}"`)

  const sizes = []
  const limits = {}
  let allowCustomSize = false
  for (let c = 4; c <= row.cellCount; c++) {
    const s = parseSize(cell(row, c))
    if (!s) continue
    if (s.custom) allowCustomSize = true
    else if (s.range) limits[s.range] = s
    else if (!sizes.some((x) => x.w === s.w && x.h === s.h)) sizes.push(s)
  }
  if (p.kind === 'CUSTOM' && (!limits.width || !limits.height))
    throw new Error(`Product List row ${rn}: "${name}" needs a width and a height range`)
  if (p.kind !== 'CUSTOM' && !sizes.length) throw new Error(`Product List row ${rn}: no size for "${name}"`)

  const pid = id('product', name)
  out.push(
    `INSERT INTO "CatalogProduct" ("id", "name", "category", "kind", "sortOrder", "thicknessesMm", "material", "fabricRequired", "fabricWrapMm", "minWidthMm", "maxWidthMm", "minHeightMm", "maxHeightMm", "allowCustomSize", "aliases", "assumptions", "updatedAt") VALUES (${[
      sql(pid),
      sql(name),
      sql(p.category),
      `'${p.kind}'`,
      ++order,
      intArray(thicknesses),
      sql(p.material),
      sql(p.fabricRequired),
      p.fabricWrapMm,
      sql(limits.width?.min ?? null),
      sql(limits.width?.max ?? null),
      sql(limits.height?.min ?? null),
      sql(limits.height?.max ?? null),
      sql(allowCustomSize),
      sql(p.aliases),
      sql(p.assumptions.join(' ')),
      'CURRENT_TIMESTAMP',
    ].join(', ')});`,
  )
  sizes.forEach((s, i) => {
    const [uw, uh] = p.kind === 'SHEET' && p.trim ? [s.w - 20, s.h - 40] : [s.w, s.h]
    out.push(
      `INSERT INTO "CatalogProductSize" ("id", "productId", "sortOrder", "widthMm", "heightMm", "usableWidthMm", "usableHeightMm", "label") VALUES (${[
        sql(id('size', name, s.w, s.h)),
        sql(pid),
        i + 1,
        s.w,
        s.h,
        uw,
        uh,
        sql(s.label),
      ].join(', ')});`,
    )
  })
})

// Finishes
let groupOrder = 0
const counts = {}
for (const [sheetName, g] of Object.entries(FINISH_SHEETS)) {
  const gid = id('group', g.name)
  out.push(
    `INSERT INTO "CatalogFinishGroup" ("id", "name", "sortOrder", "forColour", "forFabric") VALUES (${[
      sql(gid),
      sql(g.name),
      ++groupOrder,
      g.forColour,
      g.forFabric,
    ].join(', ')});`,
  )
  const ws = sheet(sheetName)
  const fabricSheet = ws.columnCount >= 3 && cell(ws.getRow(1), 3) !== ''
  const seen = new Set()
  let n = 0
  ws.eachRow((row, rn) => {
    if (rn === 1) return
    const series = cell(row, 1)
    const heading = fabricSheet ? cell(row, 2) : ''
    const code = fabricSheet ? cell(row, 3) : cell(row, 2)
    if (!code) return
    if (!series) throw new Error(`${g.name} row ${rn}: no series`)
    const key = [series, heading, code].join('\u0000')
    if (seen.has(key)) {
      console.error(`Skipped a repeat in ${g.name} row ${rn}: ${series} / ${heading} / ${code}`)
      return
    }
    seen.add(key)
    out.push(
      `INSERT INTO "CatalogFinish" ("id", "groupId", "series", "heading", "code", "sortOrder") VALUES (${[
        sql(id('finish', g.name, series, heading, code)),
        sql(gid),
        sql(series),
        sql(heading),
        sql(code),
        ++n,
      ].join(', ')});`,
    )
  })
  counts[g.name] = n
}

process.stdout.write(out.join('\n') + '\n')
console.error(
  `${productNames.size} products;`,
  Object.entries(counts)
    .map(([k, v]) => `${k} ${v}`)
    .join(', '),
)
