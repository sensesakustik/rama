// The catalogue lookups and the editing rules that depend on them, with catalogue data shaped like
// the client's Product & Finish Master.
import assert from 'node:assert/strict'
import { test } from 'node:test'

import { makeCatalog, type CatalogData, type CatalogProduct } from '../lib/engine/catalog.ts'
import { blankWallForm, checkProject, emptyDoc, saveWall, withCatalogNames } from '../lib/engine/editor.ts'
import { wallLayout } from '../lib/engine/layout.ts'
import type { Wall } from '../lib/engine/types.ts'

const base = {
  category: '',
  thicknesses: [12, 24],
  aliases: [],
  assumptions: '',
  fabricRequired: false,
  fabricWrap: 60,
  allowCustomSize: false,
  limits: null,
}
const sheet = (name: string, w: number, h: number, extra: Partial<CatalogProduct> = {}): CatalogProduct => ({
  ...base,
  name,
  kind: 'sheet',
  material: 'Colorline',
  sizes: [{ width: w, height: h, usableWidth: w - 20, usableHeight: h - 40, label: `${w} x ${h}` }],
  ...extra,
})
const data: CatalogData = {
  products: [
    sheet('Solid Panel', 1220, 2740, { category: 'Colorline', aliases: ['Plain Panel'] }),
    sheet('Felt Panel', 1050, 2740, { category: 'Felt', material: 'Felt' }),
    {
      ...base,
      name: 'Arcstick Round',
      category: 'Plush',
      kind: 'custom',
      material: null,
      fabricRequired: true,
      fabricWrap: 30,
      sizes: [],
      limits: { minWidth: 75, maxWidth: 200, minHeight: 300, maxHeight: 3000 },
      aliases: ['Arcstick A'],
    },
    {
      ...base,
      name: 'Circle',
      category: 'Plush',
      kind: 'piece',
      material: null,
      sizes: [{ width: 600, height: 600, usableWidth: 600, usableHeight: 600, label: '600 mm dia' }],
    },
  ],
  finishes: [
    { group: 'Colorline', series: 'Standard', heading: '', code: 'Teal', forColour: true, forFabric: false },
    { group: 'Felt 1.2', series: 'Project Series', heading: '', code: 'F 301', forColour: true, forFabric: true },
    { group: 'Fabrics', series: 'A+', heading: 'Brooklyn S', code: '101', forColour: false, forFabric: true },
  ],
}
const catalog = makeCatalog(data)

const wall = (panel_type: string, extra: Partial<Wall> = {}): Wall => ({
  reference: 'W1',
  width: 2500,
  height: 2700,
  panel_type,
  color: 'Teal',
  sheet_width: 1050,
  sheet_height: 2740,
  room: 'Room 1',
  floor: 'Ground Floor',
  method: 'Continuous Layout',
  reuse_enabled: true,
  deductions: [],
  has_fabric: false,
  fabric_name: '',
  drawing_color_code: '',
  thickness: '',
  project_color: '',
  colorline_series: '',
  colorline_name: '',
  ...extra,
})

test('finds products by name or older name', () => {
  assert.equal(catalog.find('Plain Panel')?.name, 'Solid Panel')
  assert.equal(catalog.find('arcstick a')?.name, 'Arcstick Round')
  assert.equal(catalog.find('Mystery'), undefined)
})

test('listed-only pieces are kept off walls', () => {
  assert.deepEqual(
    catalog.wallProducts.map((p) => p.name),
    ['Solid Panel', 'Felt Panel', 'Arcstick Round'],
  )
  assert.throws(() => wallLayout(wall('Circle'), 'Equal Division', catalog), /can't be added to walls/)
  assert.match(checkProject(catalog, { ...emptyDoc(), walls: [wall('Circle')] }) ?? '', /can't be added to walls/)
})

test('sheets give their usable size; a Felt sheet gives 1030 mm bays', () => {
  assert.deepEqual(catalog.usableSize(1050, 2740), [1030, 2700])
  assert.deepEqual(catalog.usableSize(999, 999), [999, 999])
  const [widths, heights] = wallLayout(wall('Felt Panel'), 'Continuous Layout', catalog)
  assert.deepEqual(widths, [1030, 1030, 440])
  assert.deepEqual(heights, [2700])
})

test('made-to-size products use their own limits', () => {
  const [widths, heights] = wallLayout(
    wall('Arcstick Round', { width: 450, height: 3200 }),
    'Continuous Layout',
    catalog,
  )
  assert.deepEqual(widths, [200, 200, 50].length === 3 ? [200, 175, 75] : [], 'last piece raised to the 75 mm minimum')
  assert.deepEqual(heights, [3000, 200])
  assert.equal(catalog.needsFabric('Arcstick Round'), true)
})

test('sizes offered per product, with Custom only where allowed', () => {
  assert.deepEqual(catalog.sizeLabels('Solid Panel'), ['1220 x 2740'])
  assert.deepEqual(catalog.sizeLabels('Arcstick Round'), [])
  const form = {
    ...blankWallForm(catalog, emptyDoc()),
    reference: 'W1',
    width: '2000',
    height: '2700',
    color: 'D1(Teal)',
    size: 'Custom',
  }
  const doc = {
    ...emptyDoc(),
    colorline_mappings: [
      { drawing_code: 'D1', thickness: '12', project_color: 'Teal', series: 'Standard', colorline_name: 'Teal' },
    ],
  }
  assert.throws(() => saveWall(catalog, doc, form, null), /Pick one of the sizes/)
  const saved = saveWall(catalog, doc, { ...form, size: '1220 x 2740' }, null)
  assert.equal(saved.walls[0].panel_type, 'Solid Panel')
})

test('older product names are renamed on import', () => {
  const doc = withCatalogNames(catalog, { ...emptyDoc(), walls: [wall('Plain Panel'), wall('Arcstick A')] })
  assert.deepEqual(
    doc.walls.map((w) => w.panel_type),
    ['Solid Panel', 'Arcstick Round'],
  )
})

test('colours and fabrics come from the finishes', () => {
  assert.deepEqual(
    catalog.colours.map((c) => c.name),
    ['Teal', 'F 301'],
  )
  assert.deepEqual(catalog.fabrics, { 'Felt 1.2': { 'Project Series': ['F 301'] }, 'A+': { 'Brooklyn S': ['101'] } })
})
