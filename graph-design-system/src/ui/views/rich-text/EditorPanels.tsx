import { useEffect, useState } from "react";
import type { RichTextController } from "../../../text/RichTextController";
import { Field } from "../../primitives/Controls";
import { GlassTextButton } from "../../primitives/GlassTextButton";
import { Sheet } from "../../primitives/Sheet";

export type EditorPanel = "find" | "link" | "image" | "help";
export function EditorPanels({
  panel,
  controller: c,
  onClose,
  onError,
}: {
  panel: EditorPanel;
  controller: RichTextController;
  onClose: () => void;
  onError: (message: string) => void;
}) {
  const [query, setQuery] = useState(c.query),
    [replacement, setReplacement] = useState("");
  const [url, setURL] = useState(
    String(c.editor.getAttributes("link").href || ""),
  );
  const [alt, setAlt] = useState(
    String(c.editor.getAttributes("image").alt || ""),
  );
  const [caption, setCaption] = useState(
    String(c.editor.getAttributes("image").title || ""),
  );
  useEffect(() => () => c.search(""), [c]);
  const applyLink = () => {
    let href = url.trim();
    if (!href) {
      c.run((chain) => chain.extendMarkRange("link").unsetLink());
      onClose();
      return;
    }
    if (!/^[a-z][a-z0-9+.-]*:/i.test(href) && !href.startsWith("#"))
      href = "https://" + href;
    if (!/^(https?:\/\/|mailto:|tel:|#)/i.test(href)) {
      onError("Use an https, email or telephone link.");
      return;
    }
    c.run((chain) =>
      c.state.selection.empty && !c.editor.isActive("link")
        ? chain.insertContent({
            type: "text",
            text: href,
            marks: [{ type: "link", attrs: { href } }],
          })
        : chain.extendMarkRange("link").setLink({ href }),
    );
    onClose();
  };
  return (
    <Sheet
      title={
        {
          find: "Find and replace",
          link: "Link",
          image: "Image description",
          help: "Writing tools",
        }[panel]
      }
      onClose={onClose}
    >
      {panel === "find" && (
        <>
          <Field label="Find">
            <input
              className="ds-input"
              data-autofocus
              value={query}
              placeholder="Search this note"
              onChange={(event) => {
                setQuery(event.target.value);
                c.search(event.target.value);
              }}
              onKeyDown={(event) => {
                if (event.key === "Enter") {
                  event.preventDefault();
                  c.findNext(event.shiftKey);
                }
              }}
            />
          </Field>
          <p className="rich-text-panel__hint">
            {c.matches.length} {c.matches.length === 1 ? "match" : "matches"}
          </p>
          <div className="rich-text-panel__actions">
            <GlassTextButton
              label="Previous"
              disabled={!c.matches.length}
              onClick={() => c.findNext(true)}
            />
            <GlassTextButton
              label="Next"
              disabled={!c.matches.length}
              onClick={() => c.findNext()}
            />
          </div>
          <Field label="Replace with">
            <input
              className="ds-input"
              value={replacement}
              onChange={(event) => setReplacement(event.target.value)}
            />
          </Field>
          <div className="rich-text-panel__actions">
            <GlassTextButton
              label="Replace"
              disabled={!c.matches.length}
              onClick={() => c.replaceMatch(replacement)}
            />
            <GlassTextButton
              label="Replace all"
              disabled={!c.matches.length}
              onClick={() => c.replaceAll(replacement)}
            />
          </div>
        </>
      )}
      {panel === "link" && (
        <>
          <Field label="Address">
            <input
              className="ds-input"
              data-autofocus
              type="url"
              value={url}
              placeholder="https://example.com"
              onChange={(event) => setURL(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === "Enter") applyLink();
              }}
            />
          </Field>
          <div className="rich-text-panel__actions">
            <GlassTextButton
              label="Apply link"
              tone="accent"
              onClick={applyLink}
            />
            {c.editor.isActive("link") && (
              <GlassTextButton
                label="Remove link"
                onClick={() => {
                  c.run((chain) => chain.extendMarkRange("link").unsetLink());
                  onClose();
                }}
              />
            )}
          </div>
        </>
      )}
      {panel === "image" && (
        <>
          <Field label="Alternative text">
            <input
              className="ds-input"
              data-autofocus
              value={alt}
              onChange={(event) => setAlt(event.target.value)}
              placeholder="Describe the image"
            />
          </Field>
          <Field label="Caption">
            <input
              className="ds-input"
              value={caption}
              onChange={(event) => setCaption(event.target.value)}
              placeholder="Optional caption"
            />
          </Field>
          <GlassTextButton
            label="Apply"
            tone="accent"
            onClick={() => {
              c.run((chain) =>
                chain.updateAttributes("image", {
                  alt,
                  title: caption || null,
                }),
              );
              onClose();
            }}
          />
        </>
      )}
      {panel === "help" && (
        <div className="rich-text-help">
          <p>
            Choose a text style, organise your note with lists, or insert a
            table or image from the toolbar.
          </p>
          <p>
            Start a line with <code>- </code> or <code>* </code> for bullets,{" "}
            <code>1. </code> for a numbered list, or <code>[ ] </code> for a
            checklist. Press Enter twice to leave a list.
          </p>
          <p>
            Headings work with <code># </code>, <code>## </code> and{" "}
            <code>### </code>. Use <code>&gt; </code> for a quote and three
            backticks for a code block.
          </p>
          <p>
            Images can be resized from their corner handles. Select a table cell
            to reveal row, column and cell actions.
          </p>
          <dl className="rich-text-shortcuts">
            <dt>Bold / italic / underline</dt>
            <dd>⌘ or Ctrl + B / I / U</dd>
            <dt>Undo / redo</dt>
            <dd>⌘ or Ctrl + Z / Shift + Z</dd>
            <dt>Find / insert link</dt>
            <dd>⌘ or Ctrl + F / K</dd>
            <dt>Indent / outdent list</dt>
            <dd>Tab / Shift + Tab</dd>
          </dl>
          <p>
            Notes are saved on this device. JSON keeps every style; HTML
            preserves rich formatting. Markdown follows its text format and
            cannot preserve every visual style.
          </p>
        </div>
      )}
    </Sheet>
  );
}
