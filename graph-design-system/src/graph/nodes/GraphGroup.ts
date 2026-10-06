import { Node, mergeAttributes } from "@tiptap/core";
import { objectAttributes } from "./attributes";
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
