import { Extension } from "@tiptap/core";
import type { Node } from "@tiptap/pm/model";
import { Plugin, PluginKey } from "@tiptap/pm/state";
import { Decoration, DecorationSet } from "@tiptap/pm/view";

export interface TextMatch {
  from: number;
  to: number;
}
export function findText(doc: Node, query: string): TextMatch[] {
  if (!query) return [];
  const expression = new RegExp(
    query.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"),
    "giu",
  );
  const matches: TextMatch[] = [];
  doc.descendants((node, pos) => {
    if (!node.isTextblock) return;
    const text = node.textBetween(0, node.content.size, "", "\ufffc");
    for (const match of text.matchAll(expression)) {
      matches.push({
        from: pos + 1 + match.index!,
        to: pos + 1 + match.index! + match[0].length,
      });
    }
    return false;
  });
  return matches;
}
export const searchKey = new PluginKey<{
  query: string;
  decorations: DecorationSet;
}>("richTextSearch");
export const TextSearch = Extension.create({
  name: "textSearch",
  addProseMirrorPlugins: () => [
    new Plugin({
      key: searchKey,
      state: {
        init: () => ({ query: "", decorations: DecorationSet.empty }),
        apply(tr, value) {
          const query = tr.getMeta(searchKey) ?? value.query;
          if (!tr.docChanged && query === value.query) return value;
          return {
            query,
            decorations: DecorationSet.create(
              tr.doc,
              findText(tr.doc, query).map(({ from, to }) =>
                Decoration.inline(from, to, { class: "rich-text-match" }),
              ),
            ),
          };
        },
      },
      props: { decorations: (state) => searchKey.getState(state)?.decorations },
    }),
  ],
});
