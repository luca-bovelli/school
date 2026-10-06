import type { Extensions } from "@tiptap/core";
import StarterKit from "@tiptap/starter-kit";
import { DocumentSession } from "../document/DocumentSession";
import type { DocumentJSON } from "../document/types";
import { fromGraphDocument } from "./model/document";
import { graphExtensions } from "./nodes/schema";
/** Schema composition belongs to the host, not the generic document engine. */
export function createNotebookSession(
  document: DocumentJSON,
  textExtensions: Extensions = [StarterKit],
) {
  return new DocumentSession(document, {
    extensions: [...textExtensions, ...graphExtensions],
    preserveDefaultAttributes: graphExtensions.map(
      (extension) => extension.name,
    ),
    validate: validateGraphs,
  });
}
function validateGraphs(document: DocumentJSON) {
  const ids = new Set<string>();
  for (const node of document.content) {
    if (node.type !== "graph") continue;
    const id = node.attrs?.id;
    if (typeof id !== "string" || !id || ids.has(id))
      throw Error("Graphs need distinct, non-empty IDs.");
    ids.add(id);
    fromGraphDocument(document, id);
  }
}
