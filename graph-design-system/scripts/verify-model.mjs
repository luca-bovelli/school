import fs from "node:fs/promises";
import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath, pathToFileURL } from "node:url";
import crypto from "node:crypto";
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const moduleRoot =
  process.env.GRAPH_DS_MODULE_ROOT || path.join(root, "node_modules");
const require = createRequire(path.join(moduleRoot, "../package.json"));
const runtime = path.join(root, "preview/qa/controller-runtime.mjs");
await require("esbuild").build({
  entryPoints: [path.join(root, "src/notebook/NotebookController.ts")],
  bundle: true,
  platform: "node",
  format: "esm",
  outfile: runtime,
});
const { NotebookController } = await import(pathToFileURL(runtime).href);
const coreRuntime = path.join(root, "preview/qa/core-runtime.mjs");
await require("esbuild").build({
  entryPoints: [path.join(root, "src/notebook/graph-core.js")],
  bundle: true,
  platform: "node",
  format: "esm",
  outfile: coreRuntime,
});
const {
  Model,
  Geometry: G,
  Curves,
} = await import(pathToFileURL(coreRuntime).href);
function outlineDistance(polygon, point, closed = true) {
  let distance = Infinity;
  for (let i = 0; i < polygon.length - (closed ? 0 : 1); i++) {
    const a = polygon[i],
      b = polygon[(i + 1) % polygon.length],
      delta = G.sub(b, a);
    const t = G.clamp(
      G.dot(G.sub(point, a), delta) / (G.dot(delta, delta) || 1),
      0,
      1,
    );
    distance = Math.min(
      distance,
      G.length(G.sub(point, G.add(a, G.mul(delta, t)))),
    );
  }
  return distance;
}
const records = [];
function check(name, pass, detail) {
  records.push({ name, pass: !!pass, detail });
  console.log(
    (pass ? "PASS " : "FAIL ") +
      name +
      (detail ? " " + JSON.stringify(detail) : ""),
  );
}
const source = await fs.readFile(
    path.join(root, "reference/graph-original.html"),
    "utf8",
  ),
  core = await fs.readFile(
    path.join(root, "src/notebook/graph-core.js"),
    "utf8",
  );
const originalCore = source
    .slice(
      source.indexOf("/* 1. Geometry."),
      source.indexOf("/* 5. Application state"),
    )
    .trim(),
  extracted = core.slice(0, core.indexOf("export {")).trim();
