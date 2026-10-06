import { rectangleContact } from "./rectangleContact.js";
import { Geometry } from "../../geometry/vector.js";
import { NotebookModel as Model } from "../model/GraphModel.js";
export { Geometry, Model };

/* 3. Shape cache and simulation. Layout positions are parent-local; groups never rotate. */
class GraphEngine {
  constructor(document) {
    this.reset(document);
  }
  reset(document) {
    this.doc = document;
    this.velocities = new Map();
    this.shapes = new Map();
    this.sizes = new Map();
    this.ports = new Map();
    this.brackets = new Map();
    this.pinned = new Set();
    this.dragInfluence = new Map();
    this.rebuild();
  }
  rebuild() {
    const d = this.doc,
      G = Geometry;
    Model.index(d);
    const build = (id) => {
      const o = d.objects[id];
      let points,
        title,
        center = [0, 0];
      if (o.type === "node") {
        const size = this.sizes.get(id) || [
          Math.max(112, Math.min(240, o.label.length * 7.5 + 34)),
          52,
        ];
        points = G.rectangle(...size);
      } else {
        const childPoints = Model.children(d, id).flatMap((k) => {
          const child = build(k),
            dragged = this.dragInfluence.get(k);
          if (dragged?.ignored) return [];
          // Stationary children use their exact boxes. Only dragged children
          // contribute a delayed position, leaving the rest fully enclosed.
          const origin = dragged
            ? G.sub(dragged.world, Model.world(d, id))
            : d.layout.positions[k];
          return child.points.map((p) => G.add(p, origin));
        });
        points = G.padded(
          childPoints.length ? childPoints : G.rectangle(112, 52),
          26,
        );
        // A single hull centroid serves inward gravity, outward gravity,
        // springs, and visible ports. The stored position is a coordinate origin.
        center = G.centroid(points);
        const highest = Math.min(...points.map((p) => p[1]));
        const top = points.filter((p) => p[1] < highest + 1e-6);
        title = [
          (Math.min(...top.map((p) => p[0])) +
            Math.max(...top.map((p) => p[0]))) /
            2,
          highest - 12,
        ];
      }
      const shape = {
        points,
        center,
        area: G.area(points),
        bounds: G.bounds(points),
        title,
      };
      this.shapes.set(id, shape);
      return shape;
    };
    Model.children(d, null).forEach(build);
  }
  center(id) {
    return Geometry.add(Model.world(this.doc, id), this.shapes.get(id).center);
  }
  polygon(id) {
    const w = Model.world(this.doc, id);
    return this.shapes.get(id).points.map((p) => Geometry.add(p, w));
  }
  attachment(id, angle) {
    const s = this.shapes.get(id);
    return Geometry.add(
      Model.world(this.doc, id),
      Geometry.ray(s.points, s.center, angle),
    );
  }
  label(id, width) {
    const G = Geometry,
      shape = this.shapes.get(id),
      label = G.labelPath(shape.points, width),
      origin = Model.world(this.doc, id);
    const top = this.brackets.get(id)?.find((b) => b.side === 0);
    // Keep the title above an occupied top bracket, and recompute from the live hull.
    const lift = top
      ? Math.max(
          0,
          Math.max(...label.points.map((p) => p[1])) +
            origin[1] -
            top.start[1] +
            12,
        )
      : 0;
    return {
      ...label,
      points: label.points.map((p) => G.add(p, [origin[0], origin[1] - lift])),
      center: G.add(label.center, [origin[0], origin[1] - lift]),
    };
  }
  frozen(id) {
    return Model.chain(this.doc, id).some((k) => this.pinned.has(k));
  }
  routes() {
    const used = new Set(),
      out = [];
    for (const e of Object.values(this.doc.edges)) {
      const r = Model.route(this.doc, e);
      if (!r) continue;
      const key = [r.a, r.b].sort().join("\0");
      if (!used.has(key)) {
        used.add(key);
        out.push(r);
      }
    }
    return out;
  }
  step(h = 1 / 120) {
    const d = this.doc,
      G = Geometry,
      speed = d.settings.speed,
      K = 4.8 * speed * speed,
      maxSpeed = 160 * speed;
    this.rebuild();
    const forces = new Map(Object.keys(d.objects).map((k) => [k, [0, 0]]));
    const scopes = [
      null,
      ...Object.keys(d.objects).filter((k) => d.objects[k].type === "group"),
    ];
    for (const scope of scopes) {
      const ids = Model.children(d, scope);
      const bodies = new Map(
        ids.map((id) => {
          const shape = this.shapes.get(id),
            position = d.layout.positions[id],
            b = shape.bounds;
          return [
            id,
            {
              polygon: shape.points.map((p) => G.add(p, position)),
              bounds: {
                x: b.x + position[0],
                y: b.y + position[1],
                r: b.r + position[0],
                b: b.b + position[1],
              },
            },
          ];
        }),
      );
      for (let i = 0; i < ids.length; i++)
        for (let j = i + 1; j < ids.length; j++) {
          const a = ids[i],
            b = ids[j],
            sa = this.shapes.get(a),
            sb = this.shapes.get(b);
          const ba = bodies.get(a),
            bb = bodies.get(b);
          const contact = () =>
            G.contact(ba.polygon, bb.polygon, d.settings.repulsion);
          const c =
            d.settings.repulsion === "euclidean" &&
            d.objects[a].type === "node" &&
            d.objects[b].type === "node"
              ? rectangleContact(ba.bounds, bb.bounds, contact)
              : contact();
          // Area scales the force coefficient directly. The reference area merely
          // sets units; there is no square root or depth-dependent multiplier.
          const strength =
            (K * 1600000 * d.settings.breathing ** 3 * (sa.area + sb.area)) /
            12000;
          // Only a selected object pushing an unselected group is softened.
          const gentle =
            this.dragInfluence.size > 0 &&
            ((this.pinned.has(a) &&
              !this.pinned.has(b) &&
              d.objects[b].type === "group") ||
              (this.pinned.has(b) &&
                !this.pinned.has(a) &&
                d.objects[a].type === "group"));
          const dragCap = gentle ? 650 * speed : 22000 * speed * speed;
          const magnitude = Math.min(
            dragCap,
            strength / (Math.max(0, c.gap) + 9) ** 2 +
              Math.max(0, -c.gap) * 120 * speed * speed,
          );
          const f = G.mul(c.normal, magnitude);
          forces.set(a, G.sub(forces.get(a), f));
          forces.set(b, G.add(forces.get(b), f));
        }
    }
    const previous = new Map(),
      predicted = new Map();
    for (const id of Object.keys(d.objects)) {
      const p = d.layout.positions[id].slice();
      previous.set(id, p);
      let v = this.velocities.get(id) || [0, 0];
      if (this.frozen(id)) v = [0, 0];
      else {
        v = G.mul(
          G.add(v, G.mul(forces.get(id), h)),
          Math.exp(-5.8 * speed * h),
        );
        if (G.length(v) > maxSpeed) v = G.mul(G.unit(v), maxSpeed);
      }
      predicted.set(id, this.frozen(id) ? p : G.add(p, G.mul(v, h)));
    }
    const routes = this.routes().map((r) => ({
      ...r,
      dualA: [0, 0],
      dualB: [0, 0],
    }));
    const gravityDual = new Map();
    // Dykstra sweeps combine implicit nonsmooth springs and constant gravity.
    for (let pass = 0; pass < 12; pass++) {
      for (const r of routes) {
        const wa = this.frozen(r.a) ? 0 : 1,
          wb = this.frozen(r.b) ? 0 : 1;
        if (!wa && !wb) continue;
        const sa = this.shapes.get(r.a),
          sb = this.shapes.get(r.b);
        const a = G.add(predicted.get(r.a), r.dualA),
          b = G.add(predicted.get(r.b), r.dualB);
        const delta = G.sub(G.add(b, sb.center), G.add(a, sa.center));
        // Every spring uses the same anchor-to-anchor geometry at every depth.
        // Shape size is handled by hull repulsion, independently of edge bending.
        const fitted = G.prox(delta, h * h * K * (wa + wb), d.settings.spring);
        const correction = G.mul(G.sub(delta, fitted), 1 / (wa + wb));
        const na = G.add(a, G.mul(correction, wa)),
          nb = G.sub(b, G.mul(correction, wb));
        r.dualA = G.sub(a, na);
        r.dualB = G.sub(b, nb);
        predicted.set(r.a, na);
        predicted.set(r.b, nb);
      }
      for (const id of Object.keys(d.objects)) {
        if (this.frozen(id)) continue;
        const q = G.add(predicted.get(id), gravityDual.get(id) || [0, 0]);
        const parent = d.objects[id].parent;
        const offset = G.sub(
          this.shapes.get(id).center,
          parent ? this.shapes.get(parent).center : [0, 0],
        );
        const next = G.sub(
          G.gravity(
            G.add(q, offset),
            h * h * 600 * speed * speed,
            d.settings.gravity,
          ),
          offset,
        );
        gravityDual.set(id, G.sub(q, next));
        predicted.set(id, next);
      }
    }
    for (const [id, target] of predicted) {
      const old = previous.get(id),
        change = G.sub(target, old),
        distance = G.length(change);
      // Springs and gravity are implicit; limit their final displacement too.
      const p =
        distance > maxSpeed * h
          ? G.add(old, G.mul(change, (maxSpeed * h) / distance))
          : target;
      const v = G.mul(G.sub(p, old), 1 / h);
      if (!p.every(Number.isFinite))
        throw new Error("The layout became non-finite.");
      d.layout.positions[id] = p;
      this.velocities.set(id, v);
    }
  }
}

