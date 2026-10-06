import { Geometry as G } from "../../geometry/vector.js";
import type { GeometryKind, GraphObject, GraphState, Point } from "../types";
const clone = <T>(value: T): T => JSON.parse(JSON.stringify(value));
const defaults: GraphState["settings"] = {
  spring: "manhattan",
  repulsion: "euclidean",
  gravity: "euclidean",
  speed: 1.8,
  breathing: 1,
  curves: 1,
};
const empty = (): GraphState => ({
  schemaVersion: 1,
  objects: {},
  edges: {},
  layout: { positions: {} },
  settings: { ...defaults },
});
const indices = new WeakMap<GraphState, Map<string | null, string[]>>();
function index(d: GraphState) {
  const map = new Map<string | null, string[]>();
  for (const [id, object] of Object.entries(d.objects)) {
    const siblings = map.get(object.parent) || [];
    siblings.push(id);
    map.set(object.parent, siblings);
  }
  indices.set(d, map);
  return map;
}
const children = (d: GraphState, parent: string | null) => [
  ...((indices.get(d) || index(d)).get(parent) || []),
];
function chain(d: GraphState, id: string) {
  const out: string[] = [];
  let next: string | null = id;
  while (next !== null) {
    out.push(next);
    next = d.objects[next].parent;
  }
  return out;
}
function ancestor(
  d: GraphState,
  a: string,
  b: string,
  parents?: Map<string, string | null>,
) {
  let next: string | null = b;
  while (next !== null) {
    if (a === next) return true;
    next = parents?.has(next) ? parents.get(next)! : d.objects[next].parent;
  }
  return false;
}
const canConnect = (d: GraphState, a: string, b: string) =>
  Object.hasOwn(d.objects, a) &&
  Object.hasOwn(d.objects, b) &&
  !ancestor(d, a, b) &&
  !ancestor(d, b, a);
const world = (d: GraphState, id: string): Point =>
  chain(d, id).reduce((p, key) => G.add(p, d.layout.positions[key]), [
    0, 0,
  ] as Point);
