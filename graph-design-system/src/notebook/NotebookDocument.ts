import { Extension, getSchema, type Extensions } from "@tiptap/core";
import StarterKit from "@tiptap/starter-kit";
import {
  closeHistory,
  history,
  redo,
  redoDepth,
  undo,
  undoDepth,
} from "@tiptap/pm/history";
import type { Node as PMNode, Schema } from "@tiptap/pm/model";
import { EditorState, type Transaction } from "@tiptap/pm/state";
import {
  fromGraphDocument,
  toGraphDocument,
  type GraphDocument,
  type JSONNode,
} from "./document";
import { graphExtensions } from "./tiptap";
import type { GraphState } from "./types";

// Metadata participates in the same transaction/history as the document content.
// Import/export keeps arbitrary existing root attributes losslessly.
const DocumentAttributes = Extension.create({
  name: "graphDocumentAttributes",
  addGlobalAttributes: () => [
    {
      types: ["doc"],
      attributes: { __graphDocumentAttributes: { default: null } },
    },
  ],
});
const same = (a: unknown, b: unknown) =>
  JSON.stringify(a) === JSON.stringify(b);

/** Tiptap schema and ProseMirror document/history engine, independent of a DOM view. */
export class NotebookDocument {
  readonly schema: Schema;
  private current: EditorState;
  private readonly plugins = [history({ depth: 60 })];
  constructor(document: GraphDocument, extensions: Extensions = [StarterKit]) {
    this.schema = getSchema([
      ...extensions,
      ...graphExtensions,
      DocumentAttributes,
    ]);
    this.current = EditorState.create({
      schema: this.schema,
      doc: this.parse(document),
      plugins: this.plugins,
    });
  }
  get state() {
    return this.current;
  }
  get undoDepth() {
    return undoDepth(this.current);
  }
  get redoDepth() {
    return redoDepth(this.current);
  }

  private parse(document: GraphDocument) {
    const declared = this.schema.nodes.doc.spec.attrs || {};
    const native: Record<string, unknown> = {},
      extras: Record<string, unknown> = {};
    for (const [name, value] of Object.entries(document.attrs || {})) {
      if (name !== "__graphDocumentAttributes" && Object.hasOwn(declared, name))
        native[name] = value;
      else extras[name] = value;
    }
    const input = {
      ...document,
      attrs: {
        ...native,
        __graphDocumentAttributes: Object.keys(extras).length ? extras : null,
      },
    };
    // ProseMirror rejects unknown node/mark types but normally discards unknown attrs.
    // Reject those instead: a consumer can supply its actual text extensions.
    const check = (node: JSONNode) => {
      const type = this.schema.nodes[node.type];
      if (!type) throw Error("Unsupported text element: " + node.type);
      for (const name of Object.keys(node.attrs || {}))
        if (!Object.hasOwn(type.spec.attrs || {}, name))
          throw Error("Unsupported attribute: " + node.type + "." + name);
      for (const mark of node.marks || []) {
        const spec = this.schema.marks[mark.type]?.spec;
        if (!spec) throw Error("Unsupported text mark: " + mark.type);
        for (const name of Object.keys(mark.attrs || {}))
          if (!Object.hasOwn(spec.attrs || {}, name))
            throw Error(
              "Unsupported mark attribute: " + mark.type + "." + name,
            );
      }
      node.content?.forEach(check);
    };
    check(input);
    const doc = this.schema.nodeFromJSON(input);
    doc.check();
    return doc;
  }

  private serialize(document: PMNode): GraphDocument {
    const serialize = (node: PMNode): JSONNode => {
      const json: JSONNode = {
        type: node.type.name,
        ...(Object.keys(node.attrs).length ? { attrs: { ...node.attrs } } : {}),
        ...(node.isText ? { text: node.text } : {}),
        ...(node.marks.length
          ? { marks: node.marks.map((mark) => mark.toJSON()) }
          : {}),
      };
      if (node.type.name === "doc") {
        const { __graphDocumentAttributes, ...native } = node.attrs;
        const attrs = { ...native, ...__graphDocumentAttributes };
        if (Object.keys(attrs).length) json.attrs = attrs;
        else delete json.attrs;
      } else if (!node.type.name.startsWith("graph")) {
        for (const name of Object.keys(json.attrs || {}))
          if (same(json.attrs![name], node.type.spec.attrs?.[name]?.default))
            delete json.attrs![name];
        if (json.attrs && !Object.keys(json.attrs).length) delete json.attrs;
      }
      if (json.marks)
        json.marks = json.marks.map((mark) => {
          const attrs = { ...mark.attrs },
            defaults = this.schema.marks[mark.type].spec.attrs;
          for (const name of Object.keys(attrs))
            if (same(attrs[name], defaults?.[name]?.default))
              delete attrs[name];
          return {
            type: mark.type,
            ...(Object.keys(attrs).length ? { attrs } : {}),
          };
        });
      if (node.childCount)
        json.content = Array.from({ length: node.childCount }, (_, i) =>
          serialize(node.child(i)),
        );
      return json;
    };
    return structuredClone(serialize(document)) as GraphDocument;
  }
  toJSON(): GraphDocument {
    return this.serialize(this.current.doc);
  }

