/* 1. Geometry. Convex outlines are shared by rendering, picking, and physics. */
const Geometry = (() => {
  const TAU = Math.PI * 2;
  const add = (a, b) => [a[0] + b[0], a[1] + b[1]];
  const sub = (a, b) => [a[0] - b[0], a[1] - b[1]];
  const mul = (a, s) => [a[0] * s, a[1] * s];
  const dot = (a, b) => a[0] * b[0] + a[1] * b[1];
  const cross = (a, b) => a[0] * b[1] - a[1] * b[0];
  const length = (a) => Math.hypot(...a);
  const unit = (a) => mul(a, 1 / (length(a) || 1));
  const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
  const wrap = (a) => ((((a + Math.PI) % TAU) + TAU) % TAU) - Math.PI;
  const direction = (a) => [Math.cos(a), Math.sin(a)];
  const angle = (a) => Math.atan2(a[1], a[0]);
  const norm = (a, kind = "euclidean") =>
    kind === "manhattan"
      ? Math.abs(a[0]) + Math.abs(a[1])
      : kind === "chebyshev"
        ? Math.max(Math.abs(a[0]), Math.abs(a[1]))
        : length(a);
  function hull(points) {
    const p = points.slice().sort((a, b) => a[0] - b[0] || a[1] - b[1]);
    if (p.length < 3) return p;
    const half = (list) => {
      const out = [];
      for (const v of list) {
        while (
          out.length > 1 &&
          cross(sub(out.at(-1), out.at(-2)), sub(v, out.at(-1))) <= 1e-8
        )
          out.pop();
        out.push(v);
      }
      return out;
    };
    return half(p).slice(0, -1).concat(half(p.reverse()).slice(0, -1));
  }
  function padded(points, radius) {
    return hull(
      points.flatMap((p) =>
        Array.from({ length: 12 }, (_, i) =>
          add(p, mul(direction((i * TAU) / 12), radius)),
        ),
      ),
    );
  }
  function rectangle(w, h) {
    return [
      [-w / 2, -h / 2],
      [w / 2, -h / 2],
      [w / 2, h / 2],
      [-w / 2, h / 2],
    ];
  }
  function bounds(p) {
    return {
      x: Math.min(...p.map((v) => v[0])),
      y: Math.min(...p.map((v) => v[1])),
      r: Math.max(...p.map((v) => v[0])),
      b: Math.max(...p.map((v) => v[1])),
    };
  }
  function area(p) {
    return (
      Math.abs(p.reduce((s, a, i) => s + cross(a, p[(i + 1) % p.length]), 0)) /
      2
    );
  }
  function centroid(p) {
    let total = 0,
      x = 0,
      y = 0;
    p.forEach((a, i) => {
      const b = p[(i + 1) % p.length],
        c = cross(a, b);
      total += c;
      x += (a[0] + b[0]) * c;
      y += (a[1] + b[1]) * c;
    });
    return Math.abs(total) > 1e-8 ? [x / (3 * total), y / (3 * total)] : [0, 0];
  }
  function contains(p, q) {
    return p.every(
      (a, i) => cross(sub(p[(i + 1) % p.length], a), sub(q, a)) >= -1e-7,
    );
  }
  function ray(p, center, a) {
    const d = direction(a);
    let best = Infinity;
    p.forEach((v, i) => {
      const e = sub(p[(i + 1) % p.length], v),
        denominator = cross(d, e);
      if (Math.abs(denominator) < 1e-9) return;
      const delta = sub(v, center),
        t = cross(delta, e) / denominator,
        u = cross(delta, d) / denominator;
      if (t >= -1e-7 && u >= -1e-7 && u <= 1 + 1e-7) best = Math.min(best, t);
    });
    return add(center, mul(d, Number.isFinite(best) ? best : 0));
  }
  function segmentNearest(a, b, kind) {
    const d = sub(b, a),
      candidates = [0, 1];
    if (kind === "euclidean") candidates.push(-dot(a, d) / (dot(d, d) || 1));
    else {
      if (d[0]) candidates.push(-a[0] / d[0]);
      if (d[1]) candidates.push(-a[1] / d[1]);
      if (d[0] !== d[1]) candidates.push((a[1] - a[0]) / (d[0] - d[1]));
      if (d[0] !== -d[1]) candidates.push((-a[1] - a[0]) / (d[0] + d[1]));
    }
    let best = { distance: Infinity };
    for (const value of candidates) {
      const t = clamp(value, 0, 1),
        q = add(a, mul(d, t)),
        distance = norm(q, kind);
      if (distance < best.distance - 1e-8) best = { distance, q, t };
    }
    return best;
  }
  // Minkowski sum in O(n + m); polygons are convex, counterclockwise.
  function minkowski(a, b) {
    const rotate = (p) => {
      let j = 0;
      for (let i = 1; i < p.length; i++)
        if (p[i][1] < p[j][1] || (p[i][1] === p[j][1] && p[i][0] < p[j][0]))
          j = i;
      return p.slice(j).concat(p.slice(0, j));
    };
    a = rotate(a);
    b = rotate(b);
    let i = 0,
      j = 0;
    const out = [];
    while (i < a.length || j < b.length) {
      out.push(add(a[i % a.length], b[j % b.length]));
      const ea = sub(a[(i + 1) % a.length], a[i % a.length]);
      const eb = sub(b[(j + 1) % b.length], b[j % b.length]);
      const c = cross(ea, eb);
      if (j >= b.length || (i < a.length && c > 1e-8)) i++;
      else if (i >= a.length || c < -1e-8) j++;
      else {
        i++;
        j++;
      }
    }
    return out;
  }
  // Normal points in the direction that separates B from A. Overlap uses the
  // shortest Euclidean escape vector, independent of the chosen outside norm.
  function contact(a, b, kind = "euclidean") {
    const difference = minkowski(
      b,
      a.map((v) => mul(v, -1)),
    );
    const overlap = contains(difference, [0, 0]);
    let best = { distance: Infinity },
      edge;
    difference.forEach((v, i) => {
      const w = difference[(i + 1) % difference.length];
      const candidate = segmentNearest(v, w, overlap ? "euclidean" : kind);
      if (candidate.distance < best.distance - 1e-8) {
        best = candidate;
        edge = sub(w, v);
      }
    });
    if (overlap) {
      const n =
        best.distance > 1e-8
          ? mul(best.q, -1 / best.distance)
          : unit([edge[1], -edge[0]]);
      return { gap: -best.distance, normal: n };
    }
    let n;
    if (kind === "euclidean") n = unit(best.q);
    else if (best.t > 1e-7 && best.t < 1 - 1e-7) {
      n = [-edge[1], edge[0]];
      const dual = kind === "manhattan" ? "chebyshev" : "manhattan";
      n = mul(n, 1 / (norm(n, dual) || 1));
    } else if (kind === "manhattan") n = best.q.map(Math.sign);
    else {
      const [x, y] = best.q;
      n =
        Math.abs(x) > Math.abs(y) + 1e-8
          ? [Math.sign(x), 0]
          : Math.abs(y) > Math.abs(x) + 1e-8
            ? [0, Math.sign(y)]
            : [Math.sign(x) / 2, Math.sign(y) / 2];
    }
    return { gap: best.distance, normal: n };
  }
  // Proximal map of t/2 * norm(x)^2. This handles L1/Linf creases without jitter.
  function prox(v, t, kind) {
    if (kind === "euclidean") return mul(v, 1 / (1 + t));
    const swap = Math.abs(v[1]) > Math.abs(v[0]);
    const a = Math.abs(v[swap ? 1 : 0]),
      b = Math.abs(v[swap ? 0 : 1]);
    let u, w;
    if (kind === "manhattan") {
      if (b <= (t * a) / (1 + t)) {
        u = a / (1 + t);
        w = 0;
      } else {
        const q = (t * (a + b)) / (1 + 2 * t);
        u = a - q;
        w = b - q;
      }
    } else if (a / (1 + t) >= b) {
      u = a / (1 + t);
      w = b;
    } else u = w = (a + b) / (2 + t);
    return [Math.sign(v[0]) * (swap ? w : u), Math.sign(v[1]) * (swap ? u : w)];
  }
  function gravity(v, t, kind) {
    if (kind === "euclidean")
      return mul(v, Math.max(0, 1 - t / (length(v) || 1)));
    if (kind === "manhattan")
      return v.map((x) => Math.sign(x) * Math.max(0, Math.abs(x) - t));
    const a = Math.abs(v[0]),
      b = Math.abs(v[1]);
    if (a + b <= t) return [0, 0];
    if (Math.abs(a - b) >= t)
      return [
        Math.sign(v[0]) * (a - (a > b ? t : 0)),
        Math.sign(v[1]) * (b - (b > a ? t : 0)),
      ];
    return [
      (Math.sign(v[0]) * (a + b - t)) / 2,
      (Math.sign(v[1]) * (a + b - t)) / 2,
    ];
  }
  function labelPath(polygon, width) {
    const b = bounds(polygon),
      half = Math.max(45, width / 2 + 12),
      steps = 40;
    const highest = polygon.filter((p) => p[1] <= b.y + 1e-6);
    const pole =
      (Math.min(...highest.map((p) => p[0])) +
        Math.max(...highest.map((p) => p[0]))) /
      2;
    function upperY(x) {
      const cx = clamp(x, b.x + 1e-7, b.r - 1e-7),
        intersections = [];
      polygon.forEach((a, i) => {
        const z = polygon[(i + 1) % polygon.length];
        if (Math.abs(z[0] - a[0]) < 1e-9) return;
        const t = (cx - a[0]) / (z[0] - a[0]);
        if (t >= -1e-7 && t <= 1 + 1e-7)
          intersections.push(a[1] + t * (z[1] - a[1]));
      });
      return Math.min(...intersections) + Math.max(0, b.x - x, x - b.r);
    }
    const points = Array.from({ length: steps + 1 }, (_, i) => {
      const x = pole - half + (i * 2 * half) / steps;
      return [x, upperY(x)];
    });
    const original = points.map((p) => p[1]);
    // Smooth small polygon facets, then enforce |dy/dx| <= 1 (45 degrees).
    points.forEach(
      (p, i) =>
        (p[1] =
          (original[Math.max(0, i - 1)] +
            2 * original[i] +
            original[Math.min(steps, i + 1)]) /
          4),
    );
    const middle = steps / 2,
      dx = (2 * half) / steps;
    for (let i = middle + 1; i <= steps; i++)
      points[i][1] = clamp(
        points[i][1],
        points[i - 1][1] - dx,
        points[i - 1][1] + dx,
      );
    for (let i = middle - 1; i >= 0; i--)
      points[i][1] = clamp(
        points[i][1],
        points[i + 1][1] - dx,
        points[i + 1][1] + dx,
      );
    const lift = 12 + Math.max(...points.map((p, i) => p[1] - original[i]));
    points.forEach((p) => (p[1] -= lift));
    const lengths = points.slice(1).map((p, i) => length(sub(p, points[i]))),
      total = lengths.reduce((a, b) => a + b, 0);
    const offset =
      (100 * lengths.slice(0, middle).reduce((a, b) => a + b, 0)) /
      (total || 1);
    return {
      points,
      center: points[middle],
      offset,
      d:
        "M " +
        points.map((p) => p.map((x) => x.toFixed(3)).join(" ")).join(" L "),
    };
  }
  return {
    TAU,
    add,
    sub,
    mul,
    dot,
    cross,
    length,
    unit,
    clamp,
    wrap,
    direction,
    angle,
    norm,
    hull,
    padded,
    rectangle,
    bounds,
    area,
    centroid,
    contains,
    ray,
    contact,
    prox,
    gravity,
    segmentNearest,
    labelPath,
  };
})();

export { Geometry };
