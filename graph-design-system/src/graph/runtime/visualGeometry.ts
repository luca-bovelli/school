import {
  Curves,
  Geometry as G,
  type Curve,
  type GraphEngine,
} from "./graph-core.js";
import type { Point } from "../types";
export const CONNECTION_GAP = 4;
/** Convex Minkowski offset, sampled at <= 5 degrees; provenance survives nested offsets. */
export function offsetHull(
  points: Point[],
  radius: number,
  moving = new Set<Point>(),
) {
  const hull = G.hull(points),
    outline: Point[] = [],
    moved = new Set<Point>();
  for (let i = 0; i < hull.length; i++) {
    const p = hull[i],
      previous = G.sub(p, hull[(i + hull.length - 1) % hull.length]),
      next = G.sub(hull[(i + 1) % hull.length], p);
    const start = Math.atan2(-previous[0], previous[1]),
      end = Math.atan2(-next[0], next[1]);
    const turn = (end - start + Math.PI * 2) % (Math.PI * 2),
      steps = Math.max(1, Math.ceil(turn / (Math.PI / 36)));
    for (let k = 0; k <= steps; k++) {
      const angle = start + (turn * k) / steps,
        q: Point = [
          p[0] + Math.cos(angle) * radius,
          p[1] + Math.sin(angle) * radius,
        ];
      outline.push(q);
      if (moving.has(p)) moved.add(q);
    }
  }
  return { points: outline, moving: moved };
}
export const polygonPath = (points: Point[]) =>
  "M " + points.map((p) => p.join(" ")).join(" L ") + " Z";
export function roundedBracket(points: Point[], radius = 3) {
  let d = "M " + points[0].join(" ");
  for (let i = 1; i < points.length - 1; i++) {
    const p = points[i],
      a = points[i - 1],
      b = points[i + 1],
      r = Math.min(
        radius,
        G.length(G.sub(a, p)) / 2,
        G.length(G.sub(b, p)) / 2,
      );
    const before = G.add(p, G.mul(G.unit(G.sub(a, p)), r)),
      after = G.add(p, G.mul(G.unit(G.sub(b, p)), r));
    d += " L " + before.join(" ") + " Q " + p.join(" ") + " " + after.join(" ");
  }
  return d + " L " + points[points.length - 1].join(" ");
}
function split(points: Point[], t: number) {
  let row = points,
    left: Point[] = [row[0]],
    right: Point[] = [row[row.length - 1]];
  while (row.length > 1) {
    row = row.slice(1).map((p, i) => G.add(G.mul(row[i], 1 - t), G.mul(p, t)));
    left.push(row[0]);
    right.unshift(row[row.length - 1]);
  }
  return { left, right };
}
export interface CurveClearances {
  source(point: Point): number;
  target?(point: Point): number;
}
/** Signed Euclidean distance to the shared squircle contour or connected bracket. */
export function objectClearance(
  engine: GraphEngine,
  id: string,
  useBrackets = true,
) {
  const brackets =
    engine.doc.objects[id].type === "group" && useBrackets
      ? engine.brackets.get(id) || []
      : [];
  const closed = !brackets.length;
  const outlines = (
    closed ? [engine.polygon(id)] : brackets.map((b) => b.points)
  ).map((points) => {
    const segments: {
      x: number;
      y: number;
      dx: number;
      dy: number;
      length: number;
    }[] = [];
    for (let i = 0; i < points.length - (closed ? 0 : 1); i++) {
      const p = points[i],
        q = points[(i + 1) % points.length],
        dx = q[0] - p[0],
        dy = q[1] - p[1];
      segments.push({ x: p[0], y: p[1], dx, dy, length: dx * dx + dy * dy });
    }
    return segments;
  });
  return (point: Point) => {
    let nearest = Infinity;
    for (const outline of outlines) {
      let inside = closed;
      for (const edge of outline) {
        const x = point[0] - edge.x,
          y = point[1] - edge.y;
        if (edge.dx * y - edge.dy * x < -1e-7) inside = false;
        const t = edge.length
          ? G.clamp((x * edge.dx + y * edge.dy) / edge.length, 0, 1)
          : 0;
        const dx = x - t * edge.dx,
          dy = y - t * edge.dy;
        nearest = Math.min(nearest, dx * dx + dy * dy);
      }
      if (inside) return -Math.sqrt(nearest);
    }
    return Math.sqrt(nearest);
  };
}
function clearanceParameter(
  curve: Curve,
  distance: (point: Point) => number,
  gap: number,
  backward: boolean,
) {
  const start = backward ? 1 : 0,
    direction = backward ? -1 : 1;
  if (distance(curve.at(start)) >= gap) return start;
  let inside = start;
  for (let i = 1; i <= 128; i++) {
    let outside = start + (direction * i) / 128;
    if (distance(curve.at(outside)) >= gap) {
      for (let k = 0; k < 22; k++) {
        const mid = (inside + outside) / 2;
        if (distance(curve.at(mid)) >= gap) outside = mid;
        else inside = mid;
      }
      return (inside + outside) / 2;
    }
    inside = outside;
  }
  return backward ? 0 : 1;
}
/** Preserve the exact Bézier segment; graph endpoints use perpendicular outline clearance. */
export function spacedCurve(
  curve: Curve,
  gap = CONNECTION_GAP,
  clearances?: CurveClearances,
): Curve {
  if (clearances) {
    const a = clearanceParameter(curve, clearances.source, gap, false);
    const b = clearances.target
      ? clearanceParameter(curve, clearances.target, gap, true)
      : 1;
    // Overlapping clearance envelopes have no room for a legible connection yet.
    if (a >= b || a >= 1) {
      const point = curve.at(0.5);
      return { points: [point, point, point], d: "", at: () => point };
    }
    const tail = split(curve.points, a).right;
    return Curves.bezier(split(tail, (b - a) / (1 - a)).left);
  }
  const distances = [0],
    steps = 128;
  for (let i = 1; i <= steps; i++)
    distances.push(
      distances[i - 1] +
        G.length(G.sub(curve.at(i / steps), curve.at((i - 1) / steps))),
    );
  const total = distances[steps],
    trim = Math.min(gap, total * 0.24);
  const parameter = (distance: number) => {
    let i = 1;
    while (i < steps && distances[i] < distance) i++;
    return (
      (i -
        1 +
        (distance - distances[i - 1]) /
          Math.max(1e-9, distances[i] - distances[i - 1])) /
      steps
    );
  };
  const a = parameter(trim),
    b = parameter(total - trim),
    tail = split(curve.points, a).right;
  return Curves.bezier(split(tail, (b - a) / (1 - a)).left);
}
