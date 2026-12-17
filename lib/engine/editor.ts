// Editing rules from the RAMA desktop app's forms: adding and editing walls, duplicating them, and
// keeping the Colorline and Fabric masters in step with the walls that use them. No packing or
// pricing logic here, so the browser runs these as you type; the server checks the result again on save.

import { CUSTOM_SIZE, MAX_RAW_WIDTH, customProductSize, fabricDisplay, sizeLabel, type Catalog } from './catalog.ts'
import {
  effectiveMethod,
  findProjectColorMapping,
  validateDeductions,
  wallIdentity,
  wallLayout,
  wholeMm,
} from './layout.ts'
import { casefold, sortedBy, strip } from './py.ts'
import {
  EstimateError,
  type ColorlineMapping,
  type Deduction,
  type FabricColorMapping,
  type LayoutMethod,
  type ProjectDoc,
  type Wall,
} from './types.ts'

export function emptyDoc(): ProjectDoc {
  return {
    floors: [{ name: 'Ground Floor' }],
    rooms: [{ name: 'Room 1', floor: 'Ground Floor', method: 'Equal Division' }],
    walls: [],
    current_method: 'Equal Division',
    reuse: 'Yes',
    fabric_master: {},
    colorline_mappings: [],
    fabric_color_mappings: [],
  }
}

// ─── Wall form ───────────────────────────────────────────────────────────────

export interface WallFormValues {
  floor: string
  room: string
  reference: string
  width: string
  height: string
  panel_type: string
  /** "DRAWINGCODE(Project Colour)", as listed by projectColorOptions(). */
  color: string
  size: string
  custom_width: string
  custom_height: string
  method: LayoutMethod
  reuse: 'Yes' | 'No'
  fabric: 'Yes' | 'No'
  fabric_name: string
}

/** Which fields the wall form shows and allows for the chosen product. */
export function productRules(catalog: Catalog, panelType: string, size: string) {
  const custom = catalog.isCustom(panelType)
  const cara = catalog.isCara(panelType)
  const fabricLocked = catalog.needsFabric(panelType)
  return {
    custom,
    cara,
    sizes: catalog.sizeLabels(panelType),
    showColorAndSize: !custom,
    showCustomSize: !custom && size === CUSTOM_SIZE,
    methodLocked: cara,
    reuseLocked: cara || custom,
    fabricLocked,
  }
}

/** The short explanation under the wall form for the chosen product. */
export function productHint(catalog: Catalog, panelType: string): string {
  const p = catalog.find(panelType)
  if (!p) return `'${panelType}' is not in the product catalogue. Pick another product.`
  if (p.kind === 'cara') return `${p.name}: Cara designs always use Continuous Layout with offcut reuse disabled.`
  if (p.kind === 'custom' && p.limits) {
    const { minWidth, maxWidth, maxHeight } = p.limits
    return `${p.name}: made to size, ${minWidth}–${maxWidth} mm wide and up to ${maxHeight} mm high per piece, with ${p.fabricWrap} mm fabric wrap per side.`
  }
  if (p.fabricRequired) return `${p.name}: raw acoustic sheet with a fabric wrap of ${p.fabricWrap} mm per side.`
  return 'Offcuts are reused only between walls with the same product, colour, thickness and raw sheet size.'
}

/** Applies the product's fixed choices (Cara: continuous, no reuse; custom: fabric, no reuse…). */
export function applyProductRules(
  catalog: Catalog,
  values: WallFormValues,
  sticky: { method: LayoutMethod; reuse: 'Yes' | 'No' },
  editing: boolean,
): WallFormValues {
  const rules = productRules(catalog, values.panel_type, values.size)
  const next = { ...values }
  // Each product has its own sizes: keep the chosen one if this product has it too.
  if (rules.sizes.length && !rules.sizes.includes(next.size)) next.size = rules.sizes[0]
  if (rules.cara) {
    next.method = 'Continuous Layout'
    next.reuse = 'No'
  } else if (rules.custom) {
    if (!editing) next.method = sticky.method
    next.reuse = 'No'
  } else if (!editing) {
    next.method = sticky.method
    next.reuse = sticky.reuse
  }
  if (rules.fabricLocked) next.fabric = 'Yes'
  if (next.fabric !== 'Yes' && !rules.fabricLocked) next.fabric_name = ''
  return next
}

