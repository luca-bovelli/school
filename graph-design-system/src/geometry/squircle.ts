export type ShapePoint = [number, number];
/** Same symmetric, normalized axis as the glass shader; n=2 throughout the UI. */
export function squircleAxis(
  x: number,
  halfExtent: number,
  radius: number,
  n = 2,
) {
  if (Math.abs(halfExtent - radius) < 1e-7) return (x * x) / (radius * radius);
  const e = radius / n,
    c = halfExtent - radius;
  const hinge = (q: number) =>
    q < 0 ? (e * e) / (Math.hypot(q, e) - q) : q + Math.hypot(q, e);
  const origin = hinge(-c),
    positive = hinge(x - c),
    negative = hinge(-x - c);
  const a = hinge(radius),
    b = hinge(radius - 2 * halfExtent);
  const denominator = (a - origin) * (a + origin) + (b - origin) * (b + origin);
  return Math.max(
    0,
    ((positive - origin) * (positive + origin) +
      (negative - origin) * (negative + origin)) /
      denominator,
  );
}
const contours = new Map<string, ShapePoint[]>();
/** Centred contour, shared by CSS clipping, SVG outlines, canvas paint and graph clearance. */
export function squirclePoints(
  width: number,
  height: number,
  radius: number,
): ShapePoint[] {
  const r = Math.max(0, Math.min(radius, width / 2, height / 2));
  const key = [width, height, r].join(":");
  const cached = contours.get(key);
  if (cached) return cached;
  const points: ShapePoint[] = [];
  if (r < 0.001)
    points.push(
      [-width / 2, -height / 2],
      [width / 2, -height / 2],
      [width / 2, height / 2],
      [-width / 2, height / 2],
    );
  else {
    const sample = (angle: number): ShapePoint => {
      const dx = Math.cos(angle),
        dy = Math.sin(angle);
      let low = 0,
        high = Math.min(Math.abs(width / 2 / dx), Math.abs(height / 2 / dy));
      for (let k = 0; k < 38; k++) {
        const t = (low + high) / 2;
        if (
          squircleAxis(dx * t, width / 2, r) +
            squircleAxis(dy * t, height / 2, r) >
          1
        )
          high = t;
        else low = t;
      }
      return [(dx * (low + high)) / 2, (dy * (low + high)) / 2];
    };
    // Subdivide by geometric error, so long thin boxes retain smooth small corners.
    const trace = (
      a: number,
      b: number,
      p: ShapePoint,
      q: ShapePoint,
      depth = 0,
    ) => {
      const mid = (a + b) / 2,
        m = sample(mid),
        dx = q[0] - p[0],
        dy = q[1] - p[1];
      const t = Math.max(
        0,
        Math.min(
          1,
          ((m[0] - p[0]) * dx + (m[1] - p[1]) * dy) / (dx * dx + dy * dy),
        ),
      );
      const error = Math.hypot(m[0] - p[0] - t * dx, m[1] - p[1] - t * dy);
      if (error > 0.025 && depth < 14) {
        trace(a, mid, p, m, depth + 1);
        trace(mid, b, m, q, depth + 1);
      } else points.push(q);
    };
    const first = -Math.PI / 2;
    points.push(sample(first));
    for (let i = 0; i < 8; i++) {
      const a = first + (i * Math.PI) / 4,
        b = a + Math.PI / 4;
      trace(a, b, sample(a), sample(b));
    }
    points.pop();
  }
  if (contours.size > 256) contours.delete(contours.keys().next().value!);
  contours.set(key, points);
  return points;
}
export function squirclePath(
  width: number,
  height: number,
  radius: number,
  cx = 0,
  cy = 0,
) {
  return (
    "M " +
    squirclePoints(width, height, radius)
      .map((p) => p[0] + cx + " " + (p[1] + cy))
      .join(" L ") +
    " Z"
  );
}