/* 4. Brackets. A pure layout from current hulls and natural connection directions.
   Minimize occupied sides first, then squared angular error. No previous choice,
   animation clock, or relaxed edge angle participates in this calculation. */
const Brackets = (() => {
  const G = Geometry,
    gap = 18,
    cap = 10;
  const normals = [
    [0, -1],
    [1, 0],
    [0, 1],
    [-1, 0],
  ]; // Stable tie order: top, right, bottom, left.
  const compareKeys = (a, b) => (a.key < b.key ? -1 : a.key > b.key ? 1 : 0);
  function sides(polygon) {
    return normals.map((normal, side) => {
      const tangent = [-normal[1], normal[0]],
        along = polygon.map((p) => G.dot(p, tangent));
      const low = Math.min(...along),
        high = Math.max(...along),
        support = Math.max(...polygon.map((p) => G.dot(p, normal))) + gap;
      const at = (value) =>
        G.add(G.mul(normal, support), G.mul(tangent, value));
      const start = at(low),
        end = at(high),
        points = [
          G.sub(start, G.mul(normal, cap)),
          start,
          end,
          G.sub(end, G.mul(normal, cap)),
        ];
      return {
        side,
        normal,
        tangent,
        angle: G.angle(normal),
        low,
        high,
        support,
        start,
        end,
        points,
        d: "M " + points.map((p) => p.join(" ")).join(" L "),
      };
    });
  }
  function candidates(engine, node, ports, frame) {
    return ports
      .slice()
      .sort((a, b) => a.base - b.base || compareKeys(a, b))
      .map((port) => {
        const edge = engine.doc.edges[port.edge],
          other = engine.center(
            edge[port.type === "source" ? "target" : "source"],
          );
        const options = frame.map((side) => ({
          side: side.side,
          angle: port.base + G.wrap(side.angle - port.base),
          cost: G.wrap(side.angle - port.base) ** 2,
          visible: G.dot(other, side.normal) > side.support + 1e-7,
        }));
        let allowed = options.filter((o) => o.visible);
        // During a physical overlap there may be no exterior side. Keep drawing a
        // finite, deterministic connection until repulsion separates the objects.
        if (!allowed.length)
          allowed = [
            options.reduce((a, b) => (b.cost < a.cost - 1e-12 ? b : a)),
          ];
        return { port, allowed };
      });
  }
  function assign(items, mask) {
    let best = null;
    // Fix the first side, then find the cheapest nondecreasing sequence around
    // the frame. This keeps neighbors in natural cyclic order across the seam.
    for (const first of items[0].allowed.filter((o) => mask & (1 << o.side))) {
      let states = [{ ...first, previous: null }];
      for (const item of items.slice(1)) {
        const next = [];
        for (const option of item.allowed) {
          if (
            !(mask & (1 << option.side)) ||
            option.angle > first.angle + G.TAU + 1e-7
          )
            continue;
          let previous = null;
          for (const state of states)
            if (
              state.angle <= option.angle + 1e-7 &&
              (!previous || state.cost < previous.cost - 1e-12)
            )
              previous = state;
          if (previous)
            next.push({
              ...option,
              cost: option.cost + previous.cost,
              previous,
            });
        }
        states = next;
        if (!states.length) break;
      }
      for (const state of states)
        if (!best || state.cost < best.cost - 1e-12) best = state;
    }
    if (!best) return null;
    const result = { cost: best.cost, sides: [] };
    for (let p = best; p; p = p.previous) result.sides.push(p.side);
    result.sides.reverse();
    return result;
  }
  function choose(items) {
    let best = null;
    for (let count = 1; count <= 4; count++) {
      for (let mask = 1; mask < 16; mask++) {
        if (mask.toString(2).replace(/0/g, "").length !== count) continue;
        const result = assign(items, mask);
        if (result && (!best || result.cost < best.cost - 1e-12)) best = result;
      }
      if (best) return best.sides;
    }
    // Only overlapping objects can make exterior access and order incompatible.
    return items.map(({ port }) =>
      normals
        .map((n) => G.wrap(G.angle(n) - port.base) ** 2)
        .reduce(
          (best, cost, side, all) => (cost < all[best] - 1e-12 ? side : best),
          0,
        ),
    );
  }
  function project(values, spacing) {
    const blocks = [];
    values.forEach((v, i) => {
      blocks.push({ sum: v - i * spacing, count: 1 });
      while (
        blocks.length > 1 &&
        blocks.at(-2).sum / blocks.at(-2).count >
          blocks.at(-1).sum / blocks.at(-1).count
      ) {
        const b = blocks.pop(),
          a = blocks.pop();
        blocks.push({ sum: a.sum + b.sum, count: a.count + b.count });
      }
    });
    const high = 1 - (values.length - 1) * spacing;
    return blocks
      .flatMap((b) => Array(b.count).fill(G.clamp(b.sum / b.count, 0, high)))
      .map((v, i) => v + i * spacing);
  }
  function attach(engine, node, bracket, ports) {
    const center = engine.center(node),
      inset = Math.min(12, (bracket.high - bracket.low) / 4);
    const low = bracket.low + inset,
      span = bracket.high - inset - low;
    const list = ports
      .slice()
      .sort(
        (a, b) =>
          G.wrap(a.base - bracket.angle) - G.wrap(b.base - bracket.angle) ||
          compareKeys(a, b),
      );
    const distance = bracket.support - G.dot(center, bracket.normal),
      centerAlong = G.dot(center, bracket.tangent);
    const preferred = list.map((p) =>
      G.clamp(
        (centerAlong +
          distance * Math.tan(G.wrap(p.base - bracket.angle)) -
          low) /
          span,
        0,
        1,
      ),
    );
    const spacing = Math.min(12 / span, 1 / Math.max(1, list.length - 1));
    let positions = project(preferred, spacing);
    // Solve the same neighbor attraction / opposite-type repulsion along a line.
    // Always restart from natural positions, so attachment positions are memoryless too.
    for (
      let pass = 0;
      pass < 36 && list.length > 1 && engine.doc.settings.curves > 0;
      pass++
    ) {
      const forces = list.map(() => 0);
      for (let i = 0; i < list.length - 1; i++) {
        const delta = positions[i + 1] - positions[i];
        const force =
          list[i].type === list[i + 1].type
            ? 0.72 * delta
            : -0.005 / (delta + 0.05) ** 2;
        forces[i] += force;
        forces[i + 1] -= force;
      }
      positions = project(
        positions.map((v, i) => {
          const offset =
            v + 0.12 * forces[i] * engine.doc.settings.curves - preferred[i];
          return (
            preferred[i] +
            Math.sign(offset) * Math.max(0, Math.abs(offset) - 0.006)
          );
        }),
        spacing,
      );
    }
    list.forEach((p, i) => {
      const point = G.add(
        G.mul(bracket.normal, bracket.support),
        G.mul(bracket.tangent, low + positions[i] * span),
      );
      p.bracket = { point, normal: bracket.normal, side: bracket.side };
      p.angle = G.angle(G.sub(point, center));
      p.constrained = true;
    });
    bracket.ports = list.map((p) => p.key);
  }
  function sync(engine, grouped) {
    engine.brackets.clear();
    for (const [node, ports] of grouped)
      if (engine.doc.objects[node].type === "group") {
        const frame = sides(engine.polygon(node)),
          items = candidates(engine, node, ports, frame),
          assignment = choose(items),
          used = [];
        frame.forEach((bracket) => {
          const members = items
            .filter((_, i) => assignment[i] === bracket.side)
            .map((item) => item.port);
          if (members.length) {
            attach(engine, node, bracket, members);
            used.push(bracket);
          }
        });
        engine.brackets.set(node, used);
      }
  }
  return { sync, sides };
})();

