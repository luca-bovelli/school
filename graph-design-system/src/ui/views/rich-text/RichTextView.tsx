import {
  Blend,
  Check,
  FileDown,
  FilePlus2,
  FileUp,
  HelpCircle,
  LayoutGrid,
  Search,
  Type,
} from "lucide-react";
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import type { DocumentJSON } from "../../../document/types";
import {
  RichTextController,
  type TextFormat,
} from "../../../text/RichTextController";
import { ElementBackdrop } from "../../../rendering/native/ElementBackdrop";
import { attachSquircleShapes } from "../../../rendering/shapes/binding";
import { RichTextEditor } from "../../components/rich-text/RichTextEditor";
import { FormattingToolbar } from "../../components/rich-text/FormattingToolbar";
import type { MenuGroups } from "../../components/rich-text/formattingMenus";
import {
  GlassBackdrop,
  GlassBackdropProvider,
} from "../../primitives/GlassRefraction";
import { SheetPresenceContext } from "../../primitives/Sheet";
import { EditorPanels, type EditorPanel } from "./EditorPanels";

export function RichTextView({
  controller: c,
  save,
  initialMessage = "",
}: {
  controller: RichTextController;
  save?: (document: DocumentJSON) => Promise<void>;
  initialMessage?: string;
}) {
  const state = useSyncExternalStore(c.session.subscribe, () => c.state);
  const root = useRef<HTMLDivElement>(null),
    scroll = useRef<HTMLDivElement>(null);
  const importInput = useRef<HTMLInputElement>(null),
    imageInput = useRef<HTMLInputElement>(null);
  const materialRoot = useCallback(() => root.current, []);
  const [backdrop] = useState(() => new GlassBackdrop({ root: materialRoot }));
  const [panel, setPanel] = useState<EditorPanel | null>(null),
    [sheetVisible, setSheetVisible] = useState(false);
  const [message, setMessage] = useState(initialMessage),
    [saved, setSaved] = useState("On this device");
  const [comfortable, setComfortable] = useState(true);
  const [reduceTransparency, setReduceTransparency] = useState(false);
  const onMount = useCallback(
    (content: HTMLElement) => {
      const scene = new ElementBackdrop(
        backdrop,
        root.current!,
        content,
        scroll.current!,
      );
      return () => scene.dispose();
    },
    [backdrop],
  );
  useEffect(() => () => backdrop.dispose(), [backdrop]);
  useEffect(() => attachSquircleShapes(root.current!), []);
  useEffect(() => {
    if (!save) return;
    let current = true;
    setSaved("Saving…");
    const timer = setTimeout(() => {
      save(c.session.toJSON())
        .then(() => {
          if (current) setSaved("Saved on this device");
        })
        .catch(() => {
          if (current) {
            setSaved("Not saved");
            setMessage(
              "Device saving is unavailable. Export a JSON copy from File.",
            );
          }
        });
    }, 800);
    return () => {
      current = false;
      clearTimeout(timer);
    };
  }, [state.doc, c, save]);
  useEffect(() => {
    if (!message) return;
    const timer = setTimeout(() => setMessage(""), 7000);
    return () => clearTimeout(timer);
  }, [message]);
  useEffect(() => {
    const viewport = window.visualViewport;
    const update = () => {
      const offset = viewport
        ? Math.max(0, innerHeight - viewport.height - viewport.offsetTop)
        : 0;
      root.current?.style.setProperty("--text-keyboard-offset", `${offset}px`);
      root.current?.style.setProperty("--keyboard-offset", `${offset}px`);
      if (offset && c.editor.isFocused && !panel) {
        const caret = c.editor.view.coordsAtPos(c.state.selection.to);
        const bottom = viewport!.height + viewport!.offsetTop - 80;
        if (caret.bottom > bottom)
          scroll.current!.scrollTop += caret.bottom - bottom;
      }
    };
    update();
    viewport?.addEventListener("resize", update);
    viewport?.addEventListener("scroll", update);
    return () => {
      viewport?.removeEventListener("resize", update);
      viewport?.removeEventListener("scroll", update);
    };
  }, [c, panel]);
  useEffect(() => {
    const keyboard = (event: KeyboardEvent) => {
      if (
        !(event.ctrlKey || event.metaKey) ||
        panel ||
        !(event.target instanceof Node) ||
        !root.current?.contains(event.target)
      )
        return;
      const key = event.key.toLowerCase();
      if (key === "f" || key === "k") {
        event.preventDefault();
        setPanel(key === "f" ? "find" : "link");
      }
      if (key === "s") {
        event.preventDefault();
        if (save)
          void save(c.session.toJSON())
            .then(() => setSaved("Saved on this device"))
            .catch(() =>
              setMessage("Saving failed. Export a JSON copy from File."),
            );
      }
    };
    document.addEventListener("keydown", keyboard);
    return () => document.removeEventListener("keydown", keyboard);
  }, [c, panel, save]);
  const download = (format: TextFormat) => {
    const types = {
      json: "application/json",
      html: "text/html",
      markdown: "text/markdown",
    };
    const url = URL.createObjectURL(
      new Blob([c.export(format)], { type: types[format] }),
    );
    const link = document.createElement("a");
    link.href = url;
    link.download =
      (c.title.replace(/[^\p{L}\p{N} -]/gu, "").slice(0, 80) || "Note") +
      "." +
      (format === "markdown" ? "md" : format);
    document.body.append(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };
  const insertImages = useCallback(
    async (files: File[]) => {
      try {
        for (const file of files) {
          if (!/^image\/(png|jpeg|webp|gif)$/.test(file.type))
            throw Error("Choose a PNG, JPEG, WebP or GIF image.");
          if (file.size > 8 * 1024 * 1024)
            throw Error(
              "Choose an image smaller than 8 MB for this prototype.",
            );
          const src = await new Promise<string>((resolve, reject) => {
            const reader = new FileReader();
            reader.onload = () => resolve(String(reader.result));
            reader.onerror = () => reject(reader.error);
            reader.readAsDataURL(file);
          });
          c.run((chain) =>
            chain.setImage({
              src,
              alt: file.name,
              width: Math.min(560, c.editor.view.dom.clientWidth),
            }),
          );
        }
      } catch (error) {
        setMessage(String(error instanceof Error ? error.message : error));
      }
    },
    [c],
  );
  useEffect(() => {
    const element = c.editor.view.dom;
    const paste = (event: ClipboardEvent) => {
      const files = Array.from(event.clipboardData?.files || []).filter(
        (file) => file.type.startsWith("image/"),
      );
      if (files.length) {
        event.preventDefault();
        void insertImages(files);
      }
    };
    const drop = (event: DragEvent) => {
      const files = Array.from(event.dataTransfer?.files || []).filter((file) =>
        file.type.startsWith("image/"),
      );
      if (!files.length) return;
      event.preventDefault();
      const pos = c.editor.view.posAtCoords({
        left: event.clientX,
        top: event.clientY,
      });
      if (pos) c.editor.commands.setTextSelection(pos.pos);
      void insertImages(files);
    };
    const drag = (event: DragEvent) => {
      if (event.dataTransfer?.types.includes("Files")) event.preventDefault();
    };
    element.addEventListener("paste", paste, true);
    element.addEventListener("drop", drop, true);
    element.addEventListener("dragover", drag);
    return () => {
      element.removeEventListener("paste", paste, true);
      element.removeEventListener("drop", drop, true);
      element.removeEventListener("dragover", drag);
    };
  }, [c, insertImages]);
  const file: MenuGroups = [
    [
      { label: "New note", icon: FilePlus2, onClick: () => c.newNote() },
      {
        label: "Import note",
        icon: FileUp,
        onClick: () => importInput.current?.click(),
      },
    ],
    [
      {
        label: "Export",
        icon: FileDown,
        submenu: [
          {
            label: "Tiptap JSON",
            icon: FileDown,
            onClick: () => download("json"),
          },
          { label: "HTML", icon: FileDown, onClick: () => download("html") },
          {
            label: "Markdown",
            icon: FileDown,
            onClick: () => download("markdown"),
          },
        ],
      },
    ],
    [
      {
        label: "Graph editor",
        icon: LayoutGrid,
        onClick: async () => {
          if (save) {
            try {
              await save(c.session.toJSON());
            } catch {
              setMessage(
                "Saving failed. Export a JSON copy before leaving this note.",
              );
              return;
            }
          }
          location.href = "/";
        },
      },
    ],
  ];
  const view: MenuGroups = [
    {
      label: "Reduce transparency",
      icon: Blend,
      accessory: reduceTransparency ? <Check size={16} /> : undefined,
      onClick: () => setReduceTransparency(!reduceTransparency),
    },
    {
      label: "Find and replace",
      icon: Search,
      onClick: () => setPanel("find"),
    },
    {
      label: "Comfortable width",
      icon: Type,
      accessory: comfortable ? <Check size={16} /> : undefined,
      onClick: () => setComfortable(!comfortable),
    },
    {
      label: "Writing help",
      icon: HelpCircle,
      onClick: () => setPanel("help"),
    },
  ];
  return (
    <div
      ref={root}
      className="rich-text-app"
      data-transparency={reduceTransparency ? "reduce" : "normal"}
      data-graph-ui
      data-comfortable={comfortable}
    >
      <GlassBackdropProvider backdrop={backdrop} root={materialRoot}>
        <SheetPresenceContext.Provider value={setSheetVisible}>
          <div ref={scroll} className="rich-text-scroll">
            <main className="rich-text-document">
              <div className="rich-text-meta">
                <span role="status">{saved}</span>
                <span>{c.words} words</span>
              </div>
              <RichTextEditor controller={c} onMount={onMount} />
            </main>
          </div>
          <div
            className="rich-text-toolbar-dock"
            data-hidden={!!panel || sheetVisible}
          >
            <FormattingToolbar
              controller={c}
              file={file}
              view={view}
              ask={setPanel}
              addImage={() => imageInput.current?.click()}
            />
          </div>
          {panel && (
            <EditorPanels
              key={panel}
              panel={panel}
              controller={c}
              onClose={() => setPanel(null)}
              onError={setMessage}
            />
          )}
          {message && (
            <div className="rich-text-notice" role="alert">
              {message}
            </div>
          )}
          <input
            ref={importInput}
            hidden
            type="file"
            accept=".json,.html,.htm,.md,.markdown,.txt"
            onChange={async (event) => {
              const file = event.target.files?.[0];
              event.target.value = "";
              if (!file) return;
              try {
                c.import(
                  await file.text(),
                  /\.json$/i.test(file.name)
                    ? "json"
                    : /\.html?$/i.test(file.name)
                      ? "html"
                      : "markdown",
                );
                setMessage("Note imported.");
              } catch (error) {
                setMessage(
                  error instanceof Error ? error.message : String(error),
                );
              }
            }}
          />
          <input
            ref={imageInput}
            hidden
            type="file"
            accept="image/png,image/jpeg,image/webp,image/gif"
            multiple
            onChange={(event) => {
              const files = Array.from(event.target.files || []);
              event.target.value = "";
              void insertImages(files);
            }}
          />
        </SheetPresenceContext.Provider>
      </GlassBackdropProvider>
    </div>
  );
}
