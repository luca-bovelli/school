import { controlGeometry } from "../../geometry/controlGeometry";
import { squirclePoints } from "../../geometry/squircle";
import { Geometry as G, GraphEngine, Model } from "./graph-core.js";
import { perimeter, projectHull } from "./hullProjection";
import type { GraphState, Point } from "../types";
import { offsetHull } from "./visualGeometry";
export { perimeter } from "./hullProjection";
export const HULL_PADDING = controlGeometry.hullPadding;
export const HULL_EXPANSION = 1.5;
export const HULL_RETURN_EXPANSION = 1.25;
export const GROUP_PREVIEW_MS = 500;
export const NODE_RADIUS = controlGeometry.nodeRadius;

/** Raw four-corner geometry drives membership and simulation. Padding is paint only. */
export class NotebookEngine extends GraphEngine {
  hullBudgets = new Map<string, number>();
  hullAnchors = new Map<string, Point[]>();
  realHulls = new Map<string, Point[]>();
  returnHulls = new Map<string, Point[]>();
  returnPreviewUntil = 0;
  corrections = new Map<string, Point>();
  private physicsPass = false;
  frozen(id: string) {
    return this.pinned.has(id);
  }
  rebuild() {
    const d = this.doc;
    Model.index(d);
    for (const cache of [
      this.shapes,
      this.velocities,
      this.sizes,
      this.brackets,
    ])
      for (const id of cache.keys()) if (!d.objects[id]) cache.delete(id);
    this.realHulls?.clear();
    this.returnHulls?.clear();
    this.corrections?.clear();
    const build = (
      id: string,
    ): {
      points: Point[];
      moving: Set<Point>;
      visual: Point[];
      visualMoving: Set<Point>;
    } => {
      const o = d.objects[id];
      let real: Point[],
        points: Point[],
        center: Point = [0, 0],
        title: Point | undefined;
      const moving = new Set<Point>();
      let visual: Point[] = [],
        visualMoving = new Set<Point>();
      if (o.type === "node") {
        const size = this.sizes.get(id) || [
          Math.max(120, Math.min(240, o.label.length * 7.5 + 40)),
          60,
        ];
        real = G.rectangle(size[0], size[1]);
        points = real;
        if (
          [...this.dragInfluence.keys()].some((k) => Model.ancestor(d, k, id))
        )
          real.forEach((p) => moving.add(p));
        visual = squirclePoints(size[0], size[1], NODE_RADIUS);
        visualMoving = moving.size ? new Set(visual) : new Set();
        points = this.physicsPass ? real : visual;
      } else {
        const fixed: Point[] = [],
          dragged: Point[] = [],
          fixedVisual: Point[] = [],
          draggedVisual: Point[] = [];
        for (const childId of Model.children(d, id)) {
          const child = build(childId),
            origin = d.layout.positions[childId];
          child.visual.forEach((p) => {
            const translated = G.add(p, origin);
            (child.visualMoving.has(p) ? draggedVisual : fixedVisual).push(
              translated,
            );
          });
          child.points.forEach((p) => {
            const translated = G.add(p, origin);
            (child.moving.has(p) ? dragged : fixed).push(translated);
          });
        }
        const budget = this.hullBudgets?.get(id),
          omitted = [...this.dragInfluence].some(
            ([k, v]) => v.ignored && id !== k && Model.ancestor(d, id, k),
          );
        // The last member needs a stationary reference; translation alone has no perimeter cost.
        const constraintFixed = fixed.length
          ? fixed
          : this.hullAnchors?.get(id) || fixed;
        const all = [...fixed, ...dragged];
        const bounded =
          budget !== undefined
            ? projectHull(constraintFixed, dragged, budget * HULL_EXPANSION)
            : {
                points: G.hull(all.length ? all : G.rectangle(120, 60)),
                correction: [0, 0] as Point,
              };
        if (
          omitted &&
          budget !== undefined &&
          performance.now() < this.returnPreviewUntil
        ) {
          const hidden = projectHull(
            constraintFixed,
            dragged,
            budget * HULL_RETURN_EXPANSION,
          );
          this.returnHulls?.set(id, hidden.points);
        }
        this.corrections?.set(id, bounded.correction);
        real = omitted
          ? G.hull(fixed.length ? fixed : G.rectangle(120, 60))
          : bounded.points;
        // Preserve provenance through nested convex hulls for ancestor projection.
        const adjusted = dragged.map((p) => G.add(p, bounded.correction));
        for (const p of real)
          if (adjusted.some((q) => G.length(G.sub(p, q)) < 1e-7)) moving.add(p);
        const adjustedVisual = omitted
          ? []
          : draggedVisual.map((p) => G.add(p, bounded.correction));
        const visible = [...fixedVisual, ...adjustedVisual];
        const rounded = offsetHull(
          visible.length
            ? visible
            : offsetHull(
                G.rectangle(120 - NODE_RADIUS * 2, 60 - NODE_RADIUS * 2),
                NODE_RADIUS,
              ).points,
          HULL_PADDING,
          new Set(adjustedVisual),
        );
        visual = rounded.points;
        visualMoving = rounded.moving;
        points = this.physicsPass ? real : visual;
        center = G.centroid(points);
        const highest = Math.min(...points.map((p) => p[1])),
          top = points.filter((p) => p[1] < highest + 1e-6);
        title = [
          (Math.min(...top.map((p) => p[0])) +
            Math.max(...top.map((p) => p[0]))) /
            2,
          highest - 12,
        ];
      }
      // A dragged group contributes its entire shape, including an empty group.
      // Ignoring that contribution in ancestors must never collapse its own hull.
      if (this.dragInfluence.has(id)) {
        real.forEach((p) => moving.add(p));
        visualMoving = new Set(visual);
      }
      this.realHulls?.set(id, real);
      this.shapes.set(id, {
        points,
        center,
        title,
        area: G.area(points),
        bounds: G.bounds(points),
      });
      return { points: real, moving, visual, visualMoving };
    };
    Model.children(d, null).forEach(build);
  }
  label(id: string, width: number) {
    const label = super.label(id, width);
    const depth = (key: string): number =>
      Math.max(
        0,
        ...Model.children(this.doc, key)
          .filter((k) => this.doc.objects[k].type === "group")
          .map((k) => 1 + depth(k)),
      );
    const lift = depth(id) * 6;
    return {
      ...label,
      points: label.points.map((p) => G.add(p, [0, -lift])),
      center: G.add(label.center, [0, -lift]),
    };
  }
  realPolygon(id: string) {
    const origin = Model.world(this.doc, id);
    return (this.realHulls.get(id) || this.shapes.get(id)!.points).map((p) =>
      G.add(p, origin),
    );
  }
  returnPolygon(id: string) {
    const origin = Model.world(this.doc, id);
    return this.returnHulls.get(id)?.map((p) => G.add(p, origin));
  }
  step(dt?: number) {
    this.physicsPass = true;
    try {
      super.step(dt);
    } finally {
      this.physicsPass = false;
      this.rebuild();
    }
  }
  reset(document: GraphState) {
    this.clearEnvelopes();
    super.reset(document);
  }
  clearEnvelopes() {
    this.returnPreviewUntil = 0;
    this.hullBudgets?.clear();
    this.hullAnchors?.clear();
    this.returnHulls?.clear();
    this.corrections?.clear();
  }
  boundHull(id: string) {
    const real = this.realHulls.get(id) || this.shapes.get(id)!.points;
    this.hullBudgets.set(id, perimeter(real));
    this.hullAnchors.set(
      id,
      real.map((p) => p.slice() as Point),
    );
  }
}
