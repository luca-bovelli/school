import {
  ArrowDownToLine,
  ArrowUpFromLine,
  FileJson,
  Trash2,
} from "lucide-react";
import { useRef, useState } from "react";
import { DOCUMENT_LIMITS } from "../../../../graph/model/document";
import { GraphController } from "../../../../graph/GraphController";
import { NotebookSheet as Sheet } from "../../../components/graph/Sheet";

export function FilePanel({
  c,
  kind,
}: {
  c: GraphController;
  kind: "file" | "json";
}) {
  const [json, setJson] = useState(c.rejectedSave?.text || c.exportJSON()),
    [error, setError] = useState("");
  const input = useRef<HTMLInputElement>(null);
  const exportFile = () => {
    const url = URL.createObjectURL(
      new Blob([c.exportJSON()], { type: "application/json" }),
    );
    const a = document.createElement("a");
    a.href = url;
    a.download = "graph-notes.json";
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    c.toast("Export started");
  };
  return (
    <Sheet
      title={kind === "json" ? "Graph JSON" : "File"}
      onClose={() => c.show(null)}
    >
      {kind === "file" ? (
        <>
          <p className="sheet-intro">
            {c.rejectedSave
              ? "Your previous saved graph is kept intact. Recover its JSON before replacing it."
              : c.savingAvailable
                ? "Saved automatically on this device. Import or export a graph file."
                : "Device saving is unavailable. Export a copy to keep your changes."}
          </p>
          <div className="native-list">
            <button onClick={exportFile}>
              <ArrowDownToLine size={20} />
              <span>Export graph</span>
              <span className="file-extension">.json</span>
            </button>
            <button onClick={() => input.current?.click()}>
              <ArrowUpFromLine size={20} />
              <span>Import graph</span>
            </button>
            <button onClick={() => c.show({ kind: "json" })}>
              <FileJson size={20} />
              <span>
                {c.rejectedSave ? "Recover saved JSON" : "View or paste JSON"}
              </span>
            </button>
          </div>
          <p className="native-footnote">
            Importing replaces the current canvas. Undo restores it.
          </p>
          <div className="native-list">
            <button className="destructive" onClick={() => c.clear()}>
              <Trash2 size={20} />
              <span>Clear canvas</span>
            </button>
          </div>
          <p className="native-footnote">Clearing the canvas can be undone.</p>
        </>
      ) : (
        <>
          <textarea
            className="json-editor"
            spellCheck={false}
            aria-label="Graph JSON"
            value={json}
            onChange={(e) => setJson(e.target.value)}
          />
          {error && (
            <p role="alert" className="import-error">
              {error}
            </p>
          )}
          <button
            className="native-primary"
            onClick={() => {
              if (!c.importJSON(json)) setError(c.message);
            }}
          >
            Load graph
          </button>
        </>
      )}
      {kind === "file" && error && (
        <p role="alert" className="import-error">
          {error}
        </p>
      )}
      <input
        type="file"
        accept=".json,application/json"
        ref={input}
        hidden
        onChange={async (e) => {
          const file = e.target.files?.[0];
          if (file) {
            if (file.size > DOCUMENT_LIMITS.bytes) {
              setError("Graph files must be smaller than 8 MB.");
              e.target.value = "";
              return;
            }
            if (!c.importJSON(await file.text())) setError(c.message);
            e.target.value = "";
          }
        }}
      />
    </Sheet>
  );
}
