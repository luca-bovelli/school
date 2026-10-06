import assert from "node:assert/strict";
import fs from "node:fs/promises";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { build } from "esbuild";
const root = path.resolve(import.meta.dirname, ".."),
  runtime = path.join(root, "preview/qa/session-runtime.mjs");
await fs.mkdir(path.dirname(runtime), { recursive: true });
await build({
  stdin: {
    contents:
      'export * from "./src/entries/notebook";export * from "./src/document";',
    resolveDir: root,
  },
  bundle: true,
  platform: "node",
  format: "esm",
  outfile: runtime,
  loader: { ".glsl": "text" },
});
const {
  GraphController,
  DocumentSession,
  createNotebookSession,
  NotebookController,
} = await import(pathToFileURL(runtime));
const seed = JSON.parse(new NotebookController(null).exportJSON()),
  first = seed.content.find((node) => node.type === "graph");
first.attrs.id = "first";
const second = structuredClone(first);
second.attrs.id = "second";
seed.content = [
  { type: "paragraph", content: [{ type: "text", text: "Before" }] },
  first,
  { type: "paragraph", content: [{ type: "text", text: "Between" }] },
  second,
];
const session = createNotebookSession(seed),
  a = new GraphController({ session, graphId: "first" }),
  b = new GraphController({ session, graphId: "second" });
const originalA = a.getCanvasSnapshot(),
  originalB = b.getCanvasSnapshot();
session.dispatch(session.state.tr.insertText("Edited ", 1));
assert.equal(a.getCanvasSnapshot(), originalA);
assert.equal(b.getCanvasSnapshot(), originalB);
assert.equal(a.canUndo, true);
console.log(
  "PASS Text outside graphs updates shared history without invalidating either canvas",
);
a.rename("n3", "First edit");
b.rename("n3", "Second edit");
let output = session.toJSON();
assert.equal(output.content[0].content[0].text, "Edited Before");
const label = (doc, id) =>
  doc.content
    .find((node) => node.type === "graph" && node.attrs.id === id)
    .content.find((node) => node.type === "graphNode" && node.attrs.id === "n3")
    .attrs.label;
assert.equal(label(output, "first"), "First edit");
assert.equal(label(output, "second"), "Second edit");
assert.equal(session.undoDepth, 3);
assert.equal(label(JSON.parse(a.exportJSON()), "second"), "Second edit");
console.log(
  "PASS Stale projections cannot overwrite sibling text or a different graph",
);
session.undo();
assert.notEqual(b.document.objects.n3.label, "Second edit");
assert.equal(a.document.objects.n3.label, "First edit");
session.undo();
assert.notEqual(a.document.objects.n3.label, "First edit");
session.undo();
assert.equal(session.toJSON().content[0].content[0].text, "Before");
session.redo();
session.redo();
session.redo();
assert.equal(a.document.objects.n3.label, "First edit");
assert.equal(b.document.objects.n3.label, "Second edit");
console.log(
  "PASS Direct document edits and two graph controllers share one undo/redo timeline",
);
const mirror = new GraphController({ session, graphId: "first" });
a.rename("n3", "Shared graph");
assert.equal(mirror.document.objects.n3.label, "Shared graph");
mirror.select(["n3"]);
mirror.document.layout.positions.n3 = [555, 777];
mirror.engine.velocities.set("n3", [13, 17]);
let p;
session.state.doc.descendants((node, pos) => {
  if (node.type.name === "graph" && node.attrs.id === "first")
    node.descendants((child, relative) => {
      if (child.type.name === "graphNode" && child.attrs.id === "n3")
        p = pos + 1 + relative;
    });
});
session.dispatch(session.state.tr.setNodeAttribute(p, "label", "Native edit"));
assert.deepEqual(mirror.document.layout.positions.n3, [555, 777]);
assert.deepEqual(mirror.engine.velocities.get("n3"), [13, 17]);
assert.deepEqual(mirror.selected, ["n3"]);
console.log(
  "PASS Mounted views of the same graph receive native edits without resetting physics or selection",
);
const state = session.state;
assert.throws(() => session.dispatch(state.tr.setNodeAttribute(p, "id", "n1")));
assert.equal(session.state, state);
console.log(
  "PASS Invalid edits reject atomically before document/history/subscribers change",
);
mirror.dispose();
a.rename("n3", "After disposal");
assert.equal(mirror.document.objects.n3.label, "Native edit");
console.log(
  "PASS Disposing a graph view unsubscribes without destroying the shared session",
);
let graphPosition, graphSize;
session.state.doc.forEach((node, position) => {
  if (node.type.name === "graph" && node.attrs.id === "first") {
    graphPosition = position;
    graphSize = node.nodeSize;
  }
});
session.dispatch(
  session.state.tr.delete(graphPosition, graphPosition + graphSize),
);
assert.equal(Object.keys(a.document.objects).length, 0);
a.undo();
assert.equal(a.document.objects.n3.label, "After disposal");
a.redo();
assert.equal(Object.keys(a.document.objects).length, 0);
assert.equal(b.document.objects.n3.label, "Second edit");
a.undo();
assert.equal(a.document.objects.n3.label, "After disposal");
console.log(
  "PASS Removing an embedded graph and undoing/redoing its removal leaves no stale or phantom graph",
);
const textOnly = new DocumentSession({
  type: "doc",
  content: [
    { type: "paragraph", content: [{ type: "text", text: "Plain text" }] },
  ],
});
textOnly.dispatch(textOnly.state.tr.insertText("Rich ", 1));
assert.equal(textOnly.undoDepth, 1);
textOnly.undo();
assert.equal(textOnly.toJSON().content[0].content[0].text, "Plain text");
console.log(
  "PASS Generic document engine works without registering any graph nodes",
);
for (const c of [a, b]) c.dispose();
await fs.unlink(runtime);
