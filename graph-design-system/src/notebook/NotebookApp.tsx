import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from "react";
import { AnimatePresence, motion, useIsPresent } from "motion/react";
import {
  CornerDownLeft,
  Delete,
  ArrowDownToLine,
  ArrowUpFromLine,
  ArrowLeftRight,
  CircleHelp,
  CheckCheck,
  Copy,
  FileJson,
  Folder,
  FolderOpen,
  Group,
  Pencil,
  Plus,
  Redo2,
  Search,
  Settings2,
  SquarePen,
  Trash2,
  Undo2,
  Ungroup,
  X,
  Maximize,
} from "lucide-react";
import { GlassButton, ContextMenu } from "../index";
import {
  GlassBackdrop,
  GlassBackdropProvider,
} from "../primitives/GlassRefraction";
import type { MenuItem } from "../index";
import { Geometry as G, Model } from "./graph-core.js";
import { attachSquircleShapes } from "../shapes/binding";
import { NotebookController } from "./NotebookController";
import { GraphCanvas } from "./GraphCanvas";
import { NotebookSheet as Sheet } from "./Sheet";
import type { GeometryKind, GraphDocument, Point, Request } from "./types";

function Shortcut({ text }: { text: string }) {
  const apple = /Mac|iPhone|iPad/.test(navigator.platform);
  const label = text
    .replaceAll("Ctrl / ⌘", apple ? "⌘" : "Ctrl")
    .replaceAll("⌘", apple ? "⌘" : "Ctrl");
  const parts = label.split(/(↵|⌫|Enter|Backspace|Delete)/g);
  return (
    <kbd aria-label={label.replace("↵", "Enter").replace("⌫", "Backspace")}>
      {parts.map((part, i) =>
        /^(↵|Enter)$/.test(part) ? (
          <CornerDownLeft
            key={i}
            className="shortcut-icon"
            aria-hidden="true"
          />
        ) : /^(⌫|Backspace|Delete)$/.test(part) ? (
          <Delete key={i} className="shortcut-icon" aria-hidden="true" />
        ) : (
          <span key={i}>{part}</span>
        ),
      )}
    </kbd>
  );
}
const shortcut = (text: string) => <Shortcut text={text} />;
type MenuGroups = (MenuItem | MenuItem[])[];
function PointMenu({
  point,
  children,
  above = false,
  onClose,
}: {
  point: Point;
  children: ReactNode;
  above?: boolean;
  onClose: () => void;
}) {
  const present = useIsPresent();
  const ref = useRef<HTMLDivElement>(null),
    [coords, setCoords] = useState(point);
  useLayoutEffect(() => {
    const width = ref.current!.offsetWidth,
      height = ref.current!.offsetHeight;
    setCoords([
      G.clamp(point[0], 12, innerWidth - width - 12),
      G.clamp(
        above ? point[1] - height - 10 : point[1],
        12,
        innerHeight - height - 12,
      ),
    ]);
    ref.current
      ?.querySelector<HTMLButtonElement>("[role=menuitem]:not(:disabled)")
      ?.focus();
  }, [point, above]);
  useEffect(() => {
    if (!present) return;
    const close = (e: PointerEvent) => {
      if (
        !ref.current?.contains(e.target as Node) &&
        !(e.target as Element).closest("[data-ds-popover]")
      )
        onClose();
    };
    const escape = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        if (document.querySelector("[data-ds-popover]")) return;
        e.preventDefault();
        e.stopPropagation();
        onClose();
      }
    };
    document.addEventListener("pointerdown", close);
    document.addEventListener("keydown", escape);
    return () => {
      document.removeEventListener("pointerdown", close);
      document.removeEventListener("keydown", escape);
    };
  }, [onClose, present]);
  return (
    <motion.div
      className="notebook-menu"
      ref={ref}
      style={{
        left: coords[0],
        top: coords[1],
        pointerEvents: present ? undefined : "none",
      }}
      initial={{ opacity: 0, y: -6 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: -3 }}
      transition={{ duration: 0.18 }}
    >
      {children}
    </motion.div>
  );
}
function Editor({
  c,
  request,
}: {
  c: NotebookController;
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
function Rename({ c, id }: { c: NotebookController; id: string }) {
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
function SearchSheet({
  c,
  kind,
}: {
  c: NotebookController;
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
                    (label === "Undo" && !c.undoStack.length) ||
                    (label === "Redo" && !c.redoStack.length) ||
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
function Physics({ c }: { c: NotebookController }) {
  const settings = c.document.settings,
    before = useRef<GraphDocument | null>(null);
  const commit = () => {
    if (before.current) {
      c.remember(before.current);
      before.current = null;
      c.publish();
    }
  };
  useEffect(
    () => () => {
      if (before.current) c.remember(before.current);
    },
    [c],
  );
  return (
    <Sheet title="View settings" onClose={() => c.show(null)}>
      <div className="native-list view-options">
        <button
          onClick={() => {
            c.show(null);
            c.fit();
          }}
        >
          <Maximize size={20} />
          Fit graph
        </button>
        <button
          onClick={() => {
            c.show(null);
            c.actualSize();
          }}
        >
          <Maximize size={20} />
          Actual size
        </button>
        <label>
          <span>Reduce transparency</span>
          <input
            type="checkbox"
            className="ds-checkbox"
            aria-label="Reduce transparency"
            defaultChecked={
              document.documentElement.dataset.transparency === "reduce"
            }
            onChange={(e) => {
              const value = e.target.checked ? "reduce" : "normal";
              document.documentElement.dataset.transparency = value;
              try {
                localStorage.setItem("graph-notes-ui-transparency", value);
              } catch {}
            }}
          />
        </label>
        <button onClick={() => c.show({ kind: "search" })}>
          <Search size={20} />
          Find in graph
        </button>
        <button onClick={() => c.show({ kind: "help" })}>
          <CircleHelp size={20} />
          Help
        </button>
      </div>
      <details className="physics-disclosure">
        <summary>Physics</summary>
        <p className="sheet-intro">
          Connections bring ideas together. Give the layout room to settle.
        </p>
        <div className="native-list settings-list">
          {(["spring", "repulsion", "gravity"] as const).map((key) => (
            <label key={key}>
              <span>
                {key === "spring"
                  ? "Connections"
                  : key === "repulsion"
                    ? "Spacing"
                    : "Gravity"}
              </span>
              <select
                value={settings[key]}
                aria-label={key + " geometry"}
                onChange={(e) =>
                  c.command(() => {
                    settings[key] = e.target.value as GeometryKind;
                  })
                }
              >
                <option value="manhattan">Manhattan</option>
                <option value="euclidean">Euclidean</option>
                <option value="chebyshev">Chebyshev</option>
              </select>
            </label>
          ))}
        </div>
        <div className="native-list slider-list">
          {(
            [
              ["speed", "Settling speed", 0.5, 3],
              ["breathing", "Breathing room", 0.5, 2],
              ["curves", "Connection grouping", 0, 2],
            ] as const
          ).map(([key, label, min, max]) => (
            <label key={key}>
              <span>
                {label}
                <output>{settings[key].toFixed(1)}</output>
              </span>
              <input
                aria-label={label}
                type="range"
                min={min}
                max={max}
                step=".1"
                value={settings[key]}
                style={
                  {
                    "--range-progress":
                      ((settings[key] - min) / (max - min)) * 100 + "%",
                  } as React.CSSProperties
                }
                onPointerDown={() => {
                  before.current = c.snapshot();
                }}
                onPointerUp={commit}
                onPointerCancel={commit}
                onBlur={commit}
                onChange={(e) => {
                  const value = +e.target.value;
                  if (before.current) {
                    settings[key] = value;
                    c.publish();
                  } else
                    c.command(() => {
                      settings[key] = value;
                    });
                }}
              />
            </label>
          ))}
        </div>
        <p className="native-footnote">
          These settings affect the whole graph.
        </p>
      </details>
    </Sheet>
  );
}
const shortcuts = [
  ["New note", "N"],
  ["Edit selected note", "Enter"],
  ["Rename / label", "F2"],
  ["Connect selected notes", "Ctrl / ⌘ Enter"],
  ["Find", "Ctrl / ⌘ F"],
  ["Quick actions", "Ctrl / ⌘ K"],
  ["Undo", "Ctrl / ⌘ Z"],
  ["Redo", "Shift Ctrl / ⌘ Z"],
  ["Group", "Ctrl / ⌘ G"],
  ["Ungroup", "Shift Ctrl / ⌘ G"],
  ["Duplicate", "Ctrl / ⌘ D"],
  ["Copy / paste", "Ctrl / ⌘ C / V"],
  ["Delete selection", "Delete"],
  ["Reverse connections", "R"],
  ["Context menu", "Shift F10 / Menu key"],
  ["Move selection", "Arrow keys"],
  ["Move further", "Shift + arrows"],
  ["Fit graph", "Ctrl / ⌘ 0"],
  ["Actual size", "Ctrl / ⌘ 1"],
  ["Cancel / deselect", "Escape"],
];
function Help({ c }: { c: NotebookController }) {
  const [section, setSection] = useState(() =>
    matchMedia("(pointer:coarse)").matches ? "Touch" : "Mouse",
  );
  return (
    <Sheet title="Help" onClose={() => c.show(null)}>
      <div className="native-tabs" role="group" aria-label="Help section">
        {["Touch", "Mouse", "Keyboard"].map((t) => (
          <button
            className={t === "Keyboard" ? "shortcut-hint" : undefined}
            aria-pressed={section === t}
            key={t}
            onClick={() => setSection(t)}
          >
            {t}
          </button>
        ))}
      </div>
      {section === "Touch" ? (
        <div className="help-list">
          <div>
            <b>Tap to select.</b>
            <p>
              Tap empty space to clear the selection. Double tap a note to edit
              it, or empty space to add one.
            </p>
          </div>
          <div>
            <b>Drag to move. Pinch to explore.</b>
            <p>
              Drag a note or group to move it. Drag empty space to pan. Use two
              fingers to pan and zoom together.
            </p>
          </div>
          <div>
            <b>Draw a connection.</b>
            <p>
              Hold a note until it lifts, then drag to another note or group.
              Release in empty space to create a connected note.
            </p>
          </div>
          <div>
            <b>Hold for more.</b>
            <p>
              Hold and release a note for its menu. Hold empty space, then drag
              to select an area.
            </p>
          </div>
          <div>
            <b>Select together.</b>
            <p>
              Touch one item and tap another with a second finger. The selection
              stays when you let go.
            </p>
          </div>
          <div>
            <b>Undo with three fingers.</b>
            <p>Swipe left with three fingers to undo. Swipe right to redo.</p>
          </div>
          <div>
            <b>Drop into a group.</b>
            <p>
              Keep a note touching a group for half a second to join. Drag it
              outside for half a second to leave. During this preview you can
              move back into its smaller return hull.
            </p>
          </div>
        </div>
      ) : section === "Mouse" ? (
        <div className="help-list">
          <div>
            <b>Click, double click, right click.</b>
            <p>
              Select, edit, and open a context menu. Shift-click or Control /
              Command-click adds to the selection.
            </p>
          </div>
          <div>
            <b>Drag a box to select.</b>
            <p>
              Drag empty space with the left mouse button. Shift adds items to
              your current selection.
            </p>
          </div>
          <div>
            <b>Pan and zoom.</b>
            <p>
              Middle-drag, right-drag empty space, or hold Space and drag.
              Scroll to zoom. Shift-scroll pans.
            </p>
          </div>
          <div>
            <b>Connect and duplicate.</b>
            <p>
              Right-drag from a note to connect it. Control / Command-drag also
              connects. Alt / Option-drag duplicates the selection.
            </p>
          </div>
        </div>
      ) : (
        <div className="shortcut-list">
          {shortcuts.map(([label, key]) => (
            <div key={label}>
              <span>{label}</span>
              <Shortcut text={key} />
            </div>
          ))}
        </div>
      )}
      <p className="native-footnote shortcut-hint">
        Quick actions are available with Control / Command K.
      </p>
    </Sheet>
  );
}
function FilePanel({
  c,
  kind,
}: {
  c: NotebookController;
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
              <ArrowDownToLine size={21} />
              <span>Export graph</span>
              <span className="file-extension">.json</span>
            </button>
            <button onClick={() => input.current?.click()}>
              <ArrowUpFromLine size={21} />
              <span>Import graph</span>
            </button>
            <button onClick={() => c.show({ kind: "json" })}>
              <FileJson size={21} />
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
              <Trash2 size={21} />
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
            if (!c.importJSON(await file.text())) setError(c.message);
            e.target.value = "";
          }
        }}
      />
    </Sheet>
  );
}
export function NotebookApp({
  controller: c,
}: {
  controller: NotebookController;
}) {
  useSyncExternalStore(c.subscribe, c.getSnapshot);
  const [backdrop] = useState(() => new GlassBackdrop());
  useEffect(() => () => backdrop.dispose(), [backdrop]);
  useEffect(
    () =>
      attachSquircleShapes(
        document.querySelector<HTMLElement>(".notebook-app")!,
      ),
    [],
  );
  const [keyboardOffset, setKeyboardOffset] = useState(0);
  const request = c.request;
  const dismiss = useCallback(() => c.show(null), [c]);
  useEffect(() => {
    document.body.classList.add("notebook-page");
    const previousTransparency = document.documentElement.dataset.transparency;
    let transparency = "normal";
    try {
      transparency =
        localStorage.getItem("graph-notes-ui-transparency") || "normal";
    } catch {}
    document.documentElement.dataset.transparency = transparency;
    const viewport = window.visualViewport;
    const update = () =>
      setKeyboardOffset(
        viewport
          ? Math.max(0, innerHeight - viewport.height - viewport.offsetTop)
          : 0,
      );
    update();
    viewport?.addEventListener("resize", update);
    viewport?.addEventListener("scroll", update);
    return () => {
      document.body.classList.remove("notebook-page");
      if (previousTransparency)
        document.documentElement.dataset.transparency = previousTransparency;
      else delete document.documentElement.dataset.transparency;
      viewport?.removeEventListener("resize", update);
      viewport?.removeEventListener("scroll", update);
    };
  }, []);
  useEffect(() => {
    if (!c.message) return;
    const serial = c.messageSerial;
    const timer = setTimeout(() => {
      if (c.messageSerial === serial) {
        c.message = "";
        c.publish();
      }
    }, 4000);
    return () => clearTimeout(timer);
  }, [c, c.messageSerial]);
  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      const editable = (e.target as Element).closest(
        "input,textarea,select,[contenteditable=true]",
      );
      if (e.defaultPrevented) return;
      if (c.request && c.request.kind !== "menu") return;
      const key = e.key.toLowerCase(),
        mod = e.ctrlKey || e.metaKey;
      if (editable) return;
      if (
        !mod &&
        (e.key === "Enter" || e.code === "Space") &&
        (e.target as Element).closest("button,a") &&
        !(e.target as Element).closest(".graph-node-face")
      )
        return;
      if (e.key === "ContextMenu" || (e.key === "F10" && e.shiftKey)) {
        e.preventDefault();
        const id = c.selected[0] || c.edges[0],
          point =
            id && c.document.objects[id]
              ? c.toScreen(c.engine.center(id))
              : id && c.paths.get(id)
                ? c.toScreen(c.paths.get(id)!.at(0.5))
                : c.lastPoint;
        c.show({ kind: "menu", point, item: id });
        return;
      }
      if (c.request?.kind === "menu" && !mod) return;
      if (e.code === "Space") {
        e.preventDefault();
        c.spaceHeld = true;
        c.publish();
        return;
      }
      if (
        mod &&
        ["z", "y", "a", "g", "d", "c", "v", "f", "k", "0", "1", "s"].includes(
          key,
        )
      ) {
        e.preventDefault();
        if (c.request?.kind === "menu") c.show(null);
        if (key === "z") e.shiftKey ? c.redo() : c.undo();
        if (key === "y") c.redo();
        if (key === "a") c.selectAll();
        if (key === "g")
          e.shiftKey ||
          (c.selected.length === 1 &&
            c.document.objects[c.selected[0]].type === "group")
            ? c.ungroup()
            : c.group();
        if (key === "d") c.duplicate();
        if (key === "c") void c.copy();
        if (key === "v") void c.paste();
        if (key === "f") c.show({ kind: "search" });
        if (key === "k") c.show({ kind: "commands" });
        if (key === "0") c.fit();
        if (key === "1") c.actualSize();
        if (key === "s") {
          c.save();
          c.toast(
            c.savingAvailable && !c.rejectedSave
              ? "Saved on this device"
              : "Device saving is unavailable. Export a copy from File.",
          );
        }
        return;
      }
      if (e.key === "Escape") {
        e.preventDefault();
        c.cancelGesture();
        c.select();
        return;
      }
      if (e.key === "Delete" || e.key === "Backspace") {
        e.preventDefault();
        c.remove();
        return;
      }
      if (e.key === "Enter") {
        e.preventDefault();
        if (
          c.connectionSource &&
          c.selected[0] &&
          c.selected[0] !== c.connectionSource
        ) {
          const source = c.connectionSource;
          c.connectionSource = null;
          c.connect(source, c.selected[0]);
          return;
        }
        if (mod) c.connectSelection();
        else if (c.selected.length === 1) {
          const id = c.selected[0];
          c.show(
            c.document.objects[id].type === "node"
              ? { kind: "editor", id }
              : { kind: "rename", id },
          );
        } else if (c.edges.length === 1)
          c.show({ kind: "rename", id: c.edges[0] });
        return;
      }
      if (e.key === "F2") {
        e.preventDefault();
        const id = c.selected[0] || c.edges[0];
        if (id) c.show({ kind: "rename", id });
        return;
      }
      if (key === "r" && !mod && !e.altKey && c.edges.length) {
        e.preventDefault();
        c.reverse();
        return;
      }
      if (key === "n" && !mod && !e.altKey) {
        e.preventDefault();
        c.show({ kind: "editor", point: c.toWorld(c.lastPoint) });
        return;
      }
      if (e.key === "?") {
        e.preventDefault();
        c.show({ kind: "help" });
        return;
      }
      if (
        ["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"].includes(e.key) &&
        c.selected.length
      ) {
        e.preventDefault();
        const step = e.shiftKey ? 50 : 10;
        c.nudge(
          e.key === "ArrowLeft" ? -step : e.key === "ArrowRight" ? step : 0,
          e.key === "ArrowUp" ? -step : e.key === "ArrowDown" ? step : 0,
        );
        return;
      }
      if (e.key === "+" || e.key === "=") {
        e.preventDefault();
        c.zoom(1.2);
      }
      if (e.key === "-") {
        e.preventDefault();
        c.zoom(1 / 1.2);
      }
    };
    const release = (e: KeyboardEvent) => {
      if (e.code === "Space") {
        c.spaceHeld = false;
        c.publish();
      }
    };
    window.addEventListener("keydown", handler);
    window.addEventListener("keyup", release);
    return () => {
      window.removeEventListener("keydown", handler);
      window.removeEventListener("keyup", release);
    };
  }, [c]);
  const count = c.selected.length + c.edges.length;
  const single = c.selected.length === 1 ? c.selected[0] : null;
  const object = single ? c.document.objects[single] : null;
  const closeRun = (run: () => void) => () => {
    dismiss();
    run();
  };
  const editSelection = () => {
    const id = single || (c.edges.length === 1 ? c.edges[0] : undefined);
    if (!id) return;
    c.show(
      object?.type === "node" ? { kind: "editor", id } : { kind: "rename", id },
    );
  };
  const ungroup = c.selected.length === 1 && object?.type === "group";
  const groupAction = () => (ungroup ? c.ungroup() : c.group());
  const selection: MenuGroups = [
    ...(single || c.edges.length === 1
      ? [
          {
            icon: Pencil,
            label:
              object?.type === "group"
                ? "Rename group"
                : object?.type === "node"
                  ? "Edit note"
                  : "Edit label",
            accessory: shortcut("↵"),
            onClick: editSelection,
          },
        ]
      : []),
    ...(c.selected.length
      ? [
          {
            icon: Copy,
            label: "Duplicate",
            accessory: shortcut("⌘ D"),
            onClick: closeRun(() => c.duplicate()),
          },
          {
            icon: ungroup ? Ungroup : Group,
            label: ungroup ? "Ungroup" : "Group",
            accessory: shortcut("⌘ G"),
            onClick: closeRun(groupAction),
          },
        ]
      : []),
    ...(c.edges.length
      ? [
          {
            icon: ArrowLeftRight,
            label: "Reverse direction",
            accessory: shortcut("R"),
            onClick: closeRun(() => c.reverse()),
          },
        ]
      : []),
    {
      icon: Trash2,
      label: count > 1 ? "Delete selection" : "Delete",
      color: "red",
      accessory: shortcut("⌫"),
      onClick: closeRun(() => c.remove()),
    },
  ];
  const canvasMenu: MenuGroups = [
    {
      icon: Plus,
      label: "New note here",
      accessory: shortcut("N"),
      onClick: () =>
        c.show({
          kind: "editor",
          point: c.toWorld(
            request?.kind === "menu" ? request.point : c.lastPoint,
          ),
        }),
    },
  ];
  const menuItems =
    request?.kind === "menu" && request.item ? selection : canvasMenu;
  return (
    <GlassBackdropProvider backdrop={backdrop}>
      <div
        className="notebook-app"
        onContextMenuCapture={(event) => event.preventDefault()}
        style={
          { "--keyboard-offset": keyboardOffset + "px" } as React.CSSProperties
        }
      >
        <GraphCanvas controller={c} backdrop={backdrop} />
        <nav
          className="notebook-toolbar"
          aria-label="Graph tools"
          onWheel={(e) => {
            const bar = e.currentTarget;
            if (bar.scrollWidth > bar.clientWidth) {
              bar.scrollLeft += e.deltaY || e.deltaX;
              e.stopPropagation();
            }
          }}
        >
          <div className="toolbar-document">
            <GlassButton
              groupLabel="File and preferences"
              size={44}
              items={[
                {
                  icon: FolderOpen,
                  label: "File",
                  onClick: () => c.show({ kind: "file" }),
                },
                {
                  icon: Settings2,
                  label: "Preferences",
                  onClick: () => c.show({ kind: "physics" }),
                },
              ]}
            />
          </div>
          <div className="toolbar-graph">
            <GlassButton
              groupLabel="Graph actions"
              size={44}
              items={[
                {
                  icon: Plus,
                  label:
                    object?.type === "group" ? "New note in group" : "New note",
                  onClick: () =>
                    c.show({
                      kind: "editor",
                      point:
                        object?.type === "group"
                          ? c.engine.center(single!)
                          : c.toWorld([c.width / 2, c.height / 2]),
                      parent: object?.type === "group" ? single! : null,
                    }),
                },
                {
                  icon: Pencil,
                  label: "Edit selection",
                  disabled: !(single || c.edges.length === 1),
                  onClick: editSelection,
                },
                {
                  icon: ungroup ? Ungroup : Group,
                  label: ungroup ? "Ungroup selection" : "Group selection",
                  disabled: !c.selected.length,
                  onClick: groupAction,
                },
                {
                  icon: Copy,
                  label: "Duplicate selection",
                  disabled: !c.selected.length,
                  onClick: () => c.duplicate(),
                },
                {
                  icon: Trash2,
                  label: "Delete selection",
                  disabled: !count,
                  color: "red",
                  onClick: () => c.remove(),
                },
              ]}
            />
          </div>
          <div className="toolbar-history">
            <GlassButton
              groupLabel="History"
              size={44}
              items={[
                {
                  icon: Undo2,
                  label: "Undo",
                  disabled: !c.undoStack.length,
                  onClick: () => c.undo(),
                },
                {
                  icon: Redo2,
                  label: "Redo",
                  disabled: !c.redoStack.length,
                  onClick: () => c.redo(),
                },
              ]}
            />
          </div>
        </nav>
        {request?.kind === "menu" && (
          <PointMenu
            key="context"
            point={request.point}
            above={request.above}
            onClose={dismiss}
          >
            <ContextMenu items={menuItems} width={268} />
          </PointMenu>
        )}
        <AnimatePresence>
          {!!c.message && (
            <motion.div
              key="toast"
              className="notebook-toast material-glass"
              role="status"
              initial={{ x: "-50%", opacity: 0, y: -8 }}
              animate={{ x: "-50%", opacity: 1, y: 0 }}
              exit={{ x: "-50%", opacity: 0, y: -8 }}
            >
              <CheckCheck size={17} />
              <span>{c.message}</span>
            </motion.div>
          )}
        </AnimatePresence>
        {c.rejectedSave && !request && (
          <button
            className="recovery-notice"
            onClick={() => c.show({ kind: "json" })}
          >
            Saved graph needs attention · Recover
          </button>
        )}
        {request?.kind === "editor" && (
          <Editor key={request.id || "new"} c={c} request={request} />
        )}
        {request?.kind === "rename" && (
          <Rename key={request.id} c={c} id={request.id} />
        )}
        {(request?.kind === "search" || request?.kind === "commands") && (
          <SearchSheet c={c} kind={request.kind} />
        )}
        {request?.kind === "physics" && <Physics c={c} />}
        {(request?.kind === "file" || request?.kind === "json") && (
          <FilePanel key={request.kind} c={c} kind={request.kind} />
        )}
        {request?.kind === "help" && <Help c={c} />}
      </div>
    </GlassBackdropProvider>
  );
}
