import { useEffect, useLayoutEffect, useRef } from "react";
import { RichTextController } from "../../../text/RichTextController";

export function RichTextEditor({
  controller,
  onMount,
}: {
  controller: RichTextController;
  onMount?: (element: HTMLElement) => (() => void) | void;
}) {
  const host = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const unmount = controller.mount(host.current!);
    return unmount;
  }, [controller]);
  // Parent DOM refs are committed before passive effects attach scene adapters.
  useEffect(() => onMount?.(controller.editor.view.dom), [controller, onMount]);
  return <div ref={host} className="rich-text-editor" />;
}
