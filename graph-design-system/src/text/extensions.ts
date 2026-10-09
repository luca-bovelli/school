import StarterKit from "@tiptap/starter-kit";
import { TaskItem, TaskList } from "@tiptap/extension-list";
import { TableKit } from "@tiptap/extension-table";
import { Color, TextStyle } from "@tiptap/extension-text-style";
import TextAlign from "@tiptap/extension-text-align";
import Highlight from "@tiptap/extension-highlight";
import { CaptionedImage } from "./CaptionedImage";
import Placeholder from "@tiptap/extension-placeholder";
import { Markdown } from "@tiptap/markdown";
import { DocumentAttributes } from "../document/DocumentSession";
import { TextSearch } from "./search";

/** One full editing vocabulary. Presentation modes never replace or narrow the schema. */
export function richTextExtensions() {
  return [
    StarterKit.configure({
      heading: { levels: [1, 2, 3, 4, 5, 6] },
      undoRedo: { depth: 100 },
      link: { openOnClick: false, autolink: true, defaultProtocol: "https" },
    }),
    DocumentAttributes,
    TaskList,
    TaskItem.configure({ nested: true }),
    TableKit.configure({ table: { resizable: true } }),
    TextStyle,
    Color,
    TextAlign.configure({ types: ["heading", "paragraph"] }),
    Highlight.configure({ multicolor: true }),
    CaptionedImage.configure({
      allowBase64: true,
      resize: {
        enabled: true,
        minWidth: 64,
        minHeight: 64,
        alwaysPreserveAspectRatio: true,
      },
    }),
    Placeholder.configure({
      placeholder: "Start writing…",
      showOnlyCurrent: true,
    }),
    Markdown,
    TextSearch,
  ];
}
