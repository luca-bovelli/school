import type { GraphState, Point } from "../types";
export { Geometry } from "../../geometry/vector.js";
export { NotebookModel as Model } from "../model/GraphModel";
export interface Curve {
  points: Point[];
  d: string;
  at(t: number): Point;
}
export class GraphEngine {
  constructor(d: GraphState);
  doc: GraphState;
  velocities: Map<string, Point>;
  sizes: Map<string, Point>;
  pinned: Set<string>;
  dragInfluence: Map<string, { world: Point; ignored?: boolean }>;
  shapes: Map<
    string,
    {
      points: Point[];
      center: Point;
      title?: Point;
      area: number;
      bounds: { x: number; y: number; r: number; b: number };
    }
  >;
  brackets: Map<string, { d: string; points: Point[] }[]>;
  reset(d: GraphState): void;
  rebuild(): void;
  frozen(id: string): boolean;
  step(dt?: number): void;
  polygon(id: string): Point[];
  center(id: string): Point;
  attachment(id: string, angle: number): Point;
  label(
    id: string,
    width: number,
  ): { d: string; offset: number; points: Point[]; center: Point };
}
export const Curves: {
  sync(e: GraphEngine, dt: number): void;
  edge(e: GraphEngine, id: string): Curve;
  bezier(points: Point[]): Curve;
};
export const Brackets: { sync(e: GraphEngine, ports: unknown): void };
