import { Node, mergeAttributes } from "@tiptap/core";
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
