/*
 * GlassContainer.tsx — the glass shell, and the cells inside it.
 *
 * The shape this actually is: one glass surface, holding groups, holding
 * cells. Nothing more.
 *
 * The previous version routed groups through marker components that rendered
 * a fragment and were then found again by a `displayName` check — after the
 * caller had already supplied the groups as data. That round trip cost two
 * extra elements per icon, made group detection break under minification, and
 * forced the container to mirror every cell's disabled state in a `disabledMap`
 * (which is the state loop that once turned the whole app white).
 *
 * Groups are data now. Dividers are rendered where the data says. The only
 * machinery left is hover-pill registration, which genuinely needs it: the
 * pill lives on the shell and slides between cells, so it has to measure them.
 */

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { materials, radii } from "../design";
import { GlassRefraction } from "./GlassRefraction";
import { HoverPill } from "./HoverPill";
import type { HoverState, ResolvablePillRadius } from "./hoverGeometry";

function resolveRadius(radius: ResolvablePillRadius) {
  if (typeof radius === "number") return `${radius}px`;
  return `${radius.topLeft}px ${radius.topRight}px ${radius.bottomRight}px ${radius.bottomLeft}px`;
}

interface GlassContextValue {
  hoverCell: (element: HTMLElement, radius: ResolvablePillRadius) => void;
  clearHover: () => void;
  setPressed: (pressed: boolean) => void;
  isPressing: () => boolean;
}

const GlassContext = createContext<GlassContextValue | null>(null);

export function useGlassContext() {
  const context = useContext(GlassContext);
  if (!context)
    throw new Error("useGlassContext must be used inside <GlassContainer>");
  return context;
}

/* ── GlassCell ──────────────────────────────────────────────── */

export interface GlassCellProps {
  children: ReactNode;
  className?: string;
  /** Radius the hover pill takes while over this cell. */
  pillRadius?: ResolvablePillRadius;
  disabled?: boolean;
  /** Persistent selected state, independent of hover. */
  active?: boolean;
  onClick?: () => void;
  onPointerDown?: (event: React.PointerEvent<HTMLElement>) => void;
  onPointerMove?: (event: React.PointerEvent<HTMLElement>) => void;
  onPointerCancel?: (event: React.PointerEvent<HTMLElement>) => void;
  onPointerUp?: (event: React.PointerEvent<HTMLElement>) => void;
  onKeyDown?: (event: React.KeyboardEvent<HTMLButtonElement>) => void;
  onMouseEnter?: () => void;
  label?: string;
  role?: string;
  ariaPressed?: boolean;
  ariaHasPopup?: "menu";
  ariaExpanded?: boolean;
  style?: React.CSSProperties;
  elementRef?: (element: HTMLButtonElement | null) => void;
}

/**
 * A cell is the button. It measures itself for the hover pill, carries its own
 * active fill through a pseudo-element, and reports its own press and disabled
 * state — none of which needs a wrapper element or a mirror of its state on
 * the container.
 */
export function GlassCell({
  children,
  className,
  pillRadius = 9999,
  disabled = false,
  active = false,
  onClick,
  onPointerDown,
  onPointerMove,
  onPointerCancel,
  onPointerUp,
  onKeyDown,
  onMouseEnter,
  label,
  role,
  ariaPressed,
  ariaHasPopup,
  ariaExpanded,
  style,
  elementRef,
}: GlassCellProps) {
  const { hoverCell, clearHover, setPressed, isPressing } = useGlassContext();
  const ownRef = useRef<HTMLButtonElement | null>(null);

  const setRef = useCallback(
    (element: HTMLButtonElement | null) => {
      ownRef.current = element;
      elementRef?.(element);
    },
    [elementRef],
  );

  return (
    <button
      ref={setRef}
      type="button"
      role={role}
      className={`glass-cell${active ? " glass-cell--active" : ""} ${className ?? ""}`}
      disabled={disabled}
      aria-label={label}
      title={label}
      aria-pressed={ariaPressed}
      aria-haspopup={ariaHasPopup}
      aria-expanded={ariaExpanded}
      style={style}
      onClick={() => {
        if (!disabled) onClick?.();
      }}
      onPointerUp={(event) => {
        setPressed(false);
        if (event.pointerType !== "mouse") clearHover();
        onPointerUp?.(event);
      }}
      onKeyDown={onKeyDown}
      onMouseEnter={() => {
        if (disabled) {
          clearHover();
          return;
        }
        if (ownRef.current) hoverCell(ownRef.current, pillRadius);
        onMouseEnter?.();
      }}
      onPointerDown={(event) => {
        if (!disabled) {
          if (ownRef.current) hoverCell(ownRef.current, pillRadius);
          setPressed(true);
          onPointerDown?.(event);
        }
      }}
      onPointerMove={onPointerMove}
      onPointerLeave={(event) => {
        // Moving to a sibling retains the measured highlight until that cell takes over.
        if (
          !isPressing() &&
          !(
            event.relatedTarget instanceof Node &&
            event.currentTarget
              .closest(".glass-surface")
              ?.contains(event.relatedTarget)
          )
        )
          clearHover();
      }}
      onPointerCancel={(event) => {
        setPressed(false);
        clearHover();
        onPointerCancel?.(event);
      }}
      onFocus={() => {
        if (!disabled && ownRef.current?.matches(":focus-visible"))
          hoverCell(ownRef.current, pillRadius);
      }}
      onBlur={() => {
        if (!isPressing()) clearHover();
      }}
    >
      {children}
    </button>
  );
}

/* ── GlassDivider ───────────────────────────────────────────── */

