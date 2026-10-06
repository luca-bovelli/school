import { useEffect, useRef, useState } from "react";
import { GraphController } from "../../../../graph/GraphController";
import { NotebookSheet as Sheet } from "../../../components/graph/Sheet";
import type { Request } from "../../../../graph/types";

export function Editor({
  c,
  request,
}: {
  c: GraphController;
  request: Extract<NonNullable<Request>, { kind: "editor" }>;
}) {
  const object = request.id ? c.document.objects[request.id] : null;
  const [title, setTitle] = useState(object?.label || ""),
    [content, setContent] = useState(object?.content || "");
  const before = useRef(c.snapshot()),
    draftId = useRef(request.id);
  useEffect(() => {
    draftId.current = c.writeNoteDraft(
      draftId.current,
      title,
      content,
      request.point,
      request.parent,
      request.source,
    );
  }, [c, title, content, request.point, request.parent, request.source]);
  const commit = () => {
    draftId.current = c.writeNoteDraft(
      draftId.current,
      title,
      content,
      request.point,
      request.parent,
      request.source,
    );
    c.finishNoteDraft(
      before.current,
      draftId.current,
      !request.id && !title.trim() && !content.trim(),
    );
  };
  return (
    <Sheet
      title={
        request.source ? "Connected note" : request.id ? "Note" : "New note"
      }
      onClose={commit}
      editor
    >
      <input
        className="note-title-input"
        placeholder="Title"
        aria-label="Note title"
        value={title}
        onChange={(e) => setTitle(e.target.value)}
        data-autofocus={!request.id || undefined}
        maxLength={300}
        onKeyDown={(e) => {
          if (e.key === "Enter") {
            e.preventDefault();
            (
              e.currentTarget.nextElementSibling as HTMLTextAreaElement
            )?.focus();
          }
        }}
      />
      <textarea
        className="note-body-input"
        maxLength={100_000}
        placeholder="Start writing…"
        aria-label="Note content"
        value={content}
        onChange={(e) => setContent(e.target.value)}
        data-autofocus={!!request.id || undefined}
      />
      <div className="editor-footnote">
        {c.savingAvailable && !c.rejectedSave
          ? "Saved automatically"
          : "Export a copy to keep your changes."}
      </div>
    </Sheet>
  );
}
