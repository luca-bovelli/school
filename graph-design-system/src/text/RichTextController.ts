import { Editor, type ChainedCommands } from "@tiptap/core";
import { DOMParser as PMParser } from "@tiptap/pm/model";
import { closeHistory } from "@tiptap/pm/history";
import { DocumentSession } from "../document/DocumentSession";
import type { DocumentJSON } from "../document/types";
import { richTextExtensions } from "./extensions";
import { findText, searchKey } from "./search";

export type TextFormat = "json" | "html" | "markdown";
export const EMPTY_NOTE: DocumentJSON = {
  type: "doc",
  content: [{ type: "paragraph" }],
};

/** Tiptap supplies editing behavior; its view and the session share the same immutable state. */
export class RichTextController {
  readonly editor: Editor;
  readonly session: DocumentSession;
  private mounted = false;
  private disposeSubscription: () => void;
  constructor(document: DocumentJSON = EMPTY_NOTE) {
    this.editor = new Editor({
      element: null,
      content: EMPTY_NOTE,
      extensions: richTextExtensions(),
      injectCSS: false,
      editorProps: {
        attributes: {
          class: "rich-text-content",
          role: "textbox",
          "aria-label": "Note content",
          "aria-multiline": "true",
          spellcheck: "true",
        },
      },
      onTransaction: ({ editor }) =>
        this.session.transact(() => editor.state, editor),
    });
    this.session = new DocumentSession(document, {
      schema: this.editor.schema,
      plugins: this.editor.extensionManager.plugins,
    });
    this.editor.view.updateState(this.session.state);
    // Official lifecycle hook: reject invalid state before it reaches the native view.
    this.editor.on("beforeTransaction", ({ nextState }) =>
      this.session.validateState(nextState),
    );
    this.disposeSubscription = this.session.subscribe(({ state, origin }) => {
      if (origin !== this.editor) this.editor.view.updateState(state);
    });
  }
  mount(element: HTMLElement) {
    if (this.mounted) throw Error("This editor is already mounted.");
    this.editor.mount(element);
    this.mounted = true;
    this.editor.view.updateState(this.session.state);
    return () => {
      this.mounted = false;
      this.editor.unmount();
    };
  }
  dispose() {
    this.disposeSubscription();
    this.editor.destroy();
  }
  get state() {
    return this.session.state;
  }
  get query() {
    return searchKey.getState(this.state)?.query || "";
  }
  get matches() {
    return findText(this.state.doc, this.query);
  }
  get words() {
    return (
      this.state.doc
        .textBetween(0, this.state.doc.content.size, "\n", " ")
        .match(/\S+/gu)?.length || 0
    );
  }
  get title() {
    return this.state.doc.firstChild?.textContent || "Untitled note";
  }
  run(command: (chain: ChainedCommands) => ChainedCommands) {
    const selection = this.state.selection.getBookmark();
    return command(
      this.editor
        .chain()
        .focus(undefined, { scrollIntoView: false })
        .command(({ tr }) => {
          tr.setSelection(selection.resolve(tr.doc));
          return true;
        }),
    ).run();
  }
  undo() {
    this.session.undo(this);
    this.editor.commands.focus(undefined, { scrollIntoView: false });
  }
  redo() {
    this.session.redo(this);
    this.editor.commands.focus(undefined, { scrollIntoView: false });
  }
  search(query: string) {
    this.session.dispatch(
      this.state.tr.setMeta(searchKey, query).setMeta("addToHistory", false),
      this,
    );
  }
  findNext(backwards = false) {
    const matches = this.matches;
    if (!matches.length) return;
    const selection = this.state.selection;
    const match = backwards
      ? [...matches].reverse().find((m) => m.from < selection.from) ||
        matches.at(-1)!
      : matches.find((m) => m.from >= selection.to) || matches[0];
    this.editor.chain().setTextSelection(match).scrollIntoView().run();
  }
  replaceMatch(replacement: string) {
    const match = this.matches.find(
      (m) =>
        m.from === this.state.selection.from &&
        m.to === this.state.selection.to,
    );
    if (!match) {
      this.findNext();
      return;
    }
    this.session.dispatch(
      closeHistory(this.state.tr).insertText(replacement, match.from, match.to),
      this,
    );
    this.findNext();
  }
  replaceAll(replacement: string) {
    const tr = closeHistory(this.state.tr);
    for (const match of [...this.matches].reverse())
      tr.insertText(replacement, match.from, match.to);
    if (tr.docChanged) this.session.dispatch(tr, this);
  }
  export(format: TextFormat) {
    if (format === "json")
      return JSON.stringify(this.session.toJSON(), null, 2);
    if (format === "html") return this.editor.getHTML();
    return this.editor.getMarkdown();
  }
  import(source: string, format: TextFormat) {
    let json: DocumentJSON;
    if (format === "json") json = JSON.parse(source);
    else if (format === "markdown")
      json = this.editor.markdown!.parse(source) as DocumentJSON;
    else {
      const html = new DOMParser().parseFromString(source, "text/html");
      html
        .querySelectorAll("script,style,iframe,object,embed")
        .forEach((node) => node.remove());
      json = PMParser.fromSchema(this.session.schema)
        .parse(html.body)
        .toJSON() as DocumentJSON;
    }
    if (json.type !== "doc" || !Array.isArray(json.content))
      throw Error("Choose a Tiptap document, HTML or Markdown file.");
    const checkURLs = (
      node: DocumentJSON | DocumentJSON["content"][number],
    ) => {
      for (const value of [
        node.attrs?.src,
        ...(node.marks?.map((m) => m.attrs?.href) || []),
      ]) {
        if (
          typeof value === "string" &&
          !/^(https?:\/\/|mailto:|tel:|#|data:image\/(png|jpeg|webp|gif);base64,)/i.test(
            value,
          )
        )
          throw Error(
            "The document contains an unsupported image or link URL.",
          );
      }
      node.content?.forEach(checkURLs);
    };
    checkURLs(json);
    const parsed = this.session.parse(json);
    this.session.transact((state) => this.session.replace(state, parsed), this);
  }
  newNote() {
    this.import(JSON.stringify(EMPTY_NOTE), "json");
  }
}