function commonScope(d: GraphState, ids: string[]) {
  const paths = ids.map((id) => [...chain(d, id).slice(1), null]);
  return (
    paths[0]?.find((scope) => paths.every((path) => path.includes(scope))) ??
    null
  );
}
function representative(
  d: GraphState,
  id: string,
  scope: string | null,
): string | null {
  let next: string | null = id;
  while (d.objects[next].parent !== scope) {
    next = d.objects[next].parent;
    if (next === null) return null;
  }
  return next;
}
function normalize(d: GraphState, ids: string[]) {
  const valid = [...new Set(ids)].filter((id) => Object.hasOwn(d.objects, id));
  const roots = valid.filter(
    (id) => !valid.some((other) => id !== other && ancestor(d, other, id)),
  );
  if (roots.length < 2) return roots;
  const scope = commonScope(d, roots);
  return [
    ...new Set(
      roots
        .map((id) => representative(d, id, scope))
        .filter((id): id is string => id !== null),
    ),
  ];
}
function route(d: GraphState, edge: GraphState["edges"][string]) {
  if (!canConnect(d, edge.source, edge.target)) return null;
  const scope = commonScope(d, [edge.source, edge.target]);
  return {
    scope,
    a: representative(d, edge.source, scope),
    b: representative(d, edge.target, scope),
  };
}
function id(d: GraphState, prefix: string) {
  let n = 1;
  while (
    Object.hasOwn(d.objects, prefix + n) ||
    Object.hasOwn(d.edges, prefix + n)
  )
    n++;
  return prefix + n;
}
function group(d: GraphState, ids: string[], label = "") {
  ids = normalize(d, ids);
  if (!ids.length) return null;
  const parent = d.objects[ids[0]].parent;
  const center = G.mul(
    ids.reduce((p, key) => G.add(p, d.layout.positions[key]), [0, 0] as Point),
    1 / ids.length,
  );
  const key = id(d, "g");
  d.objects[key] = { type: "group", parent, label };
  d.layout.positions[key] = center;
  for (const member of ids) {
    d.objects[member].parent = key;
    d.layout.positions[member] = G.sub(d.layout.positions[member], center);
  }
  index(d);
  return key;
}
function reparentError(d: GraphState, ids: string[], parent: string | null) {
  if (parent !== null && d.objects[parent]?.type !== "group")
    return "Choose a group.";
  for (const key of ids) {
    if (!d.objects[key]) return "This object no longer exists.";
    if (parent !== null && ancestor(d, key, parent))
      return "A group cannot move into itself.";
  }
  return null;
}
/** Membership changes remove newly internal connections as part of the same command. */
function reparent(d: GraphState, ids: string[], parent: string | null) {
  const error = reparentError(d, ids, parent);
  if (error) throw Error(error);
  const origin: Point = parent === null ? [0, 0] : world(d, parent),
    positions = ids.map((key) => world(d, key));
  ids.forEach((key, i) => {
    d.objects[key].parent = parent;
    d.layout.positions[key] = G.sub(positions[i], origin);
  });
  for (const [key, edge] of Object.entries(d.edges))
    if (!canConnect(d, edge.source, edge.target)) delete d.edges[key];
  index(d);
}
function ungroup(d: GraphState, key: string) {
  const object = d.objects[key];
  if (object?.type !== "group") return [];
  const members = children(d, key);
  for (const [id, edge] of Object.entries(d.edges))
    if (edge.source === key || edge.target === key) delete d.edges[id];
  reparent(d, members, object.parent);
  delete d.objects[key];
  delete d.layout.positions[key];
  index(d);
  return members;
}
function remove(d: GraphState, ids: string[], edgeIds: string[] = []) {
  const doomed = new Set(
    Object.keys(d.objects).filter((key) =>
      ids.some((id) => ancestor(d, id, key)),
    ),
  );
  for (const [id, edge] of Object.entries(d.edges))
    if (
      edgeIds.includes(id) ||
      doomed.has(edge.source) ||
      doomed.has(edge.target)
    )
      delete d.edges[id];
  for (const id of doomed) {
    delete d.objects[id];
    delete d.layout.positions[id];
  }
  index(d);
}
function isRecord(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === "object" && !Array.isArray(value);
}
/** Validate the spatial index. Tiptap rich text and persistence limits are checked by document.ts. */
function validate(raw: unknown): GraphState {
  if (
    !isRecord(raw) ||
    raw.schemaVersion !== 1 ||
    !isRecord(raw.objects) ||
    !isRecord(raw.edges)
  )
    throw Error("Expected a graph with schemaVersion: 1, objects, and edges.");
  if (Object.keys(raw.objects).length > 500)
    throw Error("A graph supports up to 500 objects.");
  if (Object.keys(raw.edges).length > 2000)
    throw Error("A graph supports up to 2000 connections.");
  const d = empty(),
    reserved = new Set(["__proto__", "constructor", "prototype"]);
  const positions =
    isRecord(raw.layout) && isRecord(raw.layout.positions)
      ? raw.layout.positions
      : {};
  for (const [id, object] of Object.entries(raw.objects)) {
    if (
      !id ||
      id.length > 200 ||
      reserved.has(id) ||
      !isRecord(object) ||
      !["node", "group"].includes(String(object.type))
    )
      throw Error("Invalid object: " + id);
    const type = object.type as GraphObject["type"],
      label = String(object.label ?? (type === "node" ? "Untitled" : ""));
    d.objects[id] = {
      type,
      parent: (object.parent ?? null) as string | null,
      label,
    };
    if (type === "node") d.objects[id].content = String(object.content ?? "");
    const point = positions[id];
    if (
      point !== undefined &&
      (!Array.isArray(point) ||
        point.length !== 2 ||
        !point.every(Number.isFinite) ||
        point.some((x) => Math.abs(x) > 1e7))
    )
      throw Error("Invalid position: " + id);
    const n = Object.keys(d.objects).length;
    d.layout.positions[id] = point
      ? [...(point as Point)]
      : [Math.cos(n * 2.4) * 100, Math.sin(n * 2.4) * 100];
  }
  for (const id of Object.keys(d.objects)) {
    const seen = new Set([id]);
    let parent = d.objects[id].parent,
      depth = 0;
    while (parent !== null) {
      if (
        typeof parent !== "string" ||
        !Object.hasOwn(d.objects, parent) ||
        d.objects[parent].type !== "group"
      )
        throw Error("Missing parent group for " + id);
      if (seen.has(parent)) throw Error("A group cannot contain itself.");
      if (++depth > 30) throw Error("Groups are nested too deeply.");
      seen.add(parent);
      parent = d.objects[parent].parent;
    }
  }
  for (const [id, edge] of Object.entries(raw.edges)) {
    if (
      !id ||
      id.length > 200 ||
      reserved.has(id) ||
      Object.hasOwn(d.objects, id) ||
      !isRecord(edge) ||
      typeof edge.source !== "string" ||
      typeof edge.target !== "string" ||
      !Object.hasOwn(d.objects, edge.source) ||
      !Object.hasOwn(d.objects, edge.target)
    )
      throw Error("Invalid connection: " + id);
    if (!canConnect(d, edge.source, edge.target))
      throw Error(
        "Connection " +
          id +
          ": an object cannot connect to itself or a containing group.",
      );
    d.edges[id] = {
      source: edge.source,
      target: edge.target,
      label: String(edge.label ?? ""),
    };
  }
  const settings = isRecord(raw.settings) ? raw.settings : {};
  for (const key of ["spring", "repulsion", "gravity"] as const)
    if (["manhattan", "euclidean", "chebyshev"].includes(String(settings[key])))
      d.settings[key] = settings[key] as GeometryKind;
  for (const [key, min, max] of [
    ["speed", 0.5, 3],
    ["breathing", 0.5, 2],
    ["curves", 0, 2],
  ] as const)
    if (typeof settings[key] === "number" && Number.isFinite(settings[key]))
      d.settings[key] = G.clamp(settings[key], min, max);
  index(d);
  return d;
}
function sample(): GraphState {
  const d = empty();
  d.objects = {
    g1: { type: "group", parent: null, label: "Evidence" },
    n1: {
      type: "node",
      parent: "g1",
      label: "Observation",
      content: "What did you notice?\n\nKeep the evidence here.",
    },
    n2: { type: "node", parent: "g1", label: "A second clue", content: "" },
    n3: {
      type: "node",
      parent: null,
      label: "An idea",
      content: "Open a node to keep the details with your graph.",
    },
    n4: { type: "node", parent: null, label: "A conclusion", content: "" },
  };
  d.layout.positions = {
    g1: [-240, -35],
    n1: [0, -67],
    n2: [0, 67],
    n3: [60, -35],
    n4: [300, -35],
  };
  d.edges = {
    e1: { source: "n1", target: "n3", label: "suggests" },
    e2: { source: "n2", target: "n3", label: "" },
    e3: { source: "n3", target: "n4", label: "supports" },
  };
  index(d);
  return d;
}
export const NotebookModel = {
  clone,
  defaults,
  empty,
  sample,
  validate,
  index,
  children,
  chain,
  ancestor,
  canConnect,
  world,
  commonScope,
  representative,
  normalize,
  route,
  id,
  group,
  reparentError,
  reparent,
  ungroup,
  remove,
};
