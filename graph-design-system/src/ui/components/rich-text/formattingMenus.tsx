import {
  AlignCenter,
  AlignLeft,
  AlignRight,
  Bold,
  Check,
  CheckSquare,
  Code,
  CodeXml,
  Columns3,
  Eraser,
  Heading1,
  Heading2,
  Heading3,
  Highlighter,
  Image,
  IndentDecrease,
  IndentIncrease,
  Italic,
  Link,
  List,
  ListOrdered,
  Minus,
  Paintbrush,
  Pilcrow,
  Quote,
  Rows3,
  Strikethrough,
  Table,
  TableCellsMerge,
  TableCellsSplit,
  Trash2,
  Underline,
} from "lucide-react";
import type { MenuItem } from "../../primitives/ContextMenu";
import type { RichTextController } from "../../../text/RichTextController";
import type { ChainedCommands } from "@tiptap/core";

export type FormattingMenu =
  "style" | "lists" | "insert" | "formatting" | "table" | "image";
export type MenuGroups = (MenuItem | MenuItem[])[];
const palette = [
  ["Default", null],
  ["Red", "#ff4245"],
  ["Orange", "#ff9f0a"],
  ["Yellow", "#ffd600"],
  ["Green", "#30d158"],
  ["Blue", "#0091ff"],
  ["Purple", "#db34f2"],
  ["Grey", "#98989d"],
] as const;

