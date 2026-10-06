import type { Extensions } from "@tiptap/core";
import type { EditorState, Transaction } from "@tiptap/pm/state";
import type { DocumentJSON } from "../document/types";
import { DocumentSession } from "../document/DocumentSession";
import { createNotebookSession } from "./documentSession";
import { fromGraphDocument, toGraphDocument } from "./model/document";
import { preserveLiveLayout } from "./model/liveLayout";
import type { GraphState } from "./types";
/** Graph projection and completed commands over the host's document session. */
export class GraphDocument {
  readonly session: DocumentSession;
  constructor(
    document: DocumentJSON | DocumentSession,
    extensions?: Extensions,
  ) {
    this.session =
      document instanceof DocumentSession
        ? document
        : createNotebookSession(document, extensions);
  }
  get state() {
    return this.session.state;
  }
  get schema() {
    return this.session.schema;
  }
  get undoDepth() {
    return this.session.undoDepth;
  }
  get redoDepth() {
    return this.session.redoDepth;
  }
  toJSON() {
    return this.session.toJSON();
  }
  project(graphId?: string, live?: GraphState, previous?: EditorState) {
    const graph = fromGraphDocument(this.toJSON(), graphId);
    return live && previous
      ? preserveLiveLayout(
          graph,
          fromGraphDocument(this.session.serialize(previous.doc), graphId),
          live,
        )
      : graph;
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
    this.session.transact((state) => this.withLayout(graph, state), this);
  }

  /** Replace only this graph in the latest document; sibling text/graphs cannot be overwritten by a stale projection. */
  export(graph: GraphState) {
    const document = this.toJSON();
    const id = graph.graphId || "graph-1";
    const index = document.content.findIndex(
      (node) => node.type === "graph" && node.attrs?.id === id,
    );
    if (index < 0) throw Error("The graph is no longer in this document.");
    const node = toGraphDocument(graph).content.find(
      (node) => node.type === "graph" && node.attrs?.id === id,
    )!;
    document.content[index] = node;
    return document;
  }
  commit(before: GraphState, next: GraphState, wholeDocument = false) {
    const document = wholeDocument ? toGraphDocument(next) : this.export(next);
    if (
      !wholeDocument &&
      JSON.stringify(before.documentAttributes) !==
        JSON.stringify(next.documentAttributes)
    )
      document.attrs = next.documentAttributes;
    const target = this.session.parse(document);
    return this.session.transact(
      (state) => this.session.replace(this.withLayout(before, state), target),
      this,
    );
  }
  /** Native text transactions retain live simulation positions unless those attributes were edited. */
  dispatch(tr: Transaction, graphId?: string, live?: GraphState) {
    let result!: GraphState;
    this.session.transact((state) => {
      let candidate = state.applyTransaction(tr).state;
      candidate.doc.check();
      result = fromGraphDocument(
        this.session.serialize(candidate.doc),
        graphId,
      );
      if (live) {
        const before = fromGraphDocument(
          this.session.serialize(state.doc),
          graphId,
        );
        preserveLiveLayout(result, before, live);
        candidate = this.withLayout(result, candidate);
      }
      return candidate;
    }, this);
    return result;
  }
  private afterHistory(graphId?: string) {
    const document = this.toJSON();
    const exists = document.content.some(
      (node) =>
        node.type === "graph" && (!graphId || node.attrs?.id === graphId),
    );
    return exists ? fromGraphDocument(document, graphId) : undefined;
  }
  undo(graphId?: string) {
    return this.session.undo(this) ? this.afterHistory(graphId) : undefined;
  }
  redo(graphId?: string) {
    return this.session.redo(this) ? this.afterHistory(graphId) : undefined;
  }
  reset(document: DocumentJSON) {
    this.session.reset(document, this);
  }
}
/** Existing package API remains compatible. */
export { GraphDocument as NotebookDocument };
