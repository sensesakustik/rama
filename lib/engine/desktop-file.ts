// The desktop app's project file (.json): read it with the same defaults the desktop app applies to
// older files, and write it back in a form the desktop app can open.

import type { ProjectDoc } from './types.ts'

export const DESKTOP_FILE_VERSION = '1.34'

type Obj = Record<string, unknown>
const isObj = (v: unknown): v is Obj => typeof v === 'object' && v !== null && !Array.isArray(v)
const str = (v: unknown, fallback = ''): string => (typeof v === 'string' ? v : v == null ? fallback : String(v))

/** Fills in what older desktop files leave out. The result still needs checking (lib/project-schema.ts). */
export function fromDesktopFile(data: unknown): { name: string; location: string; doc: unknown } {
  if (!isObj(data)) throw new Error('This is not a RAMA project file.')
  const floorsIn = Array.isArray(data.floors) ? data.floors.filter(isObj) : []
  const roomsIn = Array.isArray(data.rooms) ? data.rooms.filter(isObj) : []
  const floors = floorsIn.length
    ? floorsIn.map((f) => ({ name: str(f.name) }))
    : [...new Set(roomsIn.map((r) => str(r.floor, 'Ground Floor')))].map((name) => ({ name }))
  if (!floors.length) floors.push({ name: 'Ground Floor' })
  const rooms = roomsIn.length
    ? roomsIn.map((r) => ({
        name: str(r.name),
        floor: str(r.floor, 'Ground Floor'),
        method: str(r.method, 'Equal Division'),
      }))
    : [{ name: 'Room 1', floor: floors[0].name, method: 'Equal Division' }]
  const walls = (Array.isArray(data.walls) ? data.walls : []).map((raw) => {
    const wd: Obj = isObj(raw) ? { ...raw } : {}
    const room = rooms.find((r) => r.name === wd.room)
    if (wd.floor === undefined) wd.floor = room ? room.floor : floors[0].name
    if (wd.method === undefined) wd.method = room ? room.method : str(data.method, 'Equal Division')
    if (wd.reuse_enabled === undefined) wd.reuse_enabled = true
    if (wd.panel_type === 'Groove Panel') wd.panel_type = 'Sculpt Panel'
    wd.deductions = Array.isArray(wd.deductions) ? wd.deductions : []
    if (wd.has_fabric === undefined) wd.has_fabric = false
    if (wd.fabric_name === undefined) wd.fabric_name = ''
    if (wd.drawing_color_code === undefined) wd.drawing_color_code = str(wd.color)
    if (wd.thickness === undefined) wd.thickness = ''
    if (wd.project_color === undefined) wd.project_color = str(wd.color)
    if (wd.colorline_series === undefined) wd.colorline_series = ''
    if (wd.colorline_name === undefined) wd.colorline_name = ''
    delete wd.fabric_color
    return wd
  })
  const fabricMaster: Record<string, number> = {}
  if (isObj(data.fabric_master)) {
    for (const [k, v] of Object.entries(data.fabric_master)) fabricMaster[String(k)] = Math.trunc(Number(v))
  }
  return {
    name: str(data.project, 'New Project') || 'New Project',
    location: str(data.location),
    doc: {
      floors,
      rooms,
      walls,
      current_method: str(data.current_method ?? data.method, 'Equal Division'),
      reuse: str(data.reuse, 'Yes'),
      fabric_master: fabricMaster,
      colorline_mappings: Array.isArray(data.colorline_mappings) ? data.colorline_mappings : [],
      fabric_color_mappings: Array.isArray(data.fabric_color_mappings) ? data.fabric_color_mappings : [],
    },
  }
}

export function toDesktopFile(name: string, location: string, doc: ProjectDoc) {
  return {
    version: DESKTOP_FILE_VERSION,
    project: name,
    location,
    floors: doc.floors,
    rooms: doc.rooms,
    walls: doc.walls,
    current_method: doc.current_method,
    reuse: doc.reuse,
    fabric_master: doc.fabric_master,
    colorline_mappings: doc.colorline_mappings,
    fabric_color_mappings: doc.fabric_color_mappings,
  }
}