export function blankWallForm(
  catalog: Catalog,
  doc: ProjectDoc,
  floor = 'Ground Floor',
  room = 'Room 1',
): WallFormValues {
  const first = catalog.wallProducts[0]?.name ?? ''
  return {
    floor,
    room,
    reference: '',
    width: '',
    height: '',
    panel_type: first,
    color: '',
    size: catalog.sizeLabels(first)[0] ?? CUSTOM_SIZE,
    custom_width: '1200',
    custom_height: '2700',
    method: doc.current_method,
    reuse: doc.reuse,
    fabric: 'No',
    fabric_name: '',
  }
}

/** Fills the form from a saved wall, for editing. */
export function wallToForm(catalog: Catalog, wall: Wall, doc: ProjectDoc): WallFormValues {
  const custom = catalog.isCustom(wall.panel_type)
  const sizes = catalog.sizeLabels(wall.panel_type)
  const mapping = doc.colorline_mappings.find(
    (m) => casefold(String(m.drawing_code ?? '')) === casefold(String(wall.drawing_color_code || '')),
  )
  const label = sizeLabel(wall.sheet_width, wall.sheet_height)
  const standard = sizes.includes(label)
  return {
    floor: wall.floor,
    room: wall.room,
    reference: wall.reference,
    width: String(wall.width),
    height: String(wall.height),
    panel_type: catalog.find(wall.panel_type)?.name ?? wall.panel_type,
    color: custom ? '' : mapping ? colorOption(mapping) : wall.project_color || wall.color,
    size: custom ? (sizes[0] ?? CUSTOM_SIZE) : standard ? label : CUSTOM_SIZE,
    custom_width: custom || standard ? '1200' : String(wall.sheet_width),
    custom_height: custom || standard ? '2700' : String(wall.sheet_height),
    method: (wall.method === 'Continuous Layout' ? 'Continuous Layout' : 'Equal Division') as LayoutMethod,
    reuse: wall.reuse_enabled ? 'Yes' : 'No',
    fabric: wall.has_fabric ? 'Yes' : 'No',
    fabric_name: wall.fabric_name || '',
  }
}

export function colorOption(m: Pick<ColorlineMapping, 'drawing_code' | 'project_color'>): string {
  return `${strip(String(m.drawing_code ?? ''))}(${strip(String(m.project_color ?? ''))})`
}

/** The colour choices in the wall form: every mapping with a drawing code and project colour. */
export function projectColorOptions(doc: ProjectDoc): string[] {
  const options = doc.colorline_mappings.filter((m) => m.drawing_code && m.project_color).map(colorOption)
  return sortedBy(options, (o) => casefold(o))
}

function selectedSize(catalog: Catalog, values: WallFormValues): [number, number] {
  const sizes = catalog.sizeLabels(values.panel_type)
  if (!sizes.includes(values.size)) throw new EstimateError(`Pick one of the sizes ${values.panel_type} comes in.`)
  let sw: number
  let sh: number
  if (values.size === CUSTOM_SIZE) {
    const w = strip(values.custom_width)
    const h = strip(values.custom_height)
    if (!/^[+-]?\d+$/.test(w) || !/^[+-]?\d+$/.test(h)) {
      throw new EstimateError('Enter valid custom raw material width and height.')
    }
    sw = Number(w)
    sh = Number(h)
  } else {
    ;[sw, sh] = values.size.split(' x ').map(Number) as [number, number]
  }
  if (sw <= 0 || sh <= 0) throw new EstimateError('Raw material dimensions must be positive.')
  if (sw > MAX_RAW_WIDTH) throw new EstimateError(`Raw material width cannot exceed ${MAX_RAW_WIDTH} mm.`)
  return [sw, sh]
}

/**
 * Builds a wall from the form, with the desktop app's checks, and returns the updated project.
 * `editingIndex` is the wall being edited, or null to add a new one. Throws EstimateError.
 */
