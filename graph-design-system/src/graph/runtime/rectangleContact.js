/** Exact Euclidean contact for axis-aligned node boxes. Tie order matches the convex
 * Minkowski solver: top, right, bottom, left. Degenerate boundary cases use that solver.
 */
export function rectangleContact(a, b, fallback) {
  const left = b.x - a.r,
    right = b.r - a.x,
    top = b.y - a.b,
    bottom = b.b - a.y;
  if (left <= 0 && right >= 0 && top <= 0 && bottom >= 0) {
    const distances = [-top, right, bottom, -left],
      normals = [
        [0, 1],
        [-1, 0],
        [0, -1],
        [1, 0],
      ];
    let side = 0;
    for (let i = 1; i < 4; i++)
      if (distances[i] < distances[side] - 1e-8) side = i;
    return distances[side] <= 1e-7
      ? fallback()
      : { gap: -distances[side], normal: normals[side] };
  }
  const x = left > 0 ? left : right < 0 ? right : 0,
    y = top > 0 ? top : bottom < 0 ? bottom : 0,
    gap = Math.hypot(x, y);
  return gap <= 1e-7 ? fallback() : { gap, normal: [x / gap, y / gap] };
}
