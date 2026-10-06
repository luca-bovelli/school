import { useRef } from "react";
import type { HoverState } from "./hoverGeometry";

export interface HoverPillProps {
  hoverState: HoverState | null;
  className?: string;
  style?: React.CSSProperties;
  active?: boolean;
}

/** Measured inset highlight. Native transitions share the same feedback in WebKit and Chromium. */
export function HoverPill({
  hoverState,
  className,
  style,
  active = true,
}: HoverPillProps) {
  // Keep the same element and last geometry while fading out. Crossing the gap
  // between cells must not destroy the previous position and restart the slide.
  const last = useRef<HoverState | null>(null);
  if (hoverState) last.current = hoverState;
  const geometry = hoverState || last.current;
  if (!geometry) return null;
  return (
    <div
      className={["glass-hover-pill", className].filter(Boolean).join(" ")}
      style={{
        position: "absolute",
        pointerEvents: "none",
        zIndex: 1,
        backgroundColor: "var(--hover-fill)",
        left: geometry.left,
        top: geometry.top,
        width: geometry.width,
        height: geometry.height,
        borderRadius: geometry.borderRadius,
        opacity: active && hoverState ? 1 : 0,
        transition:
          "left 100ms ease-out, top 100ms ease-out, width 100ms ease-out, height 100ms ease-out, border-radius 100ms ease-out, opacity 80ms ease-out",
        ...style,
      }}
    />
  );
}