export function GlassDivider({
  direction = "row",
}: {
  direction?: "row" | "column";
}) {
  return (
    <span
      className={`glass-divider glass-divider--${direction}`}
      aria-hidden="true"
    />
  );
}

/* ── GlassContainer ─────────────────────────────────────────── */

export interface GlassContainerProps {
  direction?: "row" | "column";
  className?: string;
  children: ReactNode;
  tone?: "glass" | "accent" | "transparent";
  ariaLabel?: string;
  role?: string;
  /** Shell radius. A morphing shell overrides this per state. */
  borderRadius?: number | string;
  /** Extra content above the cells but below nothing — e.g. a scroll fade. */
  overlay?: ReactNode;
}

export function GlassContainer({
  direction = "row",
  className,
  children,
  tone = "glass",
  ariaLabel,
  role,
  borderRadius = radii.xl,
  overlay,
}: GlassContainerProps) {
  const [hoverState, setHoverState] = useState<HoverState | null>(null);
  const [isPressed, setIsPressed] = useState(false);
  const pressedRef = useRef(false);

  const surfaceRef = useRef<HTMLDivElement>(null);
  const hoveredCellRef = useRef<HTMLElement | null>(null);

  /*
   * Measured against the element the pill is positioned in, not against the
   * cell's `offsetParent`. Those are two different boxes — the content row is
   * positioned, so `offsetLeft` is relative to it, while the pill sits in the
   * surface — and the mismatch put every highlight one padding step up and to
   * the left of the thing it was highlighting.
   */
  const hoverCell = useCallback(
    (element: HTMLElement, radius: ResolvablePillRadius) => {
      const surface = surfaceRef.current;
      if (!surface) return;
      hoveredCellRef.current = element;
      const surfaceBox = surface.getBoundingClientRect();
      const cellBox = element.getBoundingClientRect();
      const scaleX = surfaceBox.width / surface.offsetWidth || 1;
      const scaleY = surfaceBox.height / surface.offsetHeight || 1;
      const inset = element.closest(".glass-surface--row") ? 6 : 2;
      setHoverState({
        left: (cellBox.left - surfaceBox.left) / scaleX + inset,
        top: (cellBox.top - surfaceBox.top) / scaleY + inset,
        width: cellBox.width / scaleX - inset * 2,
        height: cellBox.height / scaleY - inset * 2,
        borderRadius: resolveRadius(radius),
      });
    },
    [],
  );

  const clearHover = useCallback(() => {
    hoveredCellRef.current = null;
    setHoverState(null);
  }, []);
  // A graph command can disable the cell while the pointer stays still.
  // Clear the measured pill after that DOM update rather than mirroring cell state.
  useLayoutEffect(() => {
    const hovered = hoveredCellRef.current;
    if (hovered && (!hovered.isConnected || hovered.matches(":disabled")))
      clearHover();
  }, [children, clearHover]);
  const setPressed = useCallback((pressed: boolean) => {
    pressedRef.current = pressed;
    setIsPressed(pressed);
  }, []);
  const isPressing = useCallback(() => pressedRef.current, []);
  useEffect(() => {
    const release = (event: Event) => {
      if (!pressedRef.current) return;
      setPressed(false);
      if (
        event.type !== "pointerup" ||
        !surfaceRef.current?.contains(event.target as Node)
      )
        clearHover();
    };
    for (const name of ["pointerup", "pointercancel", "blur"])
      window.addEventListener(name, release);
    return () => {
      for (const name of ["pointerup", "pointercancel", "blur"])
        window.removeEventListener(name, release);
    };
  }, [setPressed, clearHover]);

  const context = useMemo<GlassContextValue>(
    () => ({ hoverCell, clearHover, setPressed, isPressing }),
    [hoverCell, clearHover, setPressed, isPressing],
  );

  const material =
    tone === "accent"
      ? "material-accent"
      : tone === "transparent"
        ? "material-transparent"
        : isPressed
          ? materials.glassActive
          : materials.glass;

  const radiusStyle =
    typeof borderRadius === "number" ? `${borderRadius}px` : borderRadius;

  return (
    <GlassContext.Provider value={context}>
      <div
        ref={surfaceRef}
        className={`glass-surface glass-surface--${direction} ${className ?? ""}`}
        role={role ?? (ariaLabel ? "group" : undefined)}
        aria-label={ariaLabel}
        onKeyDown={(event) => {
          if (
            role !== "menu" ||
            !["ArrowDown", "ArrowUp", "Home", "End"].includes(event.key)
          )
            return;
          event.preventDefault();
          const rows = Array.from(
            event.currentTarget.querySelectorAll<HTMLButtonElement>(
              '[role="menuitem"]:not(:disabled)',
            ),
          );
          if (!rows.length) return;
          const current = rows.indexOf(
            document.activeElement as HTMLButtonElement,
          );
          const next =
            event.key === "Home"
              ? 0
              : event.key === "End"
                ? rows.length - 1
                : (current +
                    (event.key === "ArrowDown" ? 1 : -1) +
                    rows.length) %
                  rows.length;
          rows[next]?.focus();
        }}
        onMouseLeave={() => {
          if (!pressedRef.current) clearHover();
        }}
        onPointerUp={() => setPressed(false)}
        data-pressed={isPressed || undefined}
        style={{ padding: 2 }}
      >
        <div
          className={`glass-surface__backdrop ${material}`}
          style={{
            inset: 0,
            borderRadius: radiusStyle,
          }}
        >
          {tone === "glass" && <GlassRefraction />}
        </div>
        <HoverPill hoverState={hoverState} active />
        {children}
        {overlay}
      </div>
    </GlassContext.Provider>
  );
}
