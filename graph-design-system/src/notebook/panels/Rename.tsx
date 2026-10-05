import { useState } from "react";
import { NotebookController } from "../NotebookController";
import { NotebookSheet as Sheet } from "../Sheet";

export function Rename({ c, id }: { c: NotebookController; id: string }) {
  const item = c.document.objects[id] || c.document.edges[id],
    [value, setValue] = useState(item?.label || "");
  return (
    <Sheet
      title={c.document.edges[id] ? "Connection label" : "Rename"}
      editor
      onClose={() => c.rename(id, value)}
    >
      <form
        onSubmit={(e) => {
          e.preventDefault();
          c.rename(id, value);
        }}
      >
        <input
          className="rename-input"
          data-autofocus
          aria-label="Name"
          placeholder={
            c.document.objects[id]?.type === "group"
              ? "Group name (optional)"
              : "Name"
          }
          value={value}
          onChange={(e) => setValue(e.target.value)}
          onFocus={(e) => e.target.select()}
          maxLength={300}
        />
        <button type="submit" className="native-primary">
          Done
        </button>
      </form>
    </Sheet>
  );
}
