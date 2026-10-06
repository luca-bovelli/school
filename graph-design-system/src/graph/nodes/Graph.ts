import { Node, mergeAttributes } from "@tiptap/core";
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