  /** Delta steps share untouched nodes and avoid whole-document history copies. */
  private patch(
    tr: Transaction,
    previous: PMNode,
    next: PMNode,
    position = -1,
  ) {
    for (const name of Object.keys(next.attrs)) {
      if (same(previous.attrs[name], next.attrs[name])) continue;
      if (position < 0) tr.setDocAttribute(name, next.attrs[name]);
      else tr.setNodeAttribute(position, name, next.attrs[name]);
    }
    if (previous.content.eq(next.content)) return;
    const stableChildren =
      previous.childCount === next.childCount &&
      Array.from({ length: previous.childCount }, (_, i) => {
        const a = previous.child(i),
          b = next.child(i);
        return (
          !a.isText &&
          a.type === b.type &&
          a.attrs.id === b.attrs.id &&
          a.marks.length === b.marks.length &&
          a.marks.every((m, j) => m.eq(b.marks[j]))
        );
      }).every(Boolean);
    if (stableChildren) {
      let offset = previous.content.size;
      // Right to left keeps earlier positions valid after text changes.
      for (let i = previous.childCount - 1; i >= 0; i--) {
        const a = previous.child(i),
          b = next.child(i);
        offset -= a.nodeSize;
        if (!a.eq(b)) this.patch(tr, a, b, position + 1 + offset);
      }
      return;
    }
    const start = previous.content.findDiffStart(next.content);
    if (start === null) return;
    const end = previous.content.findDiffEnd(next.content)!;
    const overlap = start - Math.min(end.a, end.b);
    if (overlap > 0) {
      end.a += overlap;
      end.b += overlap;
    }
    const origin = position + 1;
    tr.replace(origin + start, origin + end.a, next.slice(start, end.b));
  }

  /** Physics positions are non-history attributes; they never replace text/topology. */
  private withLayout(graph: GraphState, state: EditorState) {
    const tr = state.tr;
    state.doc.descendants((node, position) => {
      if (node.type.name !== "graph") return true;
      if (node.attrs.id !== (graph.graphId || "graph-1")) return false;
      node.descendants((object, relative) => {
        const point = graph.layout.positions[object.attrs.id];
        if (!point || !["graphNode", "graphGroup"].includes(object.type.name))
          return;
        if (object.attrs.x !== point[0])
          tr.setNodeAttribute(position + 1 + relative, "x", point[0]);
        if (object.attrs.y !== point[1])
          tr.setNodeAttribute(position + 1 + relative, "y", point[1]);
      });
      return false;
    });
    return tr.docChanged
      ? state.apply(tr.setMeta("addToHistory", false))
      : state;
  }
  syncLayout(graph: GraphState) {
    this.current = this.withLayout(graph, this.current);
  }

  commit(before: GraphState, next: GraphState) {
    const target = this.parse(toGraphDocument(next)); // Validate before touching state/history.
    this.syncLayout(before);
    const tr = closeHistory(this.current.tr);
    this.patch(tr, this.current.doc, target);
    if (!tr.docChanged) return false;
    this.current = this.current.apply(tr);
    this.current = this.current.apply(closeHistory(this.current.tr));
    return true;
  }

  /** Same transaction entry point for graph edits and future host rich text. */
  dispatch(tr: Transaction, graphId?: string, live?: GraphState) {
    let candidate = this.current.applyTransaction(tr).state;
    candidate.doc.check();
    const graph = fromGraphDocument(this.serialize(candidate.doc), graphId);
    if (live) {
      const before = fromGraphDocument(
        this.serialize(this.current.doc),
        graphId,
      );
      for (const [id, object] of Object.entries(graph.objects)) {
        if (
          live.objects[id]?.parent !== object.parent ||
          before.objects[id]?.parent !== object.parent
        )
          continue;
        for (const axis of [0, 1])
          if (
            before.layout.positions[id][axis] ===
            graph.layout.positions[id][axis]
          )
            graph.layout.positions[id][axis] = live.layout.positions[id][axis];
      }
      candidate = this.withLayout(graph, candidate);
    }
    this.current = candidate;
    return graph;
  }
  undo(graphId?: string) {
    let result: GraphState | undefined;
    undo(this.current, (tr) => {
      result = this.dispatch(tr, graphId);
    });
    return result;
  }
  redo(graphId?: string) {
    let result: GraphState | undefined;
    redo(this.current, (tr) => {
      result = this.dispatch(tr, graphId);
    });
    return result;
  }
  reset(document: GraphDocument) {
    this.current = EditorState.create({
      schema: this.schema,
      doc: this.parse(document),
      plugins: this.plugins,
    });
  }
}
