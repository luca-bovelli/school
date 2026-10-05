import {
  useLayoutEffect,
  useRef,
  type FocusEvent,
  type RefObject,
} from "react";

// Focus ownership is shared per document; one editor must never steal another's focus.
const owners = new WeakMap<Document, HTMLElement>();
export function useFocusBoundary(
  root: RefObject<HTMLElement | null>,
  fallback: () => HTMLElement | null,
) {
  const lastFocused = useRef<Element | null>(null);
  const recoverFocus = () => {
    const host = root.current,
      previous = lastFocused.current;
    if (!host?.isConnected || !previous) return;
    const document = host.ownerDocument;
    if (
      owners.get(document) === host &&
      document.activeElement === document.body &&
      (!previous.isConnected || previous.matches(":disabled"))
    )
      fallback()?.focus({ preventScroll: true });
  };
  useLayoutEffect(recoverFocus);
  useLayoutEffect(() => {
    const host = root.current;
    if (host?.contains(host.ownerDocument.activeElement))
      owners.set(host.ownerDocument, host);
    return () => {
      if (host && owners.get(host.ownerDocument) === host)
        owners.delete(host.ownerDocument);
    };
  }, [root]);
  return {
    onFocusCapture(event: FocusEvent<HTMLElement>) {
      const host = root.current;
      if (host) {
        owners.set(host.ownerDocument, host);
        lastFocused.current = event.target;
      }
    },
    onBlurCapture(event: FocusEvent<HTMLElement>) {
      const host = root.current;
      // WebKit can drop focus after the commit when a control becomes disabled.
      if (
        !event.relatedTarget ||
        event.relatedTarget === host?.ownerDocument.body
      )
        queueMicrotask(recoverFocus);
      if (
        host &&
        event.relatedTarget &&
        event.relatedTarget !== host.ownerDocument.body &&
        !host.contains(event.relatedTarget as Node) &&
        owners.get(host.ownerDocument) === host
      ) {
        owners.delete(host.ownerDocument);
        lastFocused.current = null;
      }
    },
  };
}