/** Every toolbar and menu entry calls the same native editing commands. */
export function formattingMenus(
  c: RichTextController,
  close: () => void,
  ask: (kind: "link" | "image") => void,
  addImage: () => void,
): Record<FormattingMenu, MenuGroups> {
  const editor = c.editor;
  const item = (
    label: string,
    icon: MenuItem["icon"],
    command: (chain: ChainedCommands) => ChainedCommands,
    active = false,
  ): MenuItem => ({
    label,
    icon,
    onClick: () => {
      c.run(command);
      close();
    },
    accessory: active ? <Check size={16} /> : undefined,
  });
  const table = (
    label: string,
    icon: MenuItem["icon"],
    command: (chain: ChainedCommands) => ChainedCommands,
  ): MenuItem => ({
    ...item(label, icon, command),
    disabled: !command(editor.can().chain()).run(),
  });
  return {
    style: [
      item(
        "Paragraph",
        Pilcrow,
        (chain) => chain.setParagraph(),
        editor.isActive("paragraph"),
      ),
      item(
        "Heading 1",
        Heading1,
        (chain) => chain.setHeading({ level: 1 }),
        editor.isActive("heading", { level: 1 }),
      ),
      item(
        "Heading 2",
        Heading2,
        (chain) => chain.setHeading({ level: 2 }),
        editor.isActive("heading", { level: 2 }),
      ),
      item(
        "Heading 3",
        Heading3,
        (chain) => chain.setHeading({ level: 3 }),
        editor.isActive("heading", { level: 3 }),
      ),
      {
        icon: Heading3,
        label: "More headings",
        submenu: [4, 5, 6].map((level) =>
          item(
            `Heading ${level}`,
            Heading3,
            (chain) => chain.setHeading({ level: level as 4 | 5 | 6 }),
            editor.isActive("heading", { level }),
          ),
        ),
      },
      [
        item(
          "Quote",
          Quote,
          (chain) => chain.toggleBlockquote(),
          editor.isActive("blockquote"),
        ),
        item(
          "Code block",
          CodeXml,
          (chain) => chain.toggleCodeBlock(),
          editor.isActive("codeBlock"),
        ),
      ],
    ],
    lists: [
      item(
        "Bullet list",
        List,
        (chain) => chain.toggleBulletList(),
        editor.isActive("bulletList"),
      ),
      item(
        "Numbered list",
        ListOrdered,
        (chain) => chain.toggleOrderedList(),
        editor.isActive("orderedList"),
      ),
      item(
        "Checklist",
        CheckSquare,
        (chain) => chain.toggleTaskList(),
        editor.isActive("taskList"),
      ),
      [
        table("Indent", IndentIncrease, (chain) =>
          chain.sinkListItem(
            editor.isActive("taskItem") ? "taskItem" : "listItem",
          ),
        ),
        table("Outdent", IndentDecrease, (chain) =>
          chain.liftListItem(
            editor.isActive("taskItem") ? "taskItem" : "listItem",
          ),
        ),
      ],
    ],
    insert: [
      {
        icon: Link,
        label: "Link",
        onClick: () => {
          close();
          ask("link");
        },
      },
      item("Table", Table, (chain) =>
        chain.insertTable({ rows: 3, cols: 3, withHeaderRow: true }),
      ),
      {
        icon: Image,
        label: "Image from device",
        onClick: () => {
          close();
          addImage();
        },
      },
      item("Divider", Minus, (chain) => chain.setHorizontalRule()),
      item("Code block", CodeXml, (chain) => chain.toggleCodeBlock()),
    ],
    formatting: [
      [
        item(
          "Bold",
          Bold,
          (chain) => chain.toggleBold(),
          editor.isActive("bold"),
        ),
        item(
          "Italic",
          Italic,
          (chain) => chain.toggleItalic(),
          editor.isActive("italic"),
        ),
        item(
          "Underline",
          Underline,
          (chain) => chain.toggleUnderline(),
          editor.isActive("underline"),
        ),
        item(
          "Strikethrough",
          Strikethrough,
          (chain) => chain.toggleStrike(),
          editor.isActive("strike"),
        ),
        item(
          "Inline code",
          Code,
          (chain) => chain.toggleCode(),
          editor.isActive("code"),
        ),
      ],
      [
        {
          icon: Paintbrush,
          label: "Text colour",
          submenu: palette.map(([name, value]) => ({
            ...item(name, Paintbrush, (chain) =>
              value ? chain.setColor(value) : chain.unsetColor(),
            ),
            accessory: (
              <span
                className="rich-text-swatch"
                style={{ background: value || "#f5f5f7" }}
              />
            ),
          })),
        },
        {
          icon: Highlighter,
          label: "Highlight",
          submenu: palette.map(([name, value]) => ({
            ...item(value ? name : "None", Highlighter, (chain) =>
              value
                ? chain.setHighlight({ color: value + "55" })
                : chain.unsetHighlight(),
            ),
            accessory: (
              <span
                className="rich-text-swatch"
                style={{ background: value || "transparent" }}
              />
            ),
          })),
        },
      ],
      [
        item("Align left", AlignLeft, (chain) => chain.setTextAlign("left")),
        item("Align centre", AlignCenter, (chain) =>
          chain.setTextAlign("center"),
        ),
        item("Align right", AlignRight, (chain) => chain.setTextAlign("right")),
      ],
      [
        item("Clear formatting", Eraser, (chain) =>
          chain.unsetAllMarks().clearNodes(),
        ),
      ],
    ],
    table: [
      [
        table("Add row above", Rows3, (chain) => chain.addRowBefore()),
        table("Add row below", Rows3, (chain) => chain.addRowAfter()),
        table("Delete row", Trash2, (chain) => chain.deleteRow()),
      ],
      [
        table("Add column before", Columns3, (chain) =>
          chain.addColumnBefore(),
        ),
        table("Add column after", Columns3, (chain) => chain.addColumnAfter()),
        table("Delete column", Trash2, (chain) => chain.deleteColumn()),
      ],
      [
        table("Merge cells", TableCellsMerge, (chain) => chain.mergeCells()),
        table("Split cell", TableCellsSplit, (chain) => chain.splitCell()),
        table("Toggle header row", Table, (chain) => chain.toggleHeaderRow()),
      ],
      [table("Delete table", Trash2, (chain) => chain.deleteTable())],
    ],
    image: [
      {
        icon: Image,
        label: "Image description",
        onClick: () => {
          close();
          ask("image");
        },
      },
      item("Delete image", Trash2, (chain) => chain.deleteSelection()),
    ],
  };
}
