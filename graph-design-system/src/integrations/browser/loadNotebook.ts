import type { Extensions } from "@tiptap/core";
import { createNotebookSession } from "../../graph/documentSession";
import { NotebookModel as Model } from "../../graph/model/GraphModel";
import {
  parseGraphDocument,
  toGraphDocument,
} from "../../graph/model/document";
import type { StorageLike } from "../../document/persistence";
/** Local persistence and legacy migration belong to the browser integration, not the graph controller. */
export function loadNotebook(
  storage?: StorageLike | null,
  options: { storageKey?: string; textExtensions?: Extensions } = {},
) {
  const storageKey = options.storageKey || "graph-notebook-v2";
  const port =
    storage === undefined
      ? (() => {
          try {
            return localStorage;
          } catch {
            return null;
          }
        })()
      : storage;
  let savingAvailable = !!port;
  let rejectedSave: { text: string; error: string } | null = null;
  let initial = Model.sample();
  initial.edges.e1.source = "g1";
  let storedText: string | null = null;
  try {
    storedText =
      port?.getItem(storageKey) ||
      (options.storageKey ? null : port?.getItem("graph-notebook-v1")) ||
      null;
    if (storedText)
      try {
        initial = parseGraphDocument(storedText);
      } catch (error) {
        rejectedSave = { text: storedText, error: (error as Error).message };
      }
  } catch {
    savingAvailable = false;
  }
  let session;
  try {
    session = createNotebookSession(
      toGraphDocument(initial),
      options.textExtensions,
    );
  } catch (error) {
    if (!storedText) throw error;
    rejectedSave = { text: storedText, error: (error as Error).message };
    session = createNotebookSession(
      toGraphDocument(Model.sample()),
      options.textExtensions,
    );
  }
  return { session, storage: port, storageKey, savingAvailable, rejectedSave };
}
