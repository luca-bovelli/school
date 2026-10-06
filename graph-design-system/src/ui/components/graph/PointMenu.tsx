import { motion, useIsPresent } from "motion/react";
import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { Geometry as G } from "../../../graph/runtime/graph-core.js";
import type { Point } from "../../../graph/types";

export function PointMenu({
  point,
  children,
  above = false,
  onClose,
}: {
  point: Point;
  children: ReactNode;
  above?: boolean;
  onClose: () => void;
}) {
  const present = useIsPresent();
  const ref = useRef<HTMLDivElement>(null),
    [coords, setCoords] = useState(point);
  useLayoutEffect(() => {
    const width = ref.current!.offsetWidth,
      height = ref.current!.offsetHeight;
    setCoords([
      G.clamp(point[0], 12, innerWidth - width - 12),
      G.clamp(
        above ? point[1] - height - 10 : point[1],
        12,
        innerHeight - height - 12,
      ),
    ]);
    ref.current
      ?.querySelector<HTMLButtonElement>("[role=menuitem]:not(:disabled)")
      ?.focus();
  }, [point, above]);
  useEffect(() => {
    if (!present) return;
    const close = (e: PointerEvent) => {
      if (
        !ref.current?.contains(e.target as Node) &&
        !(e.target as Element).closest("[data-ds-popover]")
      )
        onClose();
    };
    const escape = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        if (document.querySelector("[data-ds-popover]")) return;
        e.preventDefault();
        e.stopPropagation();
        onClose();
      }
    };
    document.addEventListener("pointerdown", close);
    document.addEventListener("keydown", escape);
    return () => {
      document.removeEventListener("pointerdown", close);
      document.removeEventListener("keydown", escape);
    };
  }, [onClose, present]);
  return (
    <motion.div
      className="notebook-menu"
      ref={ref}
      style={{
        left: coords[0],
        top: coords[1],
        pointerEvents: present ? undefined : "none",
      }}
      initial={{ opacity: 0, y: -6 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: -3 }}
      transition={{ duration: 0.18 }}
    >
      {children}
    </motion.div>
  );
}
