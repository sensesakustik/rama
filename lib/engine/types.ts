// Project data, in the same shape (and field names) as the RAMA desktop app's .json project files,
// so desktop projects can be imported and exported without conversion. All sizes are whole mm.

export type LayoutMethod = 'Equal Division' | 'Continuous Layout'

export interface Deduction {
  name: string
  width: number
  height: number
  /** Distance from the wall's left edge. */
  left: number
  /** Distance from the wall's bottom edge. */
  bottom: number
}

export interface Floor {
  name: string
}

export interface Room {
  name: string
  floor: string
  method: string
}

export interface Wall {
  reference: string
  width: number
  height: number
  panel_type: string
  /** Senses colour name when the project colour is mapped to one, otherwise the project colour. */
  color: string
  sheet_width: number
  sheet_height: number
  room: string
  floor: string
  method: string
  reuse_enabled: boolean
  deductions: Deduction[]
  has_fabric: boolean
  /** "Category | Heading | Item", a key of the fabric master. */
  fabric_name: string
  drawing_color_code: string
  thickness: string
  project_color: string
  colorline_series: string
  colorline_name: string
}

/** Colorline Master row: a drawing code on the client's drawing, mapped to a Senses colour. */
export interface ColorlineMapping {
  drawing_code: string
  thickness: string
  project_color: string
  series: string
  colorline_name: string
}

/** Optional drawing code / project colour for a fabric in the Fabric Master. */
export interface FabricColorMapping {
  fabric_name: string
  drawing_code: string
  project_color: string
  senses_color: string
}

/** Everything about a project except its name and location, which live in their own columns. */
export interface ProjectDoc {
  floors: Floor[]
  rooms: Room[]
  walls: Wall[]
  /** Sticky defaults for the next wall added. */
  current_method: LayoutMethod
  reuse: 'Yes' | 'No'
  /** Fabric name -> roll width in mm. */
  fabric_master: Record<string, number>
  colorline_mappings: ColorlineMapping[]
  fabric_color_mappings: FabricColorMapping[]
}

/** A rectangle as [x, y, width, height]. */
export type Rect = [number, number, number, number]

/** A panel piece after deductions: [x, y, width, height, irregular (L/U shape), net area mm²]. */
export type PieceRect = [number, number, number, number, boolean, number]

/** The same error the desktop app raises as ValueError: a message meant for the user. */
export class EstimateError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'EstimateError'
  }
}