check(
  "Original geometry preserved; model now uses the canonical typed implementation",
  (
    await require("esbuild").transform(originalCore.split("/* 2.")[0], {
      minify: true,
    })
  ).code ===
    (
      await require("esbuild").transform(
        (
          await fs.readFile(path.join(root, "src/notebook/geometry.js"), "utf8")
        ).split(/export\s*\{/)[0],
        { minify: true },
      )
    ).code,
  crypto.createHash("sha256").update(extracted).digest("hex"),
);
// Visual nesting is independently measured; raw membership remains unpadded.
{
  const d = Model.empty();
  d.objects.a = { type: "node", parent: null, label: "Alpha" };
  d.layout.positions.a = [0, 0];
  const n = new NotebookController(null);
  n.importJSON(JSON.stringify(d));
  n.select(["a"]);
  n.group();
  n.show(null);
  const inner = n.selected[0];
  n.engine.rebuild();
  const node = G.bounds(n.engine.polygon("a")),
    child = G.bounds(n.engine.polygon(inner));
  check(
    "Group has 12 units of visual margin on every side",
    Math.abs(child.x - node.x + 12) < 0.02 &&
      Math.abs(child.y - node.y + 12) < 0.02 &&
      Math.abs(child.r - node.r - 12) < 0.02 &&
      Math.abs(child.b - node.b - 12) < 0.02,
  );
  const center = Model.world(n.document, "a"),
    diagonal = (id) =>
      Math.max(
        ...n.engine
          .polygon(id)
          .map((p) => (p[0] - center[0] + p[1] - center[1]) / Math.SQRT2),
      );
  const base = diagonal("a");
  check(
    "First group corner follows node radius plus margin",
    Math.abs(diagonal(inner) - base - 12) < 0.05,
  );
  n.select([inner]);
  n.group();
  n.show(null);
  const outer = n.selected[0];
  n.engine.rebuild();
  const parent = G.bounds(n.engine.polygon(outer));
  check(
    "Nested group receives its own full visual margin",
    Math.abs(parent.x - child.x + 12) < 1e-6 &&
      Math.abs(parent.y - child.y + 12) < 1e-6 &&
      Math.abs(parent.r - child.r - 12) < 1e-6 &&
      Math.abs(parent.b - child.b - 12) < 1e-6,
  );
  check(
    "Second enclosing corner accumulates the nesting radius",
    Math.abs(diagonal(outer) - base - 24) < 0.05,
  );
  check(
    "Nested visual padding never enters membership geometry",
    Math.abs(lengthRaw(n.engine.realPolygon(outer)) - 360) < 1e-6,
  );
  check("Default membership preview is 500ms", n.groupPreviewMs === 500);
  n.select(["a"]);
  n.reparent(null);
  n.engine.rebuild();
  const empty = G.bounds(n.engine.polygon(inner)),
    origin = Model.world(n.document, inner),
    support = Math.max(
      ...n.engine
        .polygon(inner)
        .map((p) => (p[0] - origin[0] + p[1] - origin[1]) / Math.SQRT2),
    );
  check(
    "Empty group retains its full margin and 30-unit corner",
    Math.abs(empty.r - empty.x - 144) < 0.01 &&
      Math.abs(empty.b - empty.y - 84) < 0.01 &&
      Math.abs(support - 54 / Math.SQRT2 - 30) < 0.05,
  );
  function lengthRaw(points) {
    return points.reduce(
      (sum, p, i) =>
        sum +
        Math.hypot(
          p[0] - points[(i + 1) % points.length][0],
          p[1] - points[(i + 1) % points.length][1],
        ),
      0,
    );
  }
}
const memory = (initial = null) => ({
  value: initial,
  getItem() {
    return this.value;
  },
  setItem(key, value) {
    this.value = value;
  },
});
const fresh = () => {
  const c = new NotebookController(null);
  c.importJSON(
    JSON.stringify({
      schemaVersion: 1,
      objects: {
        a: { type: "node", parent: null, label: "Alpha" },
        b: { type: "node", parent: null, label: "Beta" },
      },
      edges: {},
      layout: { positions: { a: [-160, 0], b: [160, 0] } },
      settings: Model.defaults,
    }),
  );
  c.undoStack = [];
  c.redoStack = [];
  return c;
};
const pointer = (pointerId = 1, other = {}) => ({
  pointerId,
  pointerType: "mouse",
  button: 0,
  shiftKey: false,
  ctrlKey: false,
  metaKey: false,
  altKey: false,
  ...other,
});
{
  const node = fresh();
  node.engine.step = () => {};
  node.connect("a", "b");
  node.frame(1 / 120);
  const id = Object.keys(node.document.edges)[0],
    raw = Curves.edge(node.engine, id),
    spaced = node.paths.get(id);
  check(
    "Connections leave 4 units of breathing room at both node ends",
    Math.abs(outlineDistance(node.engine.polygon("a"), spaced.at(0)) - 4) <
      0.05 &&
      Math.abs(outlineDistance(node.engine.polygon("b"), spaced.at(1)) - 4) <
        0.05,
  );
  node.select(["a"]);
  node.group();
  node.show(null);
  const group = node.selected[0];
  node.connect(group, "b");
  node.frame(1 / 120);
  const grouped = Object.keys(node.document.edges).find(
      (id) => node.document.edges[id].source === group,
    ),
    original = Curves.edge(node.engine, grouped),
    trimmed = node.paths.get(grouped);
  check(
    "Bracket connections receive the same breathing room",
    Math.abs(
      Math.min(
        ...node.engine.brackets
          .get(group)
          .map((b) => outlineDistance(b.points, trimmed.at(0), false)),
      ) - 4,
    ) < 0.05 &&
      Math.abs(outlineDistance(node.engine.polygon("b"), trimmed.at(1)) - 4) <
        0.05,
  );
  check(
    "Rounded bracket paths retain their original anchors",
    node.engine.brackets
      .get(group)
      .every((b) => b.d.includes(" Q ") && b.points.length === 4),
  );
}
let store = memory("{malformed"),
  c = new NotebookController(store);
c.save();
check(
  "Malformed saved graph remains recoverable without overwrite",
  store.value === "{malformed" && c.rejectedSave?.text === "{malformed",
);
const before = c.exportJSON();
check(
  "Rejected import is atomic",
  !c.importJSON("{bad") &&
    c.exportJSON() === before &&
    store.value === "{malformed",
);
c.importJSON(JSON.stringify(Model.empty()));
check(
  "Explicit recovery clears quarantine and saves new graph",
  !c.rejectedSave && JSON.parse(store.value).type === "doc",
);
c = fresh();
const doc = c.exportJSON();
c.select(["a"]);
c.down(pointer(), [340, 400], { object: "a" });
c.move(1, [420, 470]);
c.cancelGesture();
check(
  "Drag cancellation restores exact layout and no history",
  c.exportJSON() === doc &&
    !c.undoStack.length &&
    !c.engine.pinned.size &&
    !c.gesture,
);
c = fresh();
c.select(["a"]);
c.down(pointer(), [340, 400], { object: "a" });
c.move(1, [420, 470]);
c.up(1, [420, 470]);
check("Drag is one transaction", c.undoStack.length === 1);
c.undo();
check(
  "Undo restores exact layout before physics resumes",
  c.exportJSON() === doc,
);
c.redo();
check(
  "Redo restores exact dragged coordinates",
  c.document.layout.positions.a[0] === -80 &&
    c.document.layout.positions.a[1] === 70,
);
c = fresh();
const count = Object.keys(c.document.objects).length,
  id = c.addNote("Connected", "Body", [0, 100], null, "a");
check(
  "Connected creation writes note and edge as one action",
  c.undoStack.length === 1 &&
    Object.values(c.document.edges).some(
      (e) => e.target === id && e.source === "a",
    ),
);
c.undo();
check(
  "One undo removes connected note and connection",
  Object.keys(c.document.objects).length === count &&
    !Object.keys(c.document.edges).length,
);
c = fresh();
c.connect("a", "b");
c.connect("a", "b");
check(
  "Repeated connection is idempotent",
  Object.keys(c.document.edges).length === 1 && c.undoStack.length === 1,
);
c = fresh();
c.select(["a", "b"]);
c.group();
const group = c.selected[0];
c.rename(group, "Ideas");
c.select([group]);
const position = Model.world(c.document, "a");
c.ungroup();
check(
  "Ungroup preserves world positions and members",
  !c.document.objects[group] &&
    JSON.stringify(Model.world(c.document, "a")) === JSON.stringify(position) &&
    c.selected.length === 2,
);
c = fresh();
c.select(["a"]);
c.group();
const g = c.selected[0];
c.show(null);
c.connect(g, "b");
const baseline = c.exportJSON();
c.select(["b"]);
c.reparent(g);
check(
  "Membership accepts a connected node and removes the now internal edge atomically",
  c.document.objects.b.parent === g &&
    Object.keys(c.document.edges).length === 0,
);
check("Ancestor endpoints cannot connect", !c.connect(g, "a"));
c = fresh();
c.connect("a", "b");
c.select(["a", "b"]);
c.group();
const groupRoot = c.selected[0];
c.show(null);
const history = c.undoStack.length;
c.duplicate();
const clone = c.selected[0],
  children = Model.children(c.document, clone);
check(
  "Duplicate remaps subtree, internal edges and parents",
  children.length === 2 &&
    children.every((id) => c.document.objects[id].parent === clone) &&
    Object.values(c.document.edges).some(
      (e) => children.includes(e.source) && children.includes(e.target),
    ) &&
    c.undoStack.length === history + 1,
);
c.undo();
check(
  "Duplicate undo removes whole copied subtree",
  !c.document.objects[clone] &&
    children.every((id) => !c.document.objects[id]) &&
    !!c.document.objects[groupRoot],
);
c = fresh();
let clipboard = "";
let release;
Object.defineProperty(globalThis, "navigator", {
  configurable: true,
  value: {
    clipboard: {
      writeText: async (text) => {
        clipboard = text;
        await new Promise((resolve) => (release = resolve));
      },
      readText: async () => clipboard,
    },
  },
});
c.select(["a"]);
const cutting = c.copy(true);
await new Promise((resolve) => setTimeout(resolve, 0));
c.select(["b"]);
release();
await cutting;
check(
  "Asynchronous cut removes original selection only",
  !c.document.objects.a && !!c.document.objects.b && c.undoStack.length === 1,
);
c.undo();
check("Cut undo restores original subtree", !!c.document.objects.a);
c = fresh();
clipboard = JSON.stringify(c.selectionDocument());
c.select(["a"]);
clipboard = JSON.stringify(c.selectionDocument());
c.lastPoint = [600, 500];
await c.paste();
const pasted = c.selected[0];
check(
  "Paste inserts remapped selection in one command",
  !!pasted &&
    pasted !== "a" &&
    c.document.objects[pasted].label === "Alpha" &&
    c.undoStack.length === 1,
);
const stable = c.exportJSON();
clipboard = "{bad";
await c.paste();
check(
  "Invalid clipboard data leaves document unchanged",
  c.exportJSON() === stable,
);
c = fresh();
c.select(["a"]);
c.down(pointer(1, { pointerType: "touch" }), [340, 400], { object: "a" });
c.down(pointer(2, { pointerType: "touch" }), [660, 400], { object: "b" });
c.up(2, [660, 400]);
c.up(1, [340, 400]);
check(
  "Two finger chord selects each item once",
  c.selected.length === 2 &&
    c.selected.includes("a") &&
    c.selected.includes("b"),
);

c = fresh();
for (const id of ["c", "d"]) {
  c.document.objects[id] = { type: "node", label: id, parent: null };
  c.document.layout.positions[id] = [0, 300];
}
c.select(["a", "b"]);
c.down(pointer(1, { pointerType: "touch" }), [340, 400], { object: "a" });
check(
  "Touching a selected anchor preserves its existing peers",
  c.selected.length === 2,
);
for (const [id, target] of [
  [2, "c"],
  [3, "d"],
]) {
  c.down(pointer(id, { pointerType: "touch" }), [600, 500], { object: target });
  c.up(id, [600, 500]);
}
c.up(1, [340, 400]);
check(
  "Held touch anchor accepts repeated taps without collapsing selection",
  ["a", "b", "c", "d"].every((id) => c.selected.includes(id)),
  c.selected,
);
c = fresh();
c.down(pointer(1, { pointerType: "touch" }), [340, 400], { object: "a" });
c.down(pointer(2, { pointerType: "touch" }), [660, 400], { object: "b" });
c.up(1, [340, 400]);
c.up(2, [660, 400]);
check(
  "Touch chord also works when the anchor lifts first",
  c.selected.includes("a") && c.selected.includes("b"),
);
c = fresh();
c.select(["a", "b"]);
c.down(pointer(1, { pointerType: "touch" }), [340, 400], { object: "a" });
c.up(1, [340, 400]);
check(
  "A tap on an already selected touch item retains the selection",
  c.selected.length === 2,
);
c = fresh();
c.down(pointer(1, { pointerType: "touch" }), [340, 400], { object: "a" });
c.down(pointer(2, { pointerType: "touch" }), [660, 400], { object: "b" });
c.move(2, [750, 400]);
c.up(2, [750, 400]);
c.up(1, [340, 400]);
check(
  "Pinching remains camera navigation and never toggles the second object",
  c.camera.z > 1 && !c.selected.includes("b"),
);
c = fresh();
c.down(pointer(1), [340, 400], { object: "a" });
await new Promise((resolve) => setTimeout(resolve, 480));
check(
  "Mouse long press enters the same connection mode as touch",
  c.gesture?.kind === "connect" && c.gesture.source === "a" && c.gesture.held,
);
c.cancelGesture();
c = fresh();
c.down(pointer(1, { shiftKey: true }), [340, 400], { object: "a" });
await new Promise((resolve) => setTimeout(resolve, 480));
check(
  "Modified desktop presses keep their selection gesture",
  c.gesture?.kind === "pending",
);
c.cancelGesture();
c = fresh();
c.request = { kind: "rename", id: "a" };
let liveSteps = 0;
c.engine.step = () => liveSteps++;
c.frame(1 / 30);
check("Physics advances while a modal is open", liveSteps === 4, liveSteps);
c = fresh();
c.down(pointer(1, { pointerType: "touch" }), [340, 400], { object: "a" });
c.up(1, [340, 400]);
c.down(pointer(1, { pointerType: "touch" }), [340, 400], { object: "a" });
c.down(pointer(2, { pointerType: "touch" }), [660, 400], { object: "b" });
c.up(2, [660, 400]);
c.up(1, [340, 400]);
c.down(pointer(1, { pointerType: "touch" }), [340, 400], { object: "a" });
c.up(1, [340, 400]);
check(
  "A completed selection chord cannot trigger a stale double-tap editor",
  c.request === null && c.selected.length === 2,
);
c = fresh();
const total = c.exportJSON();
c.clear();
c.undo();
check("Clear is reversible", c.exportJSON() === total);
store = memory();
c = new NotebookController(store);
c.save();
const restored = new NotebookController(store);
check(
  "Save reload preserves document and schema",
  restored.exportJSON() === c.exportJSON(),
);
store = memory();
c = new NotebookController(store);
const originalDraft = c.exportJSON(),
  draftBefore = c.snapshot();
const draft = c.writeNoteDraft(
  undefined,
  "Live note",
  "Text",
  [0, 120],
  null,
  "n3",
);
c.writeNoteDraft(draft, "Live note", "More text");
c.save();
check(
  "Draft saves note and connection without fragmenting history",
  !c.undoStack.length &&
    JSON.parse(store.value).content[0].content.some(
      (node) =>
        node.attrs.id === draft &&
        node.content[0].content[0].text === "More text",
    ),
);
c.finishNoteDraft(draftBefore, draft);
check("Whole editing session is one undo step", c.undoStack.length === 1);
c.undo();
check(
  "Draft undo restores entire original graph",
  c.exportJSON() === originalDraft,
);
c = fresh();
const emptyBefore = c.snapshot(),
  emptyDraft = c.writeNoteDraft(undefined, "Temporary", "", [0, 0], null);
c.writeNoteDraft(emptyDraft, "", "");
c.finishNoteDraft(emptyBefore, emptyDraft, true);
check(
  "Discarding a cleared new draft leaves no empty note or history",
  Object.keys(c.document.objects).length === 2 && !c.undoStack.length,
);

{
  const actualNow = performance.now.bind(performance);
  let tick = 10000;
  performance.now = () => tick;
  const grouped = () => {
    const c = fresh();
    c.select(["a", "b"]);
    c.group();
    c.show(null);
    c.undoStack = [];
    return c;
  };
  const length = (points) =>
    points.reduce(
      (sum, p, i) =>
        sum +
        Math.hypot(
          p[0] - points[(i + 1) % points.length][0],
          p[1] - points[(i + 1) % points.length][1],
        ),
      0,
    );
  c = grouped();
  const group = c.selected[0],
    beforeDeparture = c.exportJSON(),
    initialReal = length(c.engine.realPolygon(group));
  const startPoint = c.toScreen(Model.world(c.document, "a"));
  c.down(pointer(1), startPoint, { object: "a" });
  c.move(1, [startPoint[0], startPoint[1] + 350]);
  check(
    "Membership geometry uses four rectangular corners",
    c.engine.realPolygon("a").length === 4,
  );
  check(
    "Visual hull padding is excluded from the perimeter budget",
    c.engine.hullBudgets.get(group) === initialReal &&
      length(c.engine.polygon(group)) > length(c.engine.realPolygon(group)),
  );
  check(
    "Projected real hull obeys its 150 percent perimeter budget",
    length(c.engine.realPolygon(group)) <= initialReal * 1.5 + 0.01,
  );
  const desired = Model.world(c.document, "a");
  check(
    "Projection leaves the actual node under the pointer",
    Math.abs(desired[1] - (c.toWorld(startPoint)[1] + 350)) < 0.0001,
  );
  c.move(1, [startPoint[0], startPoint[1] + 900]);
  check(
    "Departure starts a full half-second preview",
    c.gesture.drop?.departing &&
      c.gesture.drop.until === tick + 500 &&
      c.document.objects.a.parent === group,
  );
  check(
    "Visual hull excludes the preview member",
    !c.engine.realPolygon(group).some((p) => p[1] > 200),
  );
  check(
    "Hidden return hull uses a 125 percent budget",
    !!c.engine.returnPolygon(group) &&
      length(c.engine.returnPolygon(group)) <= initialReal * 1.25 + 0.01,
  );
  check(
    "Only the dragged object is pinned",
    c.engine.pinned.size === 1 &&
      c.engine.frozen("a") &&
      !c.engine.frozen("b") &&
      !c.engine.frozen(group),
  );
  const siblingBefore = Model.world(c.document, "b");
  tick += 150;
  c.frame(0.04);
  check(
    "Siblings keep simulating during departure preview",
    Math.hypot(
      ...Model.world(c.document, "b").map((n, i) => n - siblingBefore[i]),
    ) > 0.00001,
  );
  check(
    "Membership remains unchanged at 250ms",
    c.document.objects.a.parent === group,
  );
  c.move(1, startPoint);
  check(
    "Return during the window restores visible membership",
    !c.gesture.drop &&
      !c.engine.returnPolygon(group) &&
      c.document.objects.a.parent === group,
  );
  c.move(1, [startPoint[0], startPoint[1] + 900]);
  tick += 499;
  c.frame(1 / 120);
  check(
    "Departure does not commit before the full dwell",
    c.document.objects.a.parent === group,
  );
  tick += 1;
  c.frame(1 / 120);
  check(
    "Departure commits after half a second and removes the return hull",
    c.document.objects.a.parent === null &&
      !c.engine.returnPolygon(group) &&
      !c.engine.hullBudgets.has(group),
  );
  c.up(1, [startPoint[0], startPoint[1] + 900]);
  c.undo();
  check(
    "Departure and live simulation remain one exact undo transaction",
    c.exportJSON() === beforeDeparture,
  );
  c = grouped();
  const earlyGroup = c.selected[0],
    earlyStart = c.toScreen(Model.world(c.document, "a"));
  c.down(pointer(1), earlyStart, { object: "a" });
  c.move(1, [earlyStart[0], earlyStart[1] + 900]);
  tick += 300;
  c.up(1, [earlyStart[0], earlyStart[1] + 900]);
  check(
    "Early departure release commits membership and clears provisional geometry",
    c.document.objects.a.parent === null &&
      !c.engine.returnHulls.size &&
      !c.engine.hullBudgets.size,
  );
  c = fresh();
  c.select(["b"]);
  c.group();
  c.show(null);
  const entryGroup = c.selected[0],
    entryStart = c.toScreen(Model.world(c.document, "a")),
    entryPoint = c.toScreen(c.engine.center(entryGroup));
  c.down(pointer(1), entryStart, { object: "a" });
  c.move(1, entryPoint);
  check(
    "Touching a group starts a half-second entry preview",
    c.gesture.drop?.parent === entryGroup &&
      c.gesture.drop.until === tick + 500 &&
      c.document.objects.a.parent === null,
  );
  tick += 300;
  c.frame(1 / 120);
  c.move(1, entryStart);
  check(
    "Leaving the perimeter cancels entry timing",
    !c.gesture.drop && c.document.objects.a.parent === null,
  );
  c.move(1, c.toScreen(c.engine.center(entryGroup)));
  tick += 499;
  c.frame(1 / 120);
  check(
    "Re-entry requires a new continuous full half-second",
    c.document.objects.a.parent === null,
  );
  tick += 1;
  c.frame(1 / 120);
  check(
    "Continuous half-second entry joins the group",
    c.document.objects.a.parent === entryGroup,
  );
  c.cancelGesture();
  c = fresh();
  c.select(["b"]);
  c.group();
  c.show(null);
  const releaseEntryGroup = c.selected[0],
    releaseEntryBefore = c.exportJSON(),
    releaseEntryStart = c.toScreen(Model.world(c.document, "a")),
    releaseEntryPoint = c.toScreen(c.engine.center(releaseEntryGroup));
  c.down(pointer(1), releaseEntryStart, { object: "a" });
  c.move(1, releaseEntryPoint);
  tick += 100;
  const releaseEntryWorld = Model.world(c.document, "a");
  c.up(1, releaseEntryPoint);
  check(
    "Early entry release commits the preview without moving the node",
    c.document.objects.a.parent === releaseEntryGroup &&
      JSON.stringify(Model.world(c.document, "a")) ===
        JSON.stringify(releaseEntryWorld) &&
      !c.engine.hullBudgets.size &&
      !c.engine.returnHulls.size,
  );
  c.undo();
  check(
    "Early entry release remains one exact undo transaction",
    c.exportJSON() === releaseEntryBefore,
  );
  c = fresh();
  const connectionStart = c.toScreen(c.engine.center("a")),
    connectionEnd = c.toScreen(c.engine.center("b"));
  c.down(pointer(1, { button: 2 }), connectionStart, { object: "a" });
  c.move(1, connectionEnd);
  c.up(1, connectionEnd);
  check(
    "Right-drag connects a node without a tool button or picker",
    Object.values(c.document.edges).some(
      (e) => e.source === "a" && e.target === "b",
    ) && !c.request,
  );
  c = fresh();
  c.select(["a"]);
  c.connectSelection();
  check(
    "Single-node connection shortcut arms the canvas without a sheet",
    c.connectionSource === "a" && !c.request,
  );
  c.down(pointer(1), c.toScreen(c.engine.center("b")), { object: "b" });
  c.up(1, c.toScreen(c.engine.center("b")));
  check(
    "Clicking a destination completes the hotkey connection",
    Object.values(c.document.edges).some(
      (e) => e.source === "a" && e.target === "b",
    ) && !c.connectionSource,
  );
  c = grouped();
  const expiredGroup = c.selected[0],
    expiredStart = c.toScreen(Model.world(c.document, "a"));
  c.down(pointer(1), expiredStart, { object: "a" });
  c.move(1, [expiredStart[0], expiredStart[1] + 900]);
  tick += 501;
  c.engine.rebuild();
  check(
    "Return geometry expires even before the next simulation frame",
    !c.engine.returnPolygon(expiredGroup),
  );
  c.move(1, expiredStart);
  check(
    "A late pointer event cannot revive expired membership",
    c.document.objects.a.parent === null,
  );
  c.cancelGesture();
  c = fresh();
  c.select(["a"]);
  c.group();
  c.show(null);
  const soleGroup = c.selected[0],
    soleStart = c.toScreen(Model.world(c.document, "a"));
  c.down(pointer(1), soleStart, { object: "a" });
  c.move(1, [soleStart[0], soleStart[1] + 600]);
  check(
    "The last member can leave instead of dragging its hull indefinitely",
    !!c.gesture.drop?.departing,
  );
  tick += 501;
  c.frame(1 / 120);
  check(
    "A single-member group uses the same half-second departure",
    c.document.objects.a.parent === null,
  );
  c.cancelGesture();
  c = fresh();
  c.select(["a"]);
  c.group();
  c.show(null);
  const innerGroup = c.selected[0];
  c.select([innerGroup, "b"]);
  c.group();
  c.show(null);
  const outerGroup = c.selected[0],
    nestedStart = c.toScreen(Model.world(c.document, "a"));
  c.down(pointer(1), nestedStart, { object: "a" });
  const outerBudget = length(c.engine.realPolygon(outerGroup));
  c.move(1, [nestedStart[0] + 250, nestedStart[1]]);
  check(
    "Nested departure previews the nearest containing ancestor",
    c.gesture.drop?.departing && c.gesture.drop.parent === outerGroup,
  );
  tick += 501;
  c.frame(1 / 120);
  check(
    "Nested departure retains the original ancestor perimeter budget",
    c.document.objects.a.parent === outerGroup &&
      c.engine.hullBudgets.get(outerGroup) === outerBudget &&
      !c.engine.hullBudgets.has(innerGroup),
    {
      parent: c.document.objects.a.parent,
      outerGroup,
      budgets: [...c.engine.hullBudgets],
      outerBudget,
      drop: c.gesture.drop,
    },
  );
  c.cancelGesture();
  const nestedGroupDrag = (empty = false) => {
    const result = fresh();
    result.select(["a", "b"]);
    result.group();
    result.show(null);
    const child = result.selected[0];
    const sibling = "sibling";
    result.document.objects[sibling] = {
      type: "node",
      parent: null,
      label: "Sibling",
      content: "",
    };
    result.document.layout.positions[sibling] = [0, 180];
    result.engine.rebuild();
    result.select([child, sibling]);
    result.group();
    result.show(null);
    const parent = result.selected[0];
    if (empty) {
      Model.remove(result.document, ["a", "b"]);
      result.engine.rebuild();
    }
    result.engine.step = () => {};
    result.select([child]);
    const start = result.toScreen(result.engine.center(child));
    const geometry = JSON.stringify(result.engine.shapes.get(child).points);
    result.down(pointer(1), start, { object: child });
    result.move(1, [start[0] + 900, start[1]]);
    check(
      (empty ? "Empty" : "Populated") + " child group starts departure preview",
      result.gesture.drop?.departing &&
        result.document.objects[child].parent === parent,
    );
    check(
      (empty ? "Empty" : "Populated") +
        " child group keeps its own hull during departure",
      JSON.stringify(result.engine.shapes.get(child).points) === geometry,
    );
    const childWorld = Model.world(result.document, child);
    tick += 499;
    result.frame(1 / 120);
    check(
      (empty ? "Empty" : "Populated") +
        " child group retains half-second dwell",
      result.document.objects[child].parent === parent,
    );
    tick += 1;
    result.frame(1 / 120);
    check(
      (empty ? "Empty" : "Populated") +
        " child group leaves after dwell without changing world position",
      result.document.objects[child].parent === null &&
        JSON.stringify(Model.world(result.document, child)) ===
          JSON.stringify(childWorld),
    );
    result.up(1, [start[0] + 900, start[1]]);
    result.undo();
    check(
      (empty ? "Empty" : "Populated") +
        " child group departure undo restores nesting",
      result.document.objects[child].parent === parent,
    );
  };
  nestedGroupDrag();
  nestedGroupDrag(true);
  performance.now = actualNow;
}
{
  const built = await require("esbuild").build({
    entryPoints: [path.join(root, "src/notebook/hullProjection.ts")],
    bundle: true,
    platform: "node",
    format: "esm",
    write: false,
  });
  const { projectHull, perimeter } = await import(
    "data:text/javascript;base64," +
      Buffer.from(built.outputFiles[0].text).toString("base64")
  );
  const fixed = [
      [-150, -40],
      [110, -60],
      [170, 30],
      [0, 100],
    ],
    box = G.rectangle(100, 60),
    limit = perimeter(G.hull([...fixed, ...box])) * 1.5;
  let bounded = true,
    nearest = true,
    improvesRadial = false;
  for (const position of [
    [650, 350],
    [-650, 350],
    [650, -350],
    [-650, -350],
    [0, 750],
    [750, 0],
  ]) {
    const moving = box.map((p) => G.add(p, position)),
      projected = projectHull(fixed, moving, limit),
      offset = projected.correction;
    bounded &&= perimeter(projected.points) <= limit + 0.003;
    const distance = G.length(offset);
    // Feasible translations in a local neighborhood must not be closer to the pointer.
    for (let x = -20; x <= 20; x += 2)
      for (let y = -20; y <= 20; y += 2) {
        const alternative = G.add(offset, [x, y]),
          poly = G.hull([
            ...fixed,
            ...moving.map((p) => G.add(p, alternative)),
          ]);
        if (perimeter(poly) <= limit && G.length(alternative) < distance - 0.05)
          nearest = false;
      }
    const anchor = G.sub(G.centroid(G.hull(fixed)), G.centroid(G.hull(moving)));
    let lo = 0,
      hi = 1;
    for (let i = 0; i < 40; i++) {
      const t = (lo + hi) / 2,
        q = G.mul(anchor, t);
      if (
        perimeter(G.hull([...fixed, ...moving.map((p) => G.add(p, q))])) > limit
      )
        lo = t;
      else hi = t;
    }
    improvesRadial ||= distance < G.length(G.mul(anchor, hi)) - 0.5;
  }
  check("Projection respects its budget across all drag directions", bounded);
  check(
    "Asymmetric projection is locally closest among feasible positions",
    nearest,
  );
  check(
    "Closest-position projection improves on radial clamping",
    improvesRadial,
  );
}

// Regressions: notebook semantics remove invalidated connections without blocking membership.
{
  const n = fresh();
  n.engine.step = () => {};
  n.select(["a"]);
  n.group();
  n.show(null);
  const group = n.selected[0];
  check(
    "New groups have an empty name",
    n.document.objects[group].label === "",
  );
  n.rename(group, "  ");
  check(
    "Accepting an empty name leaves the group unlabeled",
    n.document.objects[group].label === "",
  );
  n.connect(group, "b");
  const before = n.snapshot(),
    world = Model.world(n.document, "b");
  n.select(["b"]);
  n.reparent(group);
  check(
    "Connected node can enter its endpoint group and the edge disappears",
    n.document.objects.b.parent === group &&
      Object.keys(n.document.edges).length === 0 &&
      JSON.stringify(Model.world(n.document, "b")) === JSON.stringify(world),
  );
  n.undo();
  check(
    "Undo restores the removed group connection and membership",
    JSON.stringify(n.document) === JSON.stringify(before),
  );
  n.select([group]);
  n.ungroup();
  check(
    "Ungroup removes endpoint edges and the group without creating a substitute node",
    !n.document.objects[group] &&
      !n.document.layout.positions[group] &&
      Object.keys(n.document.edges).length === 0 &&
      n.document.objects.a.parent === null,
  );
  check(
    "Ungroup preserves the world positions of external connected nodes",
    JSON.stringify(Model.world(n.document, "b")) === JSON.stringify(world),
  );
  n.undo();
  check(
    "Ungroup undo restores its group and connections",
    JSON.stringify(n.document) === JSON.stringify(before),
  );
}
await fs.writeFile(
  path.join(root, "preview/qa/model-results.json"),
  JSON.stringify(records, null, 2),
);
await fs.unlink(runtime);
if (records.some((r) => !r.pass)) process.exitCode = 1;
