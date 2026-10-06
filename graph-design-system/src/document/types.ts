/** Tiptap/ProseMirror JSON shared by every document element. */
export interface JSONNode {
  type: string;
  attrs?: Record<string, unknown>;
  content?: JSONNode[];
  text?: string;
  marks?: { type: string; attrs?: Record<string, unknown> }[];
}
export interface DocumentJSON extends JSONNode {
  type: "doc";
  content: JSONNode[];
}