/* 5. Cosmetic ports. Natural cyclic order is an invariant, including at +/- pi. */
const Curves = (() => {
  const G = Geometry;
  function ordered(ports) {
    return ports
      .slice()
      .sort((a, b) => a.base - b.base || a.key.localeCompare(b.key));
  }
  function project(ports) {
    const list = ordered(ports),
      gap = 1e-5;
    if (list.length < 2) return;
    const blocks = [];
    list.forEach((p, i) => {
      blocks.push({
        sum: p.base + G.wrap(p.angle - p.base) - i * gap,
        count: 1,
      });
      while (
        blocks.length > 1 &&
        blocks.at(-2).sum / blocks.at(-2).count >
          blocks.at(-1).sum / blocks.at(-1).count
      ) {
        const b = blocks.pop(),
          a = blocks.pop();
        blocks.push({ sum: a.sum + b.sum, count: a.count + b.count });
      }
    });
    const v = blocks.flatMap((b) => Array(b.count).fill(b.sum / b.count)),
      span = G.TAU - list.length * gap;
    if (v.at(-1) - v[0] > span) {
      let low = v[0],
        high = v.at(-1) - span;
      for (let i = 0; i < 40; i++) {
        const m = (low + high) / 2,
          derivative = v.reduce(
            (s, x) => s + (x < m ? m - x : x > m + span ? m + span - x : 0),
            0,
          );
        if (derivative > 0) high = m;
        else low = m;
      }
      const floor = (low + high) / 2;
      v.forEach((x, i) => (v[i] = G.clamp(x, floor, floor + span)));
    }
    list.forEach((p, i) => (p.angle = G.wrap(v[i] + i * gap)));
  }
  function sync(engine, dt) {
    const grouped = new Map(),
      active = new Set();
    for (const [id, e] of Object.entries(engine.doc.edges))
      for (const end of ["source", "target"]) {
        const key = id + ":" + end,
          node = e[end],
          other = e[end === "source" ? "target" : "source"];
        const base = G.angle(G.sub(engine.center(other), engine.center(node)));
        let p = engine.ports.get(key);
        if (!p) p = { key, node, type: end, base, angle: base };
        else {
          p.angle = G.wrap(p.angle + G.wrap(base - p.base));
          p.base = base;
          p.node = node;
          p.type = end;
        }
        p.edge = id;
        p.bracket = null;
        engine.ports.set(key, p);
        active.add(key);
        if (!grouped.has(node)) grouped.set(node, []);
        grouped.get(node).push(p);
      }
    for (const key of engine.ports.keys())
      if (!active.has(key)) engine.ports.delete(key);
    for (const ports of grouped.values()) {
      if (engine.doc.objects[ports[0].node].type === "group") continue;
      project(ports);
      const list = ordered(ports),
        forces = new Map(list.map((p) => [p.key, 0]));
      const count = list.length === 2 ? 1 : list.length;
      if (list.length > 1)
        for (let i = 0; i < count; i++) {
          const a = list[i],
            b = list[(i + 1) % list.length],
            delta = G.wrap(b.angle - a.angle);
          if (Math.abs(Math.abs(delta) - Math.PI) < 1e-7) continue;
          const sign = Math.sign(delta) || 1;
          const f =
            a.type === b.type
              ? 0.72 * delta
              : (-sign * 0.15) / (Math.abs(delta) + 0.2) ** 2;
          forces.set(a.key, forces.get(a.key) + f);
          forces.set(b.key, forces.get(b.key) - f);
        }
      for (const p of list) {
        p.constrained = list.length > 1 && engine.doc.settings.curves > 0;
        if (!p.constrained) {
          p.angle = p.base;
          continue;
        }
        const value = G.wrap(
          p.angle +
            dt * forces.get(p.key) * engine.doc.settings.curves -
            p.base,
        );
        const offset =
          Math.sign(value) * Math.max(0, Math.abs(value) - 0.3 * dt);
        p.angle = G.wrap(p.base + G.clamp(offset, -0.7, 0.7));
      }
      project(list);
    }
    Brackets.sync(engine, grouped);
  }
  const pathPoint = (p) => p.map((x) => x.toFixed(3)).join(" ");
  function bezier(points) {
    return {
      points,
      d:
        points.length === 3
          ? `M ${pathPoint(points[0])} Q ${pathPoint(points[1])} ${pathPoint(points[2])}`
          : `M ${pathPoint(points[0])} C ${pathPoint(points[1])} ${pathPoint(points[2])} ${pathPoint(points[3])}`,
      at(t) {
        const u = 1 - t;
        if (points.length === 3)
          return [
            u * u * points[0][0] +
              2 * u * t * points[1][0] +
              t * t * points[2][0],
            u * u * points[0][1] +
              2 * u * t * points[1][1] +
              t * t * points[2][1],
          ];
        if (points.length === 4)
          return [
            u * u * u * points[0][0] +
              3 * u * u * t * points[1][0] +
              3 * u * t * t * points[2][0] +
              t * t * t * points[3][0],
            u * u * u * points[0][1] +
              3 * u * u * t * points[1][1] +
              3 * u * t * t * points[2][1] +
              t * t * t * points[3][1],
          ];
        let row = points;
        while (row.length > 1)
          row = row
            .slice(1)
            .map((p, i) => G.add(G.mul(row[i], 1 - t), G.mul(p, t)));
        return row[0];
      },
    };
  }
  function edge(engine, id) {
    const e = engine.doc.edges[id],
      a = engine.ports.get(id + ":source"),
      b = engine.ports.get(id + ":target");
    if (a.bracket || b.bracket) return bracketEdge(engine, e, a, b);
    const ac = engine.center(e.source),
      bc = engine.center(e.target),
      centerDelta = G.sub(bc, ac);
    const centerAngle = G.angle(centerDelta),
      centerLength = G.length(centerDelta);
    let p = engine.attachment(e.source, a.angle),
      q = engine.attachment(e.target, b.angle);
    if (!a.constrained && !b.constrained)
      return bezier([p, G.mul(G.add(p, q), 0.5), q]);
    if (a.constrained !== b.constrained) {
      const forward = a.constrained,
        port = forward ? a : b,
        fixedCenter = forward ? ac : bc,
        freeCenter = forward ? bc : ac;
      const natural = forward ? centerAngle : centerAngle + Math.PI;
      const deviation = G.clamp(G.wrap(port.angle - natural), -0.7, 0.7);
      // Determine the free attachment once from the shared anchor geometry.
      // Convex hull/ray intersections preserve the constrained port ordering.
      const guide = G.add(
        fixedCenter,
        G.mul(
          G.direction(natural + deviation),
          centerLength / (2 * Math.cos(deviation)),
        ),
      );
      const free = engine.attachment(
        forward ? e.target : e.source,
        G.angle(G.sub(guide, freeCenter)),
      );
      const fixed = forward ? p : q,
        delta = G.sub(free, fixed),
        chord = G.angle(delta);
      const bend = G.clamp(G.wrap(port.angle - chord), -1.05, 1.05);
      const control = G.add(
        fixed,
        G.mul(
          G.direction(chord + bend),
          G.length(delta) / (2 * Math.cos(bend)),
        ),
      );
      return forward
        ? bezier([fixed, control, free])
        : bezier([free, control, fixed]);
    }
    const delta = G.sub(q, p),
      len = G.length(delta),
      theta = G.angle(delta);
    let da = G.clamp(G.wrap(a.angle - theta), -0.85, 0.85);
    let db = G.clamp(G.wrap(b.angle + Math.PI - theta), -0.85, 0.85);
    // This is continuous when either side is the smaller bend. The old either/or
    // branch changed the whole curve at that boundary, while endpoints barely moved.
    if (da * db > 0) {
      const common = Math.sign(da) * Math.min(Math.abs(da), Math.abs(db));
      da -= common;
      db -= common;
    }
    return bezier([
      p,
      G.add(p, G.mul(G.direction(theta + da), len * 0.36)),
      G.sub(q, G.mul(G.direction(theta + db), len * 0.36)),
      q,
    ]);
  }
  function bracketEdge(engine, e, a, b) {
    const p = a.bracket?.point || engine.attachment(e.source, a.angle),
      q = b.bracket?.point || engine.attachment(e.target, b.angle);
    const na = a.bracket?.normal || G.direction(a.angle),
      nb = b.bracket?.normal || G.direction(b.angle);
    if (a.constrained !== b.constrained) {
      const forward = a.constrained,
        fixed = forward ? p : q,
        normal = forward ? na : nb,
        freeId = forward ? e.target : e.source;
      const delta = G.sub(engine.center(freeId), fixed),
        length = G.length(delta);
      const handle = Math.min(
        length * 0.8,
        (length * length) / (2 * Math.max(1, G.dot(delta, normal))),
      );
      const control = G.add(fixed, G.mul(normal, handle));
      const free = engine.attachment(
        freeId,
        G.angle(G.sub(control, engine.center(freeId))),
      );
      return forward
        ? bezier([fixed, control, free])
        : bezier([free, control, fixed]);
    }
    const handle = G.length(G.sub(q, p)) * 0.34;
    return bezier([
      p,
      G.add(p, G.mul(na, handle)),
      G.add(q, G.mul(nb, handle)),
      q,
    ]);
  }
  return { ordered, project, sync, edge, bezier };
})();

export { GraphEngine, Curves, Brackets };
