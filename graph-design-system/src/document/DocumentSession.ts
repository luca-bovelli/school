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
import { EditorState, type Plugin, type Transaction } from "@tiptap/pm/state";
import type { DocumentJSON, JSONNode } from "./types";
// Metadata participates in the same transaction/history as the document content.
// Import/export keeps arbitrary existing root attributes losslessly.
export const DocumentAttributes = Extension.create({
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

export interface DocumentChange {
  state: EditorState;
  previous: EditorState;
  /** Identifies the initiating adapter, so its own view can finish the local command. */
  origin?: unknown;
}
export interface DocumentSessionOptions {
  /** An editing adapter can supply its exact schema and plugins; state/history stay shared. */
  schema?: Schema;
  plugins?: readonly Plugin[];
  extensions?: Extensions;
  preserveDefaultAttributes?: readonly string[];
  validate?: (document: DocumentJSON) => void;
}
/** One document/history authority. Rendering, graph geometry and storage are injected elsewhere. */
export class DocumentSession {
  readonly schema: Schema;
  private current: EditorState;
  private readonly plugins: readonly Plugin[];
  private readonly preserveDefaultAttributes: Set<string>;
  private readonly validate?: DocumentSessionOptions["validate"];
  private listeners = new Set<(change: DocumentChange) => void>();
  constructor(document: DocumentJSON, options: DocumentSessionOptions = {}) {
    this.plugins = options.plugins || [history({ depth: 60 })];
    this.preserveDefaultAttributes = new Set(options.preserveDefaultAttributes);
    this.validate = options.validate;
    this.schema =
      options.schema ||
      getSchema([...(options.extensions || [StarterKit]), DocumentAttributes]);
    this.current = EditorState.create({
      schema: this.schema,
      doc: this.parse(document),
      plugins: this.plugins,
    });
    this.validate?.(this.toJSON());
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
  subscribe = (listener: (change: DocumentChange) => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };
  /** Build and validate an entire change before publishing it to any editor. */
  validateState(state: EditorState) {
    if (state.schema !== this.schema)
      throw Error("A transaction belongs to a different document schema.");
    state.doc.check();
    this.validate?.(this.serialize(state.doc));
  }
  transact(build: (state: EditorState) => EditorState, origin?: unknown) {
    const previous = this.current;
    const state = build(previous);
    if (state === previous) return false;
    this.validateState(state);
    this.current = state;
    const change = { state, previous, origin };
    for (const listener of this.listeners) listener(change);
    return true;
  }
  dispatch(transaction: Transaction, origin?: unknown) {
    return this.transact(
      (state) => state.applyTransaction(transaction).state,
      origin,
    );
  }
  /** Generic delta replacement, used for completed commands and imports. */
  replace(state: EditorState, document: PMNode) {
    const tr = closeHistory(state.tr);
    this.patch(tr, state.doc, document);
    if (!tr.docChanged) return state;
    const next = state.applyTransaction(tr).state;
    return next.apply(closeHistory(next.tr));
  }
  undo(origin?: unknown) {
    return undo(this.current, (tr) => {
      this.dispatch(tr, origin);
    });
  }
  redo(origin?: unknown) {
    return redo(this.current, (tr) => {
      this.dispatch(tr, origin);
    });
  }
  reset(document: DocumentJSON, origin?: unknown) {
    const doc = this.parse(document);
    this.transact(
      () =>
        EditorState.create({ schema: this.schema, doc, plugins: this.plugins }),
      origin,
    );
  }
  parse(document: DocumentJSON) {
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

  serialize(document: PMNode): DocumentJSON {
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
      } else if (!this.preserveDefaultAttributes.has(node.type.name)) {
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
    return structuredClone(serialize(document)) as DocumentJSON;
  }
  toJSON(): DocumentJSON {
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
}