export function saveWall(
  catalog: Catalog,
  doc: ProjectDoc,
  values: WallFormValues,
  editingIndex: number | null,
): ProjectDoc {
  const ref = strip(values.reference)
  const projectColor = strip(values.color)
  const width = wholeMm(values.width, 'Width')
  const height = wholeMm(values.height, 'Height')
  const floor = strip(values.floor)
  const room = strip(values.room)
  if (!floor || !room) throw new EstimateError('Enter both floor name and room name.')
  if (!ref) throw new EstimateError('Enter a wall reference.')
  if (width <= 0 || height <= 0) throw new EstimateError('Wall width and height must be positive.')

  const product = catalog.product(values.panel_type)
  if (product.kind === 'piece') throw new EstimateError(`${product.name} can't be added to walls yet.`)
  const panelType = product.name
  const custom = product.kind === 'custom'
  const cara = product.kind === 'cara'
  let mapping: ColorlineMapping | null = null
  if (!custom) {
    if (!projectColor)
      throw new EstimateError('Select a project colour. Add one under Colours & fabrics if the list is empty.')
    mapping = findProjectColorMapping(doc.colorline_mappings, projectColor)
    if (!mapping) throw new EstimateError('Add this project colour to the Colorline Master before adding the wall.')
  }

  doc.walls.forEach((existing, idx) => {
    if (idx === editingIndex) return
    if (
      casefold(existing.reference) === casefold(ref) &&
      casefold(existing.floor) === casefold(floor) &&
      casefold(existing.room) === casefold(room)
    ) {
      throw new EstimateError('This wall reference already exists in this room.')
    }
  })

  const [sw, sh] = custom ? customProductSize(product) : selectedSize(catalog, values)
  const method = cara ? 'Continuous Layout' : values.method
  const reuseEnabled = values.reuse === 'Yes' && !cara && !custom
  const hasFabric = values.fabric === 'Yes' || catalog.needsFabric(panelType)
  const fabricName = hasFabric ? strip(values.fabric_name) : ''
  if (hasFabric && (!fabricName || !Object.prototype.hasOwnProperty.call(doc.fabric_master, fabricName))) {
    throw new EstimateError(
      'Select a fabric from the Fabric Master. Add one under Colours & fabrics if the list is empty.',
    )
  }

  const wall: Wall = {
    reference: ref,
    width,
    height,
    panel_type: panelType,
    color: mapping ? mapping.colorline_name || mapping.project_color : '',
    sheet_width: sw,
    sheet_height: sh,
    room,
    floor,
    method,
    reuse_enabled: reuseEnabled,
    deductions: editingIndex !== null ? [...(doc.walls[editingIndex]?.deductions ?? [])] : [],
    has_fabric: hasFabric,
    fabric_name: fabricName,
    drawing_color_code: mapping ? mapping.drawing_code : '',
    thickness: mapping ? mapping.thickness : '',
    project_color: mapping ? mapping.project_color : '',
    colorline_series: mapping ? mapping.series || '' : '',
    colorline_name: mapping ? mapping.colorline_name || '' : '',
  }
  // Check the openings and the panel division against the new size straight away.
  validateDeductions(wall, wall.deductions)
  wallLayout(wall, method, catalog)

  const floors = doc.floors.some((f) => casefold(f.name) === casefold(floor))
    ? doc.floors
    : [...doc.floors, { name: floor }]
  const rooms = doc.rooms.some((r) => casefold(r.name) === casefold(room) && casefold(r.floor) === casefold(floor))
    ? doc.rooms
    : [...doc.rooms, { name: room, floor, method: 'Equal Division' }]
  const walls = [...doc.walls]
  if (editingIndex !== null) walls[editingIndex] = wall
  else walls.push(wall)
  return { ...doc, floors, rooms, walls }
}

