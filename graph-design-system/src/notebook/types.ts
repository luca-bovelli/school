export type Point = [number, number]
export type GeometryKind = 'euclidean' | 'manhattan' | 'chebyshev'
export interface GraphObject {
  type: 'node' | 'group'
  parent: string | null
  label: string
  content?: string
}
export interface GraphDocument {
  schemaVersion: 1
  objects: Record<string, GraphObject>
  edges: Record<string, { source: string; target: string; label: string }>
  layout: { positions: Record<string, Point> }
  settings: {
    spring: GeometryKind
    repulsion: GeometryKind
    gravity: GeometryKind
    speed: number
    breathing: number
    curves: number
  }
}
export interface Camera {
  x: number
  y: number
  z: number
}
export type Request =
  | {
      kind: 'menu'
      point: Point
      item?: string
      section?: 'canvas' | 'selection' | 'preferences' | 'actions'
      above?: boolean
    }
  | { kind: 'editor'; id?: string; point?: Point; parent?: string | null; source?: string }
  | { kind: 'rename'; id: string }
  | { kind: 'file' | 'physics' | 'help' | 'search' | 'commands' | 'json' }
  | null
export interface Hit {
  object?: string
  edge?: string
}
export interface TouchPoint {
  id: number
  start: Point
  point: Point
  hit: Hit
  type: string
}
export interface Gesture {
  kind: 'pending' | 'pan' | 'drag' | 'box' | 'connect' | 'multi'
  start: Point
  point: Point
  camera: Camera
  hit: Hit
  button: number
  pointerType: string
  additive: boolean
  control: boolean
  alt: boolean
  held?: boolean
  moved: boolean
  source?: string
  ids?: string[]
  parent?: string | null
  before?: GraphDocument
  origins?: Map<string, Point>
  drop?: { parent: string | null; label: string; until: number; departing?: boolean }
  lockPoint?: Point
  distance?: number
  midpoint?: Point
  anchorWorld?: Point
  touches?: TouchPoint[]
  completed?: boolean
}
