import { Model } from "./graph-core.js";
import type { GraphObject, GraphState, Point } from "./types";
/** Tiptap/ProseMirror JSON. Extra node types are defined by the host editor's extensions. */
export interface JSONNode {
  type: string;
  attrs?: Record<string, unknown>;
  content?: JSONNode[];
  text?: string;
  marks?: { type: string; attrs?: Record<string, unknown> }[];
}
export interface GraphDocument extends JSONNode {
  type: "doc";
  content: JSONNode[];
}
export const DOCUMENT_LIMITS = Object.freeze({
  objects: 500,
  edges: 2000,
  depth: 30,
  text: 100_000,
  bytes: 8_000_000,
});
const reserved = new Set(["__proto__", "constructor", "prototype"]);
const clone = <T>(value: T): T => JSON.parse(JSON.stringify(value));
function record(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === "object" && !Array.isArray(value);
}
function identity(value: unknown): string {
  if (
    typeof value !== "string" ||
    !value ||
    value.length > 200 ||
    reserved.has(value)
  )
    throw Error("Invalid graph ID.");
  return value;
}
export function plainText(nodes: JSONNode[]): string {
  const text = (node: JSONNode): string =>
    node.text ??
    (node.type === "hardBreak"
      ? "\n"
      : (node.content || [])
          .map(text)
          .join(
            ["bulletList", "orderedList", "listItem"].includes(node.type)
              ? "\n"
              : "",
          ));
  return nodes.map(text).join("\n");
}
export function textContent(text: string): JSONNode[] {
  return text.split("\n").map((line) => ({
    type: "paragraph",
    ...(line ? { content: [{ type: "text", text: line }] } : {}),
  }));
}
/** Preserve imported marks when only the title changes; plain text edits replace the body blocks. */
export function setNoteText(object: GraphObject, text: string) {
  if (object.content !== text) object.body = textContent(text);
  object.content = text;
}
function checkJSON(value: unknown, depth = 0): asserts value is JSONNode {
  if (
    depth > 64 ||
    !record(value) ||
    typeof value.type !== "string" ||
    !value.type
  )
    throw Error("Invalid rich text node.");
  if (
    value.text !== undefined &&
    (typeof value.text !== "string" || value.text.length > DOCUMENT_LIMITS.text)
  )
    throw Error("Note text is too long.");
  if (value.attrs !== undefined && !record(value.attrs))
    throw Error("Invalid node attributes.");
  if (
    value.marks !== undefined &&
    (!Array.isArray(value.marks) ||
      value.marks.some(
        (mark) => !record(mark) || typeof mark.type !== "string",
      ))
  )
    throw Error("Invalid text marks.");
  if (value.content !== undefined) {
    if (!Array.isArray(value.content)) throw Error("Invalid node content.");
    value.content.forEach((child) => checkJSON(child, depth + 1));
  }
}
/** One policy for imports and commands: every accepted state must reopen. */
export function assertGraphState(state: GraphState) {
  if (Object.keys(state.objects).length > DOCUMENT_LIMITS.objects)
    throw Error("A graph supports up to 500 objects.");
  if (Object.keys(state.edges).length > DOCUMENT_LIMITS.edges)
    throw Error("A graph supports up to 2000 connections.");
  for (const object of Object.values(state.objects)) {
    if (
      object.label.length > 300 ||
      (object.content?.length || 0) > DOCUMENT_LIMITS.text
    )
      throw Error("A title or note exceeds the document limit.");
    object.body?.forEach((node) => checkJSON(node));
  }
  for (const edge of Object.values(state.edges))
    if (edge.label.length > 300)
      throw Error("Connection labels support up to 300 characters.");
  Model.validate(state);
  if (
    new TextEncoder().encode(JSON.stringify(state)).length >
    DOCUMENT_LIMITS.bytes
  )
    throw Error("This graph exceeds the 8 MB document limit.");
}
/** Build the canonical document only at edit/persistence boundaries, never per physics frame. */
export function toGraphDocument(state: GraphState): GraphDocument {
  const children = new Map<string | null, string[]>();
  for (const [id, object] of Object.entries(state.objects)) {
    const siblings = children.get(object.parent) || [];
    siblings.push(id);
    children.set(object.parent, siblings);
  }
  const objectNode = (id: string): JSONNode => {
    const object = state.objects[id],
      [x, y] = state.layout.positions[id];
    return {
      type: object.type === "group" ? "graphGroup" : "graphNode",
      attrs: {
        id,
        label: object.label,
        x,
        y,
        metadata: clone(object.attributes || {}),
      },
      ...(object.type === "group"
        ? children.get(id)?.length
          ? { content: children.get(id)!.map(objectNode) }
          : {}
        : { content: clone(object.body || textContent(object.content || "")) }),
    };
  };
  const graph: JSONNode = {
    type: "graph",
    attrs: {
      id: state.graphId || "graph-1",
      version: 2,
      settings: { ...state.settings },
      metadata: state.graphAttributes || {},
    },
    ...(Object.keys(state.objects).length || Object.keys(state.edges).length
      ? {
          content: [
            ...(children.get(null) || []).map(objectNode),
            ...Object.entries(state.edges).map(([id, edge]) => ({
              type: "graphEdge",
              attrs: {
                id,
                source: edge.source,
                target: edge.target,
                label: edge.label,
                metadata: edge.attributes || {},
              },
            })),
          ],
        }
      : {}),
  };
  return {
    type: "doc",
    ...(state.documentAttributes
      ? { attrs: clone(state.documentAttributes) }
      : {}),
    content: clone([
      ...(state.beforeGraph || []),
      graph,
      ...(state.afterGraph || []),
    ]),
  };
}
export function parseGraphDocument(text: string): GraphState {
  if (new TextEncoder().encode(text).length > DOCUMENT_LIMITS.bytes)
    throw Error("This graph exceeds the 8 MB document limit.");
  return fromGraphDocument(JSON.parse(text));
}
/** Legacy imports retain all IDs, labels, positions and relationships. */
export function fromGraphDocument(raw: unknown, graphId?: string): GraphState {
  if (record(raw) && raw.schemaVersion === 1) {
    const state = Model.validate(raw);
    for (const object of Object.values(state.objects))
      if (object.type === "node")
        object.body = textContent(object.content || "");
    assertGraphState(state);
    return state;
  }
  checkJSON(raw);
  if (raw.type !== "doc" || !raw.content)
    throw Error("Expected a Tiptap document.");
  const graphs = raw.content.filter((node) => node.type === "graph");
  const graph = graphId
    ? graphs.find((node) => node.attrs?.id === graphId)
    : graphs[0];
  if (!graph || graph.attrs?.version !== 2)
    throw Error("Expected a graph with version 2.");
  const state = Model.empty(),
    graphIndex = raw.content.indexOf(graph);
  state.graphId =
    typeof graph.attrs?.id === "string" ? graph.attrs.id : "graph-1";
  if (raw.attrs) state.documentAttributes = clone(raw.attrs);
  state.beforeGraph = clone(raw.content.slice(0, graphIndex));
  state.afterGraph = clone(raw.content.slice(graphIndex + 1));
  state.graphAttributes = record(graph.attrs?.metadata)
    ? clone(graph.attrs.metadata)
    : {};
  const seen = new Set<string>();
  const visit = (node: JSONNode, parent: string | null, depth: number) => {
    if (depth > DOCUMENT_LIMITS.depth)
      throw Error("Groups are nested too deeply.");
    const attrs = node.attrs || {},
      id = identity(attrs.id);
    if (seen.has(id)) throw Error("Duplicate graph ID: " + id);
    seen.add(id);
    const label = attrs.label ?? "";
    if (typeof label !== "string") throw Error("Invalid graph label.");
    if (node.type === "graphEdge" && parent === null) {
      if (node.content?.length) throw Error("Connections cannot have content.");
      state.edges[id] = {
        source: identity(attrs.source),
        target: identity(attrs.target),
        label,
        attributes: record(attrs.metadata) ? clone(attrs.metadata) : {},
      };
      return;
    }
    if (!["graphNode", "graphGroup"].includes(node.type))
      throw Error("Unexpected graph element: " + node.type);
    const position = [attrs.x, attrs.y];
    if (
      !position.every(
        (value) =>
          typeof value === "number" &&
          Number.isFinite(value) &&
          Math.abs(value) <= 1e7,
      )
    )
      throw Error("Invalid position: " + id);
    state.layout.positions[id] = position as Point;
    const object: GraphObject = (state.objects[id] = {
      type: node.type === "graphGroup" ? "group" : "node",
      parent,
      label,
      attributes: record(attrs.metadata) ? clone(attrs.metadata) : {},
    });
    if (object.type === "group")
      (node.content || []).forEach((child) => visit(child, id, depth + 1));
    else {
      object.body = clone(
        node.content?.length ? node.content : [{ type: "paragraph" }],
      );
      object.content = plainText(object.body);
    }
  };
  (graph.content || []).forEach((node) => visit(node, null, 0));
  state.settings = Model.validate({
    ...state,
    settings: graph.attrs?.settings,
  }).settings;
  assertGraphState(state);
  return state;
}
