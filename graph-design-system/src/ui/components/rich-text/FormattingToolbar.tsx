import {
  Bold,
  ChevronDown,
  FileText,
  Italic,
  List,
  MoreHorizontal,
  Pilcrow,
  Plus,
  Redo2,
  Table,
  Undo2,
  View,
  Image,
} from "lucide-react";
import { AnimatePresence } from "motion/react";
import { useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import type { RichTextController } from "../../../text/RichTextController";
import { ContextMenu } from "../../primitives/ContextMenu";
import { FloatingPortal } from "../../primitives/FloatingPortal";
import {
  GlassCell,
  GlassContainer,
  GlassDivider,
} from "../../primitives/GlassContainer";
import {
  formattingMenus,
  type FormattingMenu,
  type MenuGroups,
} from "./formattingMenus";

type Menu = FormattingMenu | "file" | "view";
export function FormattingToolbar({
  controller: c,
  file,
  view,
  ask,
  addImage,
}: {
  controller: RichTextController;
  file: MenuGroups;
  view: MenuGroups;
  ask: (kind: "link" | "image") => void;
  addImage: () => void;
}) {
  useSyncExternalStore(c.session.subscribe, () => c.state);
  const [open, setOpen] = useState<Menu | null>(null);
  const refs = useRef(new Map<Menu, HTMLButtonElement>());
  const menus = {
    ...formattingMenus(c, () => setOpen(null), ask, addImage),
    file,
    view,
  };
  const menuButton = (key: Menu, label: string, content: ReactNode) => (
    <GlassCell
      key={key}
      className="rich-text-toolbar__menu-button"
      label={label}
      pillRadius={22}
      ariaHasPopup="menu"
      ariaExpanded={open === key}
      elementRef={(element) => {
        if (element) refs.current.set(key, element);
        else refs.current.delete(key);
      }}
      onClick={() => setOpen(open === key ? null : key)}
    >
      {content}
      <ChevronDown size={12} />
    </GlassCell>
  );
  const selectedStyle = c.editor.isActive("heading")
    ? `H${c.editor.getAttributes("heading").level}`
    : "Style";
  return (
    <>
      <div
        className="rich-text-toolbar"
        role="toolbar"
        aria-label="Text editing"
        onMouseDownCapture={(event) => {
          if ((event.target as Element).closest("button"))
            event.preventDefault();
        }}
      >
        <GlassContainer ariaLabel="Text formatting">
          <div className="glass-surface__content rich-text-toolbar__scroll">
            <span className="glass-surface__group">
              {menuButton("file", "File", <FileText size={20} />)}
              {menuButton("view", "View", <View size={20} />)}
            </span>
            <GlassDivider />
            <span className="glass-surface__group">
              {menuButton(
                "style",
                "Text style",
                <>
                  <Pilcrow size={20} />
                  <span>{selectedStyle}</span>
                </>,
              )}
              <GlassCell
                label="Bold"
                active={c.editor.isActive("bold")}
                ariaPressed={c.editor.isActive("bold")}
                pillRadius={22}
                onClick={() => c.run((chain) => chain.toggleBold())}
              >
                <Bold size={20} />
              </GlassCell>
              <GlassCell
                label="Italic"
                active={c.editor.isActive("italic")}
                ariaPressed={c.editor.isActive("italic")}
                pillRadius={22}
                onClick={() => c.run((chain) => chain.toggleItalic())}
              >
                <Italic size={20} />
              </GlassCell>
              {menuButton("lists", "Lists", <List size={20} />)}
              {menuButton("insert", "Insert", <Plus size={20} />)}
              {menuButton(
                "formatting",
                "Formatting",
                <MoreHorizontal size={20} />,
              )}
              {c.editor.isActive("table") &&
                menuButton("table", "Table options", <Table size={20} />)}
              {c.editor.isActive("image") &&
                menuButton("image", "Image options", <Image size={20} />)}
            </span>
            <GlassDivider />
            <span className="glass-surface__group">
              <GlassCell
                label="Undo"
                disabled={!c.session.undoDepth}
                pillRadius={22}
                onClick={() => c.undo()}
              >
                <Undo2 size={20} />
              </GlassCell>
              <GlassCell
                label="Redo"
                disabled={!c.session.redoDepth}
                pillRadius={22}
                onClick={() => c.redo()}
              >
                <Redo2 size={20} />
              </GlassCell>
            </span>
          </div>
        </GlassContainer>
      </div>
      <AnimatePresence>
        {open && refs.current.get(open) && (
          <FloatingPortal
            key={open}
            anchorEl={refs.current.get(open)!}
            position="above"
            onClose={() => setOpen(null)}
          >
            <div
              onMouseDownCapture={(event) => {
                if ((event.target as Element).closest("button"))
                  event.preventDefault();
              }}
              onClick={(event) => {
                if (
                  (event.target as Element).closest(
                    'button:not([aria-haspopup="menu"])',
                  )
                )
                  setOpen(null);
              }}
            >
              <ContextMenu items={menus[open]} width={220} />
            </div>
          </FloatingPortal>
        )}
      </AnimatePresence>
    </>
  );
}
