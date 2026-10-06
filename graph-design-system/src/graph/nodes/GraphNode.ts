import { Node, mergeAttributes } from "@tiptap/core";
import { objectAttributes } from "./attributes";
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