/** Copies a wall (with its openings) right below it, as "W1 (2)", "W1 (3)"… */
export function duplicateWall(doc: ProjectDoc, index: number): ProjectDoc {
  const src = doc.walls[index]
  const existing = new Set(
    doc.walls
      .filter((w) => casefold(w.floor) === casefold(src.floor) && casefold(w.room) === casefold(src.room))
      .map((w) => casefold(w.reference)),
  )
  let n = 2
  let candidate = `${src.reference} (${n})`
  while (existing.has(casefold(candidate))) candidate = `${src.reference} (${++n})`
  const copy: Wall = { ...src, reference: candidate, deductions: src.deductions.map((d) => ({ ...d })) }
  const walls = [...doc.walls]
  walls.splice(index + 1, 0, copy)
  return { ...doc, walls }
}

export function moveWall(doc: ProjectDoc, index: number, delta: number): ProjectDoc {
  const j = index + delta
  if (j < 0 || j >= doc.walls.length) return doc
  const walls = [...doc.walls]
  ;[walls[index], walls[j]] = [walls[j], walls[index]]
  return { ...doc, walls }
}

export function removeWalls(doc: ProjectDoc, indexes: readonly number[]): ProjectDoc {
  const drop = new Set(indexes)
  return { ...doc, walls: doc.walls.filter((_, i) => !drop.has(i)) }
}

/** Floor names in use, in order of first appearance. */
export function floorNames(doc: ProjectDoc): string[] {
  return [...new Set([...doc.floors.map((f) => f.name), ...doc.walls.map((w) => w.floor)])]
}

/** Room names on a floor (all rooms when no floor is given). */
export function roomNames(doc: ProjectDoc, floor: string): string[] {
  const fl = casefold(strip(floor))
  return [
    ...new Set([
      ...doc.rooms.filter((r) => !fl || casefold(r.floor) === fl).map((r) => r.name),
      ...doc.walls.filter((w) => !fl || casefold(w.floor) === fl).map((w) => w.room),
    ]),
  ]
}

// ─── Deductions ──────────────────────────────────────────────────────────────

export interface DeductionFormValues {
  name: string
  width: string
  height: string
  left: string
  bottom: string
}

export function readDeduction(values: DeductionFormValues): Deduction {
  const name = strip(values.name)
  if (!name) throw new EstimateError('Enter a deduction name.')
  return {
    name,
    width: wholeMm(values.width, 'Width'),
    height: wholeMm(values.height, 'Height'),
    left: wholeMm(values.left, 'Distance from left'),
    bottom: wholeMm(values.bottom, 'Distance from bottom'),
  }
}

// ─── Colorline Master ────────────────────────────────────────────────────────

export interface ColorlineFormValues {
  drawing_code: string
  thickness: string
  project_color: string
  colorline_name: string
}

/**
 * Adds a drawing-code mapping, or updates the one with the same code. An update is copied to every
 * wall that uses the code. Throws EstimateError.
 */
export function upsertColorline(
  catalog: Catalog,
  doc: ProjectDoc,
  values: ColorlineFormValues,
): { doc: ProjectDoc; record: ColorlineMapping; updated: boolean } {
  const c = strip(values.drawing_code)
  const t = strip(values.thickness)
  const pc = strip(values.project_color)
  const typed = strip(values.colorline_name)
  if (!c || !t || !pc) throw new EstimateError('Drawing code, thickness and project colour are required.')
  if (!/^[+-]?(\d+\.?\d*|\.\d+)$/.test(t) || Number(t) <= 0)
    throw new EstimateError('Enter a positive thickness in mm.')
  const match = typed ? catalog.colours.find((x) => casefold(x.name) === casefold(typed)) : undefined
  if (typed && !match) throw new EstimateError('Pick a Senses colour from the suggestions, or leave it empty.')
  const sn = match ? match.name : ''
  const record: ColorlineMapping = {
    drawing_code: c,
    thickness: t,
    project_color: pc,
    series: match?.series ?? '',
    colorline_name: sn,
  }
  const idx = doc.colorline_mappings.findIndex((x) => casefold(x.drawing_code) === casefold(c))
  if (idx === -1) {
    return { doc: { ...doc, colorline_mappings: [...doc.colorline_mappings, record] }, record, updated: false }
  }
  const mappings = [...doc.colorline_mappings]
  mappings[idx] = record
  const walls = doc.walls.map((w) =>
    casefold(w.drawing_color_code) === casefold(c)
      ? { ...w, thickness: t, project_color: pc, colorline_series: record.series, colorline_name: sn, color: sn || pc }
      : w,
  )
  return { doc: { ...doc, colorline_mappings: mappings, walls }, record, updated: true }
}

