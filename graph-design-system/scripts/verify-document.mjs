import fs from "node:fs/promises";
import path from "node:path";
import assert from "node:assert/strict";
import { fileURLToPath, pathToFileURL } from "node:url";
import { build } from "esbuild";
import { getSchema } from "@tiptap/core";
import StarterKit from "@tiptap/starter-kit";
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), ".."),
  out = path.join(root, "preview/qa");
await fs.mkdir(out, { recursive: true });
await build({
  entryPoints: {
    document: "src/graph/model/document.ts",
    controller: "src/app/createNotebookController.ts",
    tiptap: "src/graph/nodes/schema.ts",
  },
  absWorkingDir: root,
  outdir: out,
  bundle: true,
  platform: "node",
  format: "esm",
  external: ["@tiptap/core"],
});
const { toGraphDocument, fromGraphDocument, setNoteText } = await import(
  pathToFileURL(path.join(out, "document.js"))
);
const { NotebookController } = await import(
  pathToFileURL(path.join(out, "controller.js"))
);
const { graphExtensions } = await import(
  pathToFileURL(path.join(out, "tiptap.js"))
);
const schema = getSchema([StarterKit, ...graphExtensions]);
const records = [];
function test(name, action) {
  try {
    action();
    records.push({ name, pass: true });
    console.log("PASS " + name);
  } catch (error) {
    records.push({ name, pass: false, error: error.message });
    console.error("FAIL " + name + " " + error.message);
  }
}
const c = new NotebookController(null);
const exported = JSON.parse(c.exportJSON());
test("Default graph is valid against the actual Tiptap schema", () =>
  schema.nodeFromJSON(exported).check());
test("Empty graph is valid against the actual Tiptap schema", () => {
  c.clear();
  schema.nodeFromJSON(JSON.parse(c.exportJSON())).check();
});
const doc = structuredClone(exported);
doc.content.unshift({
  type: "heading",
  attrs: { level: 2 },
  content: [{ type: "text", text: "My notebook" }],
});
doc.content.push({
  type: "paragraph",
  content: [
    { type: "text", text: "After the graph", marks: [{ type: "italic" }] },
  ],
});
const graph = doc.content[1],
  group = graph.content.find((n) => n.type === "graphGroup"),
  node = group.content[0];
node.content = [
  {
    type: "paragraph",
    content: [
      { type: "text", text: "Bold ", marks: [{ type: "bold" }] },
      { type: "text", text: "plain ", marks: [{ type: "italic" }] },
      {
        type: "text",
        text: "link",
        marks: [{ type: "link", attrs: { href: "https://example.com" } }],
      },
    ],
  },
];
node.attrs.metadata = { colour: "blue", custom: { score: 3 } };
const state = fromGraphDocument(doc);
test("Graph is one element among ordinary Tiptap text blocks", () =>
  schema.nodeFromJSON(doc).check());
test("Rich text marks, metadata and surrounding text survive round trips", () =>
  assert.deepEqual(toGraphDocument(state), doc));
