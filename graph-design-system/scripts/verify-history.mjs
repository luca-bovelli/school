import { Mark, Node } from "@tiptap/core";
import StarterKit from "@tiptap/starter-kit";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { build } from "esbuild";
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const runtime = path.join(root, "preview/qa/history-runtime.mjs");
await build({
  entryPoints: [path.join(root, "src/app/createNotebookController.ts")],
  bundle: true,
  platform: "node",
  format: "esm",
  outfile: runtime,
});
const { NotebookController } = await import(pathToFileURL(runtime));
const records = [];
function test(name, action) {
  try {
    action();
    records.push({ name, pass: true });
    console.log("PASS " + name);
  } catch (error) {
    records.push({ name, pass: false, error: error.stack });
    console.error("FAIL " + name + " " + error.stack);
  }
}
function create() {
  const c = new NotebookController(null);
  const doc = JSON.parse(c.exportJSON());
  doc.content.unshift({
    type: "paragraph",
    content: [{ type: "text", text: "Text before the graph" }],
  });
  assert.equal(c.importJSON(JSON.stringify(doc)), true);
  c.resetHistory();
  return c;
}
const c = create();
test("Actual ProseMirror document state owns the graph and surrounding text", () => {
  assert.equal(c.history.state.doc.type.name, "doc");
  assert.equal(c.history.state.doc.child(1).type.name, "graph");
  assert.equal(c.canUndo, false);
});
test("Text and graph commands share one undo/redo timeline", () => {
  c.applyTransaction(c.history.state.tr.insertText("Edited ", 1));
  c.rename("n3", "Renamed node");
  c.applyTransaction(
    c.history.state.tr.addMark(1, 8, c.history.schema.marks.bold.create()),
  );
  assert.equal(c.history.undoDepth, 3);
  c.undo();
  assert.equal(c.document.beforeGraph[0].content[0].marks, undefined);
  assert.equal(c.document.objects.n3.label, "Renamed node");
  c.undo();
  assert.notEqual(c.document.objects.n3.label, "Renamed node");
  assert.match(c.document.beforeGraph[0].content[0].text, /^Edited /);
  c.undo();
  assert.equal(
    c.document.beforeGraph[0].content[0].text,
    "Text before the graph",
  );
  c.redo();
  c.redo();
  c.redo();
  assert.equal(c.document.objects.n3.label, "Renamed node");
  assert.equal(c.document.beforeGraph[0].content[0].marks[0].type, "bold");
});
test("Rapid independent attribute edits remain separate undo events", () => {
  const n = create();
  n.rename("n3", "One");
  n.rename("n3", "Two");
  n.rename("n3", "Three");
  assert.equal(n.history.undoDepth, 3);
  n.undo();
  assert.equal(n.document.objects.n3.label, "Two");
  n.undo();
  assert.equal(n.document.objects.n3.label, "One");
});
test("Physics/layout synchronization adds no history and retains redo", () => {
  const n = create();
  n.rename("n3", "Edited");
  n.undo();
  const body = n.history.state.doc.child(0);
  n.document.layout.positions.n3 = [613, 811];
  n.history.syncLayout(n.document);
  assert.equal(n.history.undoDepth, 0);
  assert.equal(n.history.redoDepth, 1);
  assert.equal(n.history.state.doc.child(0), body);
  n.redo();
  assert.equal(n.document.objects.n3.label, "Edited");
  assert.deepEqual(n.document.layout.positions.n3, [613, 811]);
});
test("Title edits share a large note body instead of copying it into history", () => {
  const n = create();
  n.editNote("n3", "Large", "a".repeat(90000));
  n.resetHistory();
  let body;
  n.history.state.doc.descendants((node) => {
    if (node.type.name === "graphNode" && node.attrs.id === "n3")
      body = node.content;
  });
  n.rename("n3", "Changed");
  let after;
  n.history.state.doc.descendants((node) => {
    if (node.type.name === "graphNode" && node.attrs.id === "n3")
      after = node.content;
  });
  assert.ok(
    after.child(0).child(0) === body.child(0).child(0),
    "Unchanged text node must be shared",
  );
  assert.equal(n.history.undoDepth, 1);
  n.undo();
  assert.equal(n.document.objects.n3.content.length, 90000);
});
test("Native text transactions update note content and persist its marks", () => {
  const n = create();
  let position;
  n.history.state.doc.descendants((node, pos) => {
    if (node.type.name === "graphNode" && node.attrs.id === "n3")
      position = pos + 2;
  });
  n.applyTransaction(
    n.history.state.tr
      .insertText("Rich text", position)
      .addMark(position, position + 9, n.history.schema.marks.italic.create()),
  );
  assert.match(n.document.objects.n3.content, /Rich text/);
  assert.equal(
    n.document.objects.n3.body[0].content[0].marks[0].type,
    "italic",
  );
  n.rename("n3", "Keep the marks");
  n.undo();
  assert.equal(
    n.document.objects.n3.body[0].content[0].marks[0].type,
    "italic",
  );
});
test("Native text edits preserve live physics positions, velocity and active UI", () => {
  const n = create();
  n.select(["n3"]);
  n.show({ kind: "editor", id: "n3" });
  n.document.layout.positions.n3 = [500, 600];
  n.engine.velocities.set("n3", [13, 17]);
  n.applyTransaction(n.history.state.tr.insertText("Live ", 1));
  assert.deepEqual(n.document.layout.positions.n3, [500, 600]);
  assert.deepEqual(n.engine.velocities.get("n3"), [13, 17]);
  assert.deepEqual(n.selected, ["n3"]);
  assert.equal(n.request.kind, "editor");
  n.undo();
  assert.deepEqual(n.document.layout.positions.n3, [500, 600]);
});
test("Explicit layout transactions retain their requested coordinates", () => {
  const n = create();
  n.document.layout.positions.n3 = [500, 600];
  let p;
  n.history.state.doc.descendants((node, pos) => {
    if (node.type.name === "graphNode" && node.attrs.id === "n3") p = pos;
  });
  n.applyTransaction(n.history.state.tr.setNodeAttribute(p, "x", 123));
  assert.deepEqual(n.document.layout.positions.n3, [123, 600]);
});
test("Exported document metadata cannot mutate the immutable state", () => {
  const n = create(),
    doc = JSON.parse(n.exportJSON());
  doc.attrs = { custom: { value: 1 } };
  n.importJSON(JSON.stringify(doc));
  const json = n.history.toJSON();
  json.attrs.custom.value = 2;
  assert.equal(n.history.toJSON().attrs.custom.value, 1);
});
test("No-op graph commands preserve the redo branch", () => {
  const n = create();
  n.rename("n3", "Changed");
  n.undo();
  n.rename("n3", n.document.objects.n3.label);
  assert.equal(n.canRedo, true);
});
test("Unsupported text extensions reject atomically instead of dropping data", () => {
  const n = create(),
    before = n.exportJSON(),
    doc = JSON.parse(before);
  doc.content.unshift({ type: "customWidget", attrs: { id: "keep-me" } });
  assert.equal(n.importJSON(JSON.stringify(doc)), false);
  assert.equal(n.exportJSON(), before);
  assert.equal(n.canUndo, false);
  doc.content.shift();
  doc.content[0].attrs = { customAttribute: "keep-me" };
  assert.equal(n.importJSON(JSON.stringify(doc)), false);
  assert.equal(n.exportJSON(), before);
});
test("Host-provided text extensions participate in the shared schema and history", () => {
  const colour = Mark.create({
    name: "customColour",
    addAttributes: () => ({ colour: { default: "yellow" } }),
  });
  const n = new NotebookController(null, {
    textExtensions: [StarterKit, colour],
  });
  const doc = JSON.parse(n.exportJSON());
  doc.content.unshift({
    type: "paragraph",
    content: [
      {
        type: "text",
        text: "Custom",
        marks: [{ type: "customColour", attrs: { colour: "red" } }],
      },
    ],
  });
  assert.equal(n.importJSON(JSON.stringify(doc)), true);
  n.resetHistory();
  n.rename("n3", "Custom schema");
  n.undo();
  assert.deepEqual(JSON.parse(n.exportJSON()).content[0], doc.content[0]);
});
test("Registered document attrs remain native and share undo with preserved metadata", () => {
  const root = Node.create({
    name: "doc",
    topNode: true,
    content: "block+",
    addAttributes: () => ({ owner: { default: null } }),
  });
  const n = new NotebookController(null, {
    textExtensions: [StarterKit.configure({ document: false }), root],
  });
  const doc = JSON.parse(n.exportJSON());
  doc.attrs = { owner: "science", custom: { value: 3 } };
  assert.equal(n.importJSON(JSON.stringify(doc)), true);
  n.resetHistory();
  assert.equal(n.history.state.doc.attrs.owner, "science");
  n.applyTransaction(n.history.state.tr.setDocAttribute("owner", "art"));
  assert.deepEqual(JSON.parse(n.exportJSON()).attrs, {
    owner: "art",
    custom: { value: 3 },
  });
  n.undo();
  assert.deepEqual(JSON.parse(n.exportJSON()).attrs, doc.attrs);
});
test("Unsupported saved text is quarantined and is never overwritten", () => {
  const doc = JSON.parse(create().exportJSON());
  doc.content.unshift({ type: "customWidget" });
  const raw = JSON.stringify(doc);
  let writes = 0;
  const n = new NotebookController({
    getItem: () => raw,
    setItem: () => writes++,
  });
  assert.equal(n.rejectedSave.text, raw);
  n.save();
  assert.equal(writes, 0);
});
test("An invalid graph transaction leaves both document and history unchanged", () => {
  const n = create(),
    before = n.exportJSON(),
    old = n.history.state;
  let position;
  old.doc.descendants((node, pos) => {
    if (node.type.name === "graphEdge") position = pos;
  });
  assert.throws(() =>
    n.applyTransaction(old.tr.setNodeAttribute(position, "source", "missing")),
  );
  assert.equal(n.exportJSON(), before);
  assert.equal(n.history.state, old);
});
await fs.writeFile(
  path.join(root, "preview/qa/history-results.json"),
  JSON.stringify(records, null, 2),
);
await fs.unlink(runtime);
if (records.some((r) => !r.pass)) process.exitCode = 1;