export function removeColorline(doc: ProjectDoc, drawingCode: string): ProjectDoc {
  if (doc.walls.some((w) => casefold(w.drawing_color_code) === casefold(drawingCode))) {
    throw new EstimateError('This drawing code is used by a wall. Update the mapping instead of deleting it.')
  }
  return {
    ...doc,
    colorline_mappings: doc.colorline_mappings.filter((m) => casefold(m.drawing_code) !== casefold(drawingCode)),
  }
}

// ─── Fabric Master ───────────────────────────────────────────────────────────

export interface FabricFormValues {
  category: string
  heading: string
  item: string
  roll_width: string
  drawing_code: string
  project_color: string
}

export function upsertFabric(doc: ProjectDoc, values: FabricFormValues): { doc: ProjectDoc; name: string } {
  const w = strip(values.roll_width)
  if (!/^[+-]?\d+$/.test(w)) throw new EstimateError('Enter the roll width in whole millimetres.')
  const width = Number(w)
  if (!values.category || !values.heading || !values.item || width <= 0) {
    throw new EstimateError('Choose a category, heading and fabric code, then enter a positive roll width.')
  }
  const name = fabricDisplay(values.category, values.heading, values.item)
  const meta: FabricColorMapping = {
    fabric_name: name,
    drawing_code: strip(values.drawing_code),
    project_color: strip(values.project_color),
    senses_color: values.heading,
  }
  return {
    name,
    doc: {
      ...doc,
      fabric_master: { ...doc.fabric_master, [name]: width },
      fabric_color_mappings: [...doc.fabric_color_mappings.filter((m) => m.fabric_name !== name), meta],
    },
  }
}

export function removeFabric(doc: ProjectDoc, name: string): ProjectDoc {
  if (doc.walls.some((w) => w.has_fabric && w.fabric_name === name)) {
    throw new EstimateError('This fabric is used by a wall and cannot be removed.')
  }
  const fabricMaster = { ...doc.fabric_master }
  delete fabricMaster[name]
  return {
    ...doc,
    fabric_master: fabricMaster,
    fabric_color_mappings: doc.fabric_color_mappings.filter((m) => m.fabric_name !== name),
  }
}

// ─── Whole-project check ─────────────────────────────────────────────────────

/**
 * Renames walls that use an older product name to the catalogue's name, e.g. "Plain Panel" → "Solid
 * Panel", so projects from the desktop app keep working. Unknown names are left for checkProject.
 */
export function withCatalogNames(catalog: Catalog, doc: ProjectDoc): ProjectDoc {
  let changed = false
  const walls = doc.walls.map((w) => {
    const name = catalog.find(w.panel_type)?.name
    if (!name || name === w.panel_type) return w
    changed = true
    return { ...w, panel_type: name }
  })
  return changed ? { ...doc, walls } : doc
}

/** The checks a project must pass before it's saved: unique wall references, valid openings and sizes. */
export function checkProject(catalog: Catalog, doc: ProjectDoc): string | null {
  const seen = new Set<string>()
  for (const w of doc.walls) {
    const product = catalog.find(w.panel_type)
    if (!product) return `${wallIdentity(w)}: '${w.panel_type}' is not in the product catalogue.`
    if (product.kind === 'piece') return `${wallIdentity(w)}: ${product.name} can't be added to walls yet.`
    const key = [w.floor, w.room, w.reference].map((s) => casefold(strip(s))).join('\u0000')
    if (seen.has(key))
      return `${w.floor} / ${w.room} / ${w.reference}: this wall reference is used twice in the same room.`
    seen.add(key)
    try {
      validateDeductions(w, w.deductions)
      wallLayout(w, effectiveMethod(w, catalog), catalog)
    } catch (err) {
      if (err instanceof EstimateError) return `${w.floor} / ${w.room} / ${w.reference}: ${err.message}`
      throw err
    }
  }
  return null
}
