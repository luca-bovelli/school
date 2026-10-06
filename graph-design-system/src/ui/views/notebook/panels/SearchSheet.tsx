import { Folder, Search, SquarePen, X } from "lucide-react";
import { useRef, useState } from "react";
import { GraphController } from "../../../../graph/GraphController";
import { NotebookSheet as Sheet } from "../../../components/graph/Sheet";
import { Shortcut } from "../../../components/graph/Shortcut";

export function SearchSheet({
  c,
  kind,
}: {
  c: GraphController;
  kind: "search" | "commands";
}) {
  const [query, setQuery] = useState(""),
    listRef = useRef<HTMLDivElement>(null),
    searchRef = useRef<HTMLInputElement>(null);
  const close = () => c.show(null);
  const commands = [
    [
      "New note",
      "N",
      () =>
        c.show({ kind: "editor", point: c.toWorld(c.lastPoint), parent: null }),
    ],
    ["Find in graph", "⌘ F", () => c.show({ kind: "search" })],
    [
      "Fit graph",
      "⌘ 0",
      () => {
        close();
        c.fit();
      },
    ],
    [
      "Undo",
      "⌘ Z",
      () => {
        close();
        c.undo();
      },
    ],
    [
      "Redo",
      "⇧ ⌘ Z",
      () => {
        close();
        c.redo();
      },
    ],
    ["Group selection", "⌘ G", () => c.group()],
    [
      "Connect selection",
      "⌘ ↵",
      () => {
        close();
        c.connectSelection();
      },
    ],
    [
      "Duplicate selection",
      "⌘ D",
      () => {
        close();
        c.duplicate();
      },
    ],
    [
      "Ungroup selection",
      "⇧ ⌘ G",
      () => {
        close();
        c.ungroup();
      },
    ],
    [
      "Delete selection",
      "⌫",
      () => {
        close();
        c.remove();
      },
    ],
    [
      "Reverse connections",
      "",
      () => {
        close();
        c.reverse();
      },
    ],
    [
      "Actual size",
      "⌘ 1",
      () => {
        close();
        c.actualSize();
      },
    ],
    ["File", "", () => c.show({ kind: "file" })],
    ["View settings", "", () => c.show({ kind: "physics" })],
    ["Help", "?", () => c.show({ kind: "help" })],
  ] as const;
  const entries = Object.entries(c.document.objects).filter(([, o]) =>
    (o.label + " " + (o.content || ""))
      .toLowerCase()
      .includes(query.toLowerCase()),
  );
  return (
    <Sheet
      title={kind === "commands" ? "Quick actions" : "Find in graph"}
      onClose={close}
    >
      <label className="native-search">
        <Search size={19} />
        <input
          ref={searchRef}
          onKeyDown={(e) => {
            if (e.key === "ArrowDown" || e.key === "Enter") {
              const first = listRef.current?.querySelector<HTMLButtonElement>(
                "button:not(:disabled)",
              );
              if (first) {
                e.preventDefault();
                e.key === "Enter" ? first.click() : first.focus();
              }
            }
          }}
          data-autofocus
          placeholder={
            kind === "commands" ? "Search actions" : "Search notes and groups"
          }
          aria-label="Search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
        {query && (
          <button aria-label="Clear search" onClick={() => setQuery("")}>
            <X size={16} />
          </button>
        )}
      </label>
      <div
        className="native-list search-list"
        ref={listRef}
        onKeyDown={(e) => {
          if (!["ArrowDown", "ArrowUp", "Home", "End"].includes(e.key)) return;
          e.preventDefault();
          const buttons = [
              ...e.currentTarget.querySelectorAll<HTMLButtonElement>(
                "button:not(:disabled)",
              ),
            ],
            index = buttons.indexOf(
              document.activeElement as HTMLButtonElement,
            );
          if (e.key === "ArrowUp" && index === 0) {
            searchRef.current?.focus();
            return;
          }
          const next =
            e.key === "Home"
              ? 0
              : e.key === "End"
                ? buttons.length - 1
                : (index + (e.key === "ArrowDown" ? 1 : -1) + buttons.length) %
                  buttons.length;
          buttons[next]?.focus();
        }}
      >
        {kind === "commands"
          ? commands
              .filter(([label]) =>
                label.toLowerCase().includes(query.toLowerCase()),
              )
              .map(([label, key, run]) => (
                <button
                  key={label}
                  onClick={run}
                  disabled={
                    (label.includes("selection") &&
                      label !== "Delete selection" &&
                      !c.selected.length) ||
                    (label === "Delete selection" &&
                      !c.selected.length &&
                      !c.edges.length) ||
                    (label === "Connect selection" && c.selected.length > 2) ||
                    (label === "Ungroup selection" &&
                      !c.selected.some(
                        (id) => c.document.objects[id].type === "group",
                      )) ||
                    (label === "Undo" && !c.history.undoDepth) ||
                    (label === "Redo" && !c.history.redoDepth) ||
                    (label === "Reverse connections" && !c.edges.length)
                  }
                >
                  <span>{label}</span>
                  <Shortcut text={key} />
                </button>
              ))
          : entries.map(([id, o]) => (
              <button
                key={id}
                onClick={() => {
                  close();
                  c.select([id]);
                  c.fit(true);
                }}
              >
                <span className="list-icon">
                  {o.type === "group" ? (
                    <Folder size={20} />
                  ) : (
                    <SquarePen size={20} />
                  )}
                </span>
                <span>
                  {o.label}
                  <small>
                    {o.type === "group"
                      ? "Group"
                      : o.content?.slice(0, 80) || "Note"}
                  </small>
                </span>
              </button>
            ))}
        {kind !== "commands" && !entries.length && (
          <p className="list-empty">No matching notes.</p>
        )}
      </div>
    </Sheet>
  );
}
