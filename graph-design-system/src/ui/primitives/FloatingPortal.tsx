import { motion, useIsPresent } from "motion/react";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { menuInitialScale, menuTransition, spacing } from "../design";
import { useSafeHoverBridge } from "../hooks/useSafeHoverBridge";
import { useUIRoot } from "./GlassRefraction";

export interface FloatingPortalProps {
  anchorEl: HTMLElement;
  position: "above" | "below" | "left" | "right";
  onClose: () => void;
  dismissOnHoverExit?: boolean;
  children: React.ReactNode;
}

/** Co-Student portal contract, with viewport collision handling and keyboard dismissal. */
export function FloatingPortal({
  anchorEl,
  position,
  onClose,
  dismissOnHoverExit = false,
  children,
}: FloatingPortalProps) {
  const root = useUIRoot();
  const present = useIsPresent();
  const menuRef = useRef<HTMLDivElement>(null);
  const [coords, setCoords] = useState({ left: 0, top: 0, ready: false });
  useLayoutEffect(() => {
    const update = () => {
      const anchor = anchorEl.getBoundingClientRect();
      const menu = menuRef.current?.getBoundingClientRect();
      if (!menu) return;
      const gap = spacing.sm;
      const viewport = window.visualViewport;
      const vw = viewport?.width ?? window.innerWidth;
      const vh = viewport?.height ?? window.innerHeight;
      const ox = viewport?.offsetLeft ?? 0;
      const oy = viewport?.offsetTop ?? 0;
      let left = anchor.left + (anchor.width - menu.width) / 2;
      let top =
        position === "above"
          ? anchor.top - menu.height - gap
          : anchor.bottom + gap;
      if (position === "right" || position === "left") {
        left =
          position === "right"
            ? anchor.right + gap
            : anchor.left - menu.width - gap;
        top = anchor.top + (anchor.height - menu.height) / 2;
        if (left + menu.width > vw + ox - gap)
          left = anchor.left - menu.width - gap;
        if (left < ox + gap) left = anchor.right + gap;
      } else if (top + menu.height > vh + oy - gap)
        top = anchor.top - menu.height - gap;
      else if (top < oy + gap) top = anchor.bottom + gap;
      setCoords({
        left: Math.max(ox + gap, Math.min(left, ox + vw - menu.width - gap)),
        top: Math.max(oy + gap, Math.min(top, oy + vh - menu.height - gap)),
        ready: true,
      });
    };
    update();
    const observer = new ResizeObserver(update);
    if (menuRef.current) observer.observe(menuRef.current);
    window.addEventListener("scroll", update, true);
    window.addEventListener("resize", update);
    window.visualViewport?.addEventListener("resize", update);
    return () => {
      observer.disconnect();
      window.removeEventListener("scroll", update, true);
      window.removeEventListener("resize", update);
      window.visualViewport?.removeEventListener("resize", update);
    };
  }, [anchorEl, position]);
  useEffect(() => {
    if (!present) return;
    const onPointer = (event: PointerEvent) => {
      if (
        !(event.target as Element).closest("[data-ds-popover]") &&
        !anchorEl.contains(event.target as Node)
      )
        onClose();
    };
    const onKey = (event: KeyboardEvent) => {
      const deepest = [
        ...(root?.() || document).querySelectorAll("[data-ds-popover]"),
      ].at(-1);
      if (deepest !== menuRef.current) return;
      if (
        event.key === "Escape" ||
        (event.key === "ArrowLeft" && position === "right")
      ) {
        event.preventDefault();
        event.stopPropagation();
        onClose();
        anchorEl.focus();
      }
    };
    document.addEventListener("pointerdown", onPointer);
    document.addEventListener("keydown", onKey);
    if (anchorEl.matches(":focus-visible"))
      menuRef.current
        ?.querySelector<HTMLElement>("button:not(:disabled)")
        ?.focus();
    return () => {
      document.removeEventListener("pointerdown", onPointer);
      document.removeEventListener("keydown", onKey);
    };
  }, [anchorEl, onClose, position, present]);
  useSafeHoverBridge(anchorEl, menuRef, onClose, dismissOnHoverExit);
  return createPortal(
    <div
      data-ds-popover
      ref={menuRef}
      style={{
        position: "fixed",
        pointerEvents: present ? undefined : "none",
        left: coords.left,
        top: coords.top,
        visibility: coords.ready ? "visible" : "hidden",
        zIndex: 9999,
        maxWidth: "calc(100vw - 16px)",
        maxHeight: "calc(100dvh - 16px)",
        overflow: "auto",
        padding: 4,
      }}
    >
      <motion.div
        initial={{ opacity: 0, scale: menuInitialScale }}
        animate={{ opacity: 1, scale: 1 }}
        exit={{ opacity: 0, scale: menuInitialScale }}
        transition={menuTransition}
      >
        {children}
      </motion.div>
    </div>,
    root?.() || document.body,
  );
}
