import type { Extensions } from "@tiptap/core";
import type { DocumentSession } from "../document/DocumentSession";
import type { StorageLike } from "../document/persistence";
import { GraphController } from "../graph/GraphController";
import type { PerformanceRecorder } from "../diagnostics/performance";
import { browserClipboard } from "../integrations/browser/clipboard";
import { loadNotebook } from "../integrations/browser/loadNotebook";
/** Standalone/legacy convenience API. Embedded graph components receive the host's session. */
export class NotebookController extends GraphController {
  constructor(
    storage?: StorageLike | null,
    options: {
      storageKey?: string;
      profiler?: PerformanceRecorder;
      textExtensions?: Extensions;
      session?: DocumentSession;
      graphId?: string;
    } = {},
  ) {
    const loaded = options.session
      ? { session: options.session, storage, storageKey: options.storageKey }
      : loadNotebook(storage, options);
    super({
      ...loaded,
      clipboard: browserClipboard,
      profiler: options.profiler,
      graphId: options.graphId,
    });
  }
}
