import { Check, X } from "lucide-react";
import {
  createContext,
  useCallback,
  useContext,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import type { ModalSurface } from "../../rendering/glass/GlassBackdrop";
import { GlassButton } from "./GlassButton";
import { GlassRefraction } from "./GlassRefraction";
type Point = [number, number];

export const SheetPresenceContext = createContext<(visible: boolean) => void>(
  () => {},
);

export function Sheet({
  title,
  children,
  onClose,
  editor = false,
}: {
  title: string;
  children: ReactNode;
  onClose: () => void;
  editor?: boolean;
}) {
  const setPresence = useContext(SheetPresenceContext);
  const ref = useRef<HTMLDialogElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const start = useRef<Point | null>(null);
  const closeAction = useRef(onClose);
  closeAction.current = onClose;
  const closingRef = useRef(false);
  const [closing, setClosing] = useState(false);
  const closeTimer = useRef<ReturnType<typeof setTimeout> | undefined>(
    undefined,
  );
  const finishClose = useCallback(() => {
    if (!closingRef.current) return;
    closingRef.current = false;
    clearTimeout(closeTimer.current);
    closeAction.current();
  }, []);
  const close = useCallback(() => {
    if (closingRef.current) return;
    closingRef.current = true;
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) {
      finishClose();
      return;
    }
    setClosing(true);
    // Also complete when a browser suppresses animation events (e.g. a hidden tab).
    closeTimer.current = setTimeout(finishClose, 400);
  }, [finishClose]);
  useLayoutEffect(() => {
    const dialog = ref.current;
    setPresence(true);
    dialog?.showModal();
    (dialog?.querySelector<HTMLElement>("[data-autofocus]") || dialog)?.focus({
      preventScroll: true,
    });
    return () => {
      clearTimeout(closeTimer.current);
      dialog?.close();
      setPresence(false);
    };
  }, [setPresence]);
  const surface = useCallback((): ModalSurface | null => {
    const host = ref.current,
      element = panel.current;
    if (!host || !element) return null;
    const rectangle = element.getBoundingClientRect(),
      fieldRectangle = host.getBoundingClientRect();
    const mobile = matchMedia("(max-width: 700px)").matches;
    const offset = mobile
      ? rectangle.y - fieldRectangle.y
      : rectangle.x - fieldRectangle.x;
    const extent =
      (mobile ? rectangle.height : rectangle.width) + (mobile ? 0 : 24);
    const probe =
      host.querySelector<HTMLElement>(".sheet-surface__fill") || host;
    const rgb = getComputedStyle(probe)
      .backgroundColor.match(/[\d.]+/g)
      ?.slice(0, 3)
      .map(Number) || [28, 28, 30];
    return {
      rectangle,
      fieldRectangle,
      progress: Math.max(0, Math.min(1, 1 - offset / extent)),
      axis: mobile ? "y" : "x",
      radius: parseFloat(getComputedStyle(host).borderTopLeftRadius) || 0,
      bottomSquare: mobile,
      colour: rgb as [number, number, number],
    };
  }, []);
  const resetDrag = () => {
    start.current = null;
    if (panel.current) {
      panel.current.style.transform = "";
      panel.current.removeAttribute("data-dragging");
    }
  };
  return (
    <dialog
      ref={ref}
      className={"ds-sheet" + (editor ? " editor-sheet" : "")}
      aria-label={title}
      tabIndex={-1}
      data-squircle-container="true"
      onContextMenu={(e) => e.preventDefault()}
      onCancel={(e) => {
        e.preventDefault();
        close();
      }}
      onClick={(e) => {
        if (e.target !== e.currentTarget) return;
        const r = panel.current!.getBoundingClientRect();
        if (
          e.clientX < r.left ||
          e.clientX > r.right ||
          e.clientY < r.top ||
          e.clientY > r.bottom
        )
          close();
      }}
    >
      {/* This viewport canvas never participates in the panel's slide or drag. */}
      <GlassRefraction kind="modal" surface={surface} />
      <div
        ref={panel}
        className="sheet-panel"
        data-closing={closing || undefined}
        onAnimationEnd={(e) => {
          if (e.target === e.currentTarget && closing) finishClose();
        }}
      >
        <div className="sheet-surface" aria-hidden="true">
          <div className="sheet-surface__fill" />
        </div>
        <div
          className="sheet-header"
          onPointerDown={(e) => {
            if (
              closingRef.current ||
              e.button !== 0 ||
              !matchMedia("(max-width: 700px)").matches ||
              (e.target as Element).closest("button,input,a,textarea,select")
            )
              return;
            e.preventDefault();
            start.current = [e.clientX, e.clientY];
            e.currentTarget.setPointerCapture(e.pointerId);
          }}
          onPointerMove={(e) => {
            if (!start.current || !panel.current) return;
            const dy = Math.max(0, e.clientY - start.current[1]);
            if (dy > 4) {
              panel.current.dataset.dragging = "true";
              panel.current.style.transform = "translateY(" + dy + "px)";
            }
          }}
          onPointerCancel={resetDrag}
          onPointerUp={(e) => {
            if (!start.current) return;
            const dy = Math.max(0, e.clientY - start.current[1]);
            if (e.currentTarget.hasPointerCapture(e.pointerId))
              e.currentTarget.releasePointerCapture(e.pointerId);
            if (dy > 80) {
              panel.current?.style.setProperty(
                "--sheet-drag-offset",
                dy + "px",
              );
              resetDrag();
              close();
            } else resetDrag();
          }}
        >
          <div className="sheet-grabber" aria-hidden="true">
            <span />
          </div>
          <span>{title}</span>
          <GlassButton
            icon={editor ? Check : X}
            label={editor ? "Done" : "Close"}
            size={44}
            className={editor ? "done-control" : ""}
            onClick={close}
          />
        </div>
        <div className="sheet-content">{children}</div>
      </div>
    </dialog>
  );
}
