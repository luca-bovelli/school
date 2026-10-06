import { Geometry as G } from "./graph-core.js";
import type { Point } from "../types";

export function perimeter(points: Point[]) {
  return points.reduce(
    (sum, p, i) => sum + G.length(G.sub(p, points[(i + 1) % points.length])),
    0,
  );
}
type Plane = { normal: Point; bound: number };
function nearestInPlanes(point: Point, planes: Plane[]): Point {
  const inside = (p: Point) =>
    planes.every((h) => G.dot(h.normal, p) <= h.bound + 1e-7);
  const candidates: Point[] = inside(point) ? [point] : [];
  planes.forEach((h, i) => {
    const projected = G.sub(
      point,
      G.mul(
        h.normal,
        (G.dot(h.normal, point) - h.bound) / G.dot(h.normal, h.normal),
      ),
    );
    if (inside(projected)) candidates.push(projected);
    for (const k of planes.slice(i + 1)) {
      const det = h.normal[0] * k.normal[1] - h.normal[1] * k.normal[0];
      if (Math.abs(det) < 1e-10) continue;
      const p: Point = [
        (h.bound * k.normal[1] - h.normal[1] * k.bound) / det,
        (h.normal[0] * k.bound - h.bound * k.normal[0]) / det,
      ];
      if (inside(p)) candidates.push(p);
    }
  });
  return (
    candidates.sort(
      (a, b) => G.length(G.sub(a, point)) - G.length(G.sub(b, point)),
    )[0] || point
  );
}
/** Nearest translation of moving corners into a convex perimeter constraint.
 * Supporting half-planes converge to the closest feasible point, including diagonal drags.
 * Neither actual node positions nor stationary corners are altered. */
export function projectHull(fixed: Point[], moving: Point[], limit: number) {
  const hullAt = (offset: Point) =>
    G.hull([...fixed, ...moving.map((p) => G.add(p, offset))]);
  const actual = hullAt([0, 0]);
  if (!fixed.length || !moving.length || perimeter(actual) <= limit)
    return { points: actual, correction: [0, 0] as Point };
  const anchor = G.sub(G.centroid(G.hull(fixed)), G.centroid(G.hull(moving)));
  // Live siblings may grow beyond the old budget. Preserve their geometry and simulation.
  const budget = Math.max(limit, perimeter(hullAt(anchor)));
  const planes: Plane[] = [];
  let correction: Point = [0, 0];
  for (let i = 0; i < 28; i++) {
    const translated = moving.map((p) => G.add(p, correction)),
      movingSet = new Set(translated);
    const hull = G.hull([...fixed, ...translated]),
      excess = perimeter(hull) - budget;
    if (excess <= 0.002) return { points: hull, correction };
    const gradient: Point = [0, 0];
    hull.forEach((p, j) => {
      if (!movingSet.has(p)) return;
      const previous = hull[(j + hull.length - 1) % hull.length],
        next = hull[(j + 1) % hull.length];
      const derivative = G.add(
        G.unit(G.sub(p, previous)),
        G.unit(G.sub(p, next)),
      );
      gradient[0] += derivative[0];
      gradient[1] += derivative[1];
    });
    if (G.length(gradient) < 1e-8) break;
    planes.push({
      normal: gradient,
      bound: G.dot(gradient, correction) - excess,
    });
    correction = nearestInPlanes([0, 0], planes);
  }
  // Conservative numerical fallback on the feasible side, rather than clipping corners.
  let low = 0,
    high = 1;
  for (let i = 0; i < 32; i++) {
    const t = (low + high) / 2,
      p = G.add(anchor, G.mul(G.sub(correction, anchor), t));
    if (perimeter(hullAt(p)) <= budget) low = t;
    else high = t;
  }
  correction = G.add(anchor, G.mul(G.sub(correction, anchor), low));
  return { points: hullAt(correction), correction };
}
