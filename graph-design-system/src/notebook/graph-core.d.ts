import type { GraphDocument, Point } from './types'
export const Geometry: {
  hull(points: Point[]): Point[]
  dot(a: Point, b: Point): number
  rectangle(width: number, height: number): Point[]
  padded(points: Point[], radius: number): Point[]
  centroid(points: Point[]): Point
  area(points: Point[]): number
  add(a: Point, b: Point): Point
  sub(a: Point, b: Point): Point
  mul(a: Point, n: number): Point
  length(a: Point): number
  unit(a: Point): Point
  angle(a: Point): number
  clamp(n: number, a: number, b: number): number
  bounds(p: Point[]): { x: number; y: number; r: number; b: number }
  contains(p: Point[], q: Point): boolean
  contact(a: Point[], b: Point[]): { gap: number; normal: Point }
  segmentNearest(a: Point, b: Point, kind: string): { distance: number }
}
export const Model: {
  clone<T>(value: T): T
  defaults: GraphDocument['settings']
  empty(): GraphDocument
  sample(): GraphDocument
  validate(value: unknown): GraphDocument
  children(d: GraphDocument, parent: string | null): string[]
  chain(d: GraphDocument, id: string): string[]
  ancestor(d: GraphDocument, a: string, b: string): boolean
  canConnect(d: GraphDocument, a: string, b: string): boolean
  world(d: GraphDocument, id: string): Point
  normalize(d: GraphDocument, ids: string[]): string[]
  id(d: GraphDocument, prefix: string): string
  group(d: GraphDocument, ids: string[], label?: string): string | null
  reparentError(d: GraphDocument, ids: string[], parent: string | null): string | null
  reparent(d: GraphDocument, ids: string[], parent: string | null): void
  ungroup(d: GraphDocument, id: string): string[]
  remove(d: GraphDocument, ids: string[], edges: string[]): void
}
export interface Curve {
  points: Point[]
  d: string
  at(t: number): Point
}
export class GraphEngine {
  constructor(d: GraphDocument)
  doc: GraphDocument
  velocities: Map<string, Point>
  sizes: Map<string, Point>
  pinned: Set<string>
  dragInfluence: Map<string, { world: Point; ignored?: boolean }>
  shapes: Map<
    string,
    {
      points: Point[]
      center: Point
      title?: Point
      area: number
      bounds: { x: number; y: number; r: number; b: number }
    }
  >
  brackets: Map<string, { d: string; points: Point[] }[]>
  reset(d: GraphDocument): void
  rebuild(): void
  frozen(id: string): boolean
  step(dt?: number): void
  polygon(id: string): Point[]
  center(id: string): Point
  attachment(id: string, angle: number): Point
  label(id: string, width: number): { d: string; offset: number; points: Point[]; center: Point }
}
export const Curves: {
  sync(e: GraphEngine, dt: number): void
  edge(e: GraphEngine, id: string): Curve
  bezier(points: Point[]): Curve
}
export const Brackets: { sync(e: GraphEngine, ports: unknown): void }
