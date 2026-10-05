import { Node, mergeAttributes } from "@tiptap/core";
const objectAttributes = () => ({
  id: { default: null },
  label: { default: "" },
  x: { default: 0 },
  y: { default: 0 },
  metadata: { default: {} },
});
/** Install alongside the host's text extensions (e.g. StarterKit). No graph UI dependencies. */
export const Graph = Node.create({
  name: "graph",
  group: "block",
  content: "(graphObject | graphEdge)*",
  isolating: true,
  addAttributes: () => ({
    id: { default: "graph-1" },
    version: { default: 2 },
    settings: { default: {} },
    metadata: { default: {} },
  }),
  parseHTML: () => [{ tag: "section[data-graph]" }],
  renderHTML: ({ HTMLAttributes }) => [
    "section",
    mergeAttributes(HTMLAttributes, { "data-graph": "" }),
    0,
  ],
});
export const GraphNode = Node.create({
  name: "graphNode",
  group: "graphObject",
  content: "block+",
  isolating: true,
  addAttributes: objectAttributes,
  parseHTML: () => [{ tag: "article[data-graph-node]" }],
  renderHTML: ({ HTMLAttributes }) => [
    "article",
    mergeAttributes(HTMLAttributes, { "data-graph-node": "" }),
    0,
  ],
});
export const GraphGroup = Node.create({
  name: "graphGroup",
  group: "graphObject",
  content: "graphObject*",
  isolating: true,
  addAttributes: objectAttributes,
  parseHTML: () => [{ tag: "section[data-graph-group]" }],
  renderHTML: ({ HTMLAttributes }) => [
    "section",
    mergeAttributes(HTMLAttributes, { "data-graph-group": "" }),
    0,
  ],
});
export const GraphEdge = Node.create({
  name: "graphEdge",
  atom: true,
  addAttributes: () => ({
    id: { default: null },
    source: { default: null },
    target: { default: null },
    label: { default: "" },
    metadata: { default: {} },
  }),
  parseHTML: () => [{ tag: "span[data-graph-edge]" }],
  renderHTML: ({ HTMLAttributes }) => [
    "span",
    mergeAttributes(HTMLAttributes, { "data-graph-edge": "" }),
  ],
});
export const graphExtensions = [Graph, GraphNode, GraphGroup, GraphEdge];