test("Document attributes survive the graph round trip", () => {
  const withAttributes = structuredClone(doc);
  withAttributes.attrs = { notebookId: "science", revision: 3 };
  assert.deepEqual(
    toGraphDocument(fromGraphDocument(withAttributes)),
    withAttributes,
  );
});
test("Clear canvas preserves surrounding text, other graphs and exact undo", () => {
  const input = structuredClone(doc),
    second = structuredClone(graph);
  second.attrs.id = "second";
  input.attrs = { notebookId: "science" };
  input.content.push(second);
  const controller = new NotebookController(null);
  assert.equal(controller.importJSON(JSON.stringify(input)), true);
  controller.clear();
  const result = JSON.parse(controller.exportJSON());
  assert.deepEqual(result.attrs, input.attrs);
  assert.deepEqual(result.content[0], input.content[0]);
  assert.equal(result.content[1].content?.length || 0, 0);
  assert.deepEqual(result.content.slice(2), input.content.slice(2));
  controller.undo();
  assert.deepEqual(JSON.parse(controller.exportJSON()), input);
});
test("Title edits retain rich text exactly", () => {
  state.objects[node.attrs.id].label = "Changed";
  setNoteText(state.objects[node.attrs.id], "Bold plain link");
  assert.deepEqual(
    toGraphDocument(state).content[1].content[0].content[0].content,
    node.content,
  );
});
test("Nested group positions and edges retain their identities", () => {
  const restored = fromGraphDocument(toGraphDocument(state));
  assert.deepEqual(restored.layout, state.layout);
  assert.deepEqual(restored.edges, state.edges);
});
test("Multiple graphs can coexist; only the chosen graph changes", () => {
  const multi = structuredClone(doc);
  const second = structuredClone(graph);
  second.attrs.id = "second";
  multi.content.push(second);
  const selected = fromGraphDocument(multi, "second");
  selected.objects[node.attrs.id].label = "Second graph edit";
  const result = toGraphDocument(selected);
  assert.deepEqual(result.content[1], graph);
  assert.equal(
    result.content.at(-1).content[0].content[0].attrs.label,
    "Second graph edit",
  );
  schema.nodeFromJSON(result).check();
});
test("Legacy storage migrates without deleting the original save", () => {
  const legacy = {
    schemaVersion: 1,
    objects: {
      n: { type: "node", parent: null, label: "Old", content: "One\n\nTwo" },
    },
    edges: {},
    layout: { positions: { n: [13, -9] } },
    settings: state.settings,
  };
  const values = new Map([["graph-notebook-v1", JSON.stringify(legacy)]]);
  const storage = {
    getItem: (key) => values.get(key) || null,
    setItem: (key, value) => values.set(key, value),
  };
  const migrated = new NotebookController(storage);
  migrated.save();
  assert.equal(JSON.parse(values.get("graph-notebook-v2")).type, "doc");
  assert.equal(values.get("graph-notebook-v1"), JSON.stringify(legacy));
  assert.deepEqual(migrated.document.layout.positions.n, [13, -9]);
  assert.equal(migrated.document.objects.n.content, "One\n\nTwo");
});
test("Capacity failure is atomic and the previous selection remains", () => {
  const cap = new NotebookController(null);
  cap.clear();
  cap.command(() => {
    for (let i = 0; i < 500; i++) {
      cap.document.objects["n" + i] = {
        type: "node",
        parent: null,
        label: "N",
        content: "",
      };
      cap.document.layout.positions["n" + i] = [i * 200, 0];
    }
  });
  cap.select(["n0"]);
  const before = cap.exportJSON();
  cap.duplicate();
  assert.equal(cap.exportJSON(), before);
  assert.deepEqual(cap.selected, ["n0"]);
  const reopen = fromGraphDocument(JSON.parse(cap.exportJSON()));
  assert.equal(Object.keys(reopen.objects).length, 500);
});
test("Deleted IDs never inherit a previous object velocity", () => {
  const clean = new NotebookController(null);
  clean.clear();
  let id = clean.addNote("One", "", [0, 0], null);
  clean.engine.velocities.set(id, [100, 0]);
  clean.select([id]);
  clean.remove();
  const next = clean.addNote("Two", "", [0, 0], null);
  assert.equal(clean.engine.velocities.get(next), undefined);
  assert.equal(clean.engine.shapes.size, 1);
});
test("Malformed document import does not replace an existing graph", () => {
  const bad = new NotebookController(null),
    before = bad.exportJSON();
  const altered = structuredClone(exported);
  altered.content[0].content[0].attrs.x = Infinity;
  assert.equal(bad.importJSON(JSON.stringify(altered)), false);
  assert.equal(bad.exportJSON(), before);
});
await fs.writeFile(
  path.join(out, "document-results.json"),
  JSON.stringify(records, null, 2),
);
if (records.some((r) => !r.pass)) process.exitCode = 1;
