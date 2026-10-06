import { useFocusBoundary } from "../../hooks/useFocusBoundary";
import {
  ArrowLeftRight,
  CheckCheck,
  Copy,
  FolderOpen,
  Group,
  Pencil,
  Plus,
  Redo2,
  Settings2,
  Trash2,
  Undo2,
  Ungroup,
} from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import type { MenuItem } from "../../..";
import { ContextMenu, GlassButton } from "../../..";
import {
  GlassBackdrop,
  GlassBackdropProvider,
} from "../../primitives/GlassRefraction";
import { attachSquircleShapes } from "../../../rendering/shapes/binding";
import { GraphCanvas } from "../../components/graph/GraphCanvas";
import { GraphController } from "../../../graph/GraphController";
import { SheetPresenceContext } from "../../components/graph/Sheet";

import { PointMenu } from "../../components/graph/PointMenu";
import { shortcut } from "../../components/graph/Shortcut";
import { Editor } from "./panels/Editor";
import { FilePanel } from "./panels/FilePanel";
import { Help } from "./panels/Help";
import { Physics } from "./panels/Physics";
import { Rename } from "./panels/Rename";
import { SearchSheet } from "./panels/SearchSheet";
type MenuGroups = (MenuItem | MenuItem[])[];
export function NotebookView({
  controller: c,
  embedded = false,
}: {
  controller: GraphController;
  embedded?: boolean;
}) {
  useSyncExternalStore(c.subscribe, c.getSnapshot, c.getSnapshot);
  const appRef = useRef<HTMLDivElement>(null);
  const materialRoot = useCallback(() => appRef.current, []);
  const [sheetVisible, setSheetVisible] = useState(false);
  const [backdrop] = useState(
    () =>
      new GlassBackdrop({
        root: materialRoot,
        record: c.profiler.record,
        reducedTransparency: () =>
          appRef.current?.dataset.transparency === "reduce" ||
          matchMedia("(prefers-contrast: more)").matches,
      }),
  );
  useEffect(() => () => backdrop.dispose(), [backdrop]);
  useEffect(() => attachSquircleShapes(appRef.current!), []);
  const [keyboardOffset, setKeyboardOffset] = useState(0);
  const request = c.request;
  const dismiss = useCallback(() => c.show(null), [c]);
  const focusBoundary = useFocusBoundary(
    appRef,
    () => appRef.current?.querySelector<HTMLElement>(".graph-canvas") || null,
  );
  useEffect(() => {
    const element = appRef.current!;
    const previousTransparency = element.dataset.transparency;
    let transparency = "normal";
    try {
      transparency =
        localStorage.getItem("graph-notes-ui-transparency") || "normal";
    } catch {}
    element.dataset.transparency = transparency;
    if (!embedded)
      element
        .querySelector<HTMLElement>(".graph-canvas")
        ?.focus({ preventScroll: true });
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
      if (previousTransparency)
        element.dataset.transparency = previousTransparency;
      else delete element.dataset.transparency;
      viewport?.removeEventListener("resize", update);
      viewport?.removeEventListener("scroll", update);
    };
  }, [c, embedded]);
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
      if (
        e.defaultPrevented ||
        !(e.target instanceof Node) ||
        !appRef.current?.contains(e.target)
      )
        return;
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
    <GlassBackdropProvider backdrop={backdrop} root={materialRoot}>
      <SheetPresenceContext.Provider value={setSheetVisible}>
        <div
          ref={appRef}
          {...focusBoundary}
          className={"notebook-app" + (embedded ? " is-embedded" : "")}
          data-theme="graph-dark"
          data-graph-ui
          data-sheet-visible={sheetVisible || undefined}
          onContextMenuCapture={(event) => event.preventDefault()}
          style={
            {
              "--keyboard-offset": keyboardOffset + "px",
            } as React.CSSProperties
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
                      object?.type === "group"
                        ? "New note in group"
                        : "New note",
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
                    disabled: !c.history.undoDepth,
                    onClick: () => c.undo(),
                  },
                  {
                    icon: Redo2,
                    label: "Redo",
                    disabled: !c.history.redoDepth,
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
      </SheetPresenceContext.Provider>
    </GlassBackdropProvider>
  );
}

/** Existing package API remains compatible. */
export { NotebookView as NotebookApp };
