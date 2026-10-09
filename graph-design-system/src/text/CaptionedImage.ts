import { mergeAttributes } from "@tiptap/core";
import Image from "@tiptap/extension-image";

/** Reuse Tiptap's resize implementation; a caption is plain text on the same image object. */
export const CaptionedImage = Image.extend({
  parseHTML() {
    return [
      {
        tag: "figure[data-text-image]",
        getAttrs: (element) => {
          const image = element.querySelector("img");
          if (!image) return false;
          return {
            src: image.getAttribute("src"),
            alt: image.getAttribute("alt"),
            title:
              element.querySelector("figcaption")?.textContent ||
              image.getAttribute("title"),
            width: image.getAttribute("width")
              ? Number(image.getAttribute("width"))
              : null,
            height: image.getAttribute("height")
              ? Number(image.getAttribute("height"))
              : null,
          };
        },
      },
      ...(this.parent?.() || []),
    ];
  },
  renderHTML({ HTMLAttributes }) {
    const attributes = mergeAttributes(
      this.options.HTMLAttributes,
      HTMLAttributes,
    );
    return HTMLAttributes.title
      ? [
          "figure",
          { "data-text-image": "" },
          ["img", attributes],
          ["figcaption", {}, String(HTMLAttributes.title)],
        ]
      : ["img", attributes];
  },
  addNodeView() {
    const create = this.parent?.();
    if (!create) return null;
    return (props) => {
      const view = create(props);
      const figure = document.createElement("figure"),
        caption = document.createElement("figcaption");
      figure.dataset.textImage = "";
      figure.append(view.dom, caption);
      const updateCaption = (value: unknown) => {
        caption.textContent = String(value || "");
        caption.hidden = !value;
      };
      updateCaption(props.node.attrs.title);
      return {
        dom: figure,
        update(node, decorations, inner) {
          if (!view.update?.(node, decorations, inner)) return false;
          updateCaption(node.attrs.title);
          return true;
        },
        selectNode: () => view.selectNode?.(),
        deselectNode: () => view.deselectNode?.(),
        stopEvent: (event) => view.stopEvent?.(event) || false,
        ignoreMutation: (mutation) =>
          caption.contains(mutation.target) ||
          (view.ignoreMutation?.(mutation) ?? false),
        destroy: () => view.destroy?.(),
      };
    };
  },
});
