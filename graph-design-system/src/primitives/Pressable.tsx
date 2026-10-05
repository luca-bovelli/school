import {
  useState,
  useRef,
  useEffect,
  type CSSProperties,
  type ReactNode,
} from "react";
import { motion, type MotionValue } from "motion/react";
import { GlassRefraction } from "./GlassRefraction";
import { materials, radii, spacing } from "../design";

export interface PressableProps {
  children: ReactNode;
  className?: string;
  direction?: "row" | "column";
  borderRadius?: string | number;
  disabled?: boolean;
  onClick?: () => void;
  onPressChange?: (isPressed: boolean) => void;
  /** Inner padding. Default: 6px */
  padding?: string | number;
  /** Alignment. Default: center for row, stretch for column */
  alignItems?: "center" | "stretch" | "start" | "end" | "baseline";
  /** Overlay elements inside the shell; they scale with the whole control. */
  overlay?: ReactNode;
  onMouseLeave?: () => void;
  tone?: "glass" | "accent" | "transparent";
  backdropStyle?: CSSProperties;
  /** Live scale for the backdrop (e.g. audio-reactive breathing). */
  backdropScale?: MotionValue<number>;
  ariaLabel?: string;
  /** ARIA role for the non-interactive form, e.g. `menu`. */
  role?: string;
}

export function Pressable({
  children,
  className,
  direction = "row",
  borderRadius = radii.xl,
  disabled = false,
  onClick,
  onPressChange,
  padding = 6,
  alignItems,
  overlay,
  onMouseLeave,
  tone = "glass",
  backdropStyle,
  backdropScale,
  ariaLabel,
  role,
}: PressableProps) {
  const [isPressed, setIsPressed] = useState(false);
  const pressedRef = useRef(false);

  const handlePressStart = () => {
    if (disabled) return;
    pressedRef.current = true;
    setIsPressed(true);
    onPressChange?.(true);
  };

  const handlePressEnd = () => {
    pressedRef.current = false;
    setIsPressed(false);
    onPressChange?.(false);
  };

  useEffect(() => {
    const release = () => {
      if (pressedRef.current) handlePressEnd();
    };
    for (const name of ["pointerup", "pointercancel", "blur"])
      window.addEventListener(name, release);
    return () => {
      for (const name of ["pointerup", "pointercancel", "blur"])
        window.removeEventListener(name, release);
    };
  });
  const rStyle =
    typeof borderRadius === "number" ? `${borderRadius}px` : borderRadius;
  const paddingStyle = typeof padding === "number" ? `${padding}px` : padding;
  const align = alignItems ?? (direction === "row" ? "center" : "stretch");

  /*
   * A Pressable is only a control when it has its own click handler. Without
   * one it is a glass shell around children that own their interactions
   * (GlassButton's cells), and a `role="button"` there would put an unusable
   * stop in the tab order and nest interactive content inside a button.
   */
  const Root = onClick ? "button" : "div";

  return (
    <Root
      className={`pressable ${className ?? ""}`}
      {...(onClick
        ? { type: "button" as const, disabled, "aria-label": ariaLabel }
        : {
            role: role ?? (ariaLabel ? "group" : undefined),
            "aria-label": ariaLabel,
          })}
      onClick={() => {
        if (!disabled) onClick?.();
      }}
      onMouseLeave={() => {
        if (!pressedRef.current) onMouseLeave?.();
      }}
      onPointerDown={handlePressStart}
      onPointerUp={handlePressEnd}
      onPointerCancel={handlePressEnd}

      data-pressed={isPressed || undefined}
    >
      {/* The whole control handles press; the backplate can also use backdropScale. */}
      <motion.div
        className={`pressable__backdrop ${
          tone === "accent"
            ? "material-accent"
            : tone === "transparent"
              ? "material-transparent"
              : isPressed
                ? materials.glassActive
                : materials.glass
        }`}
        style={{
          inset: 0,
          borderRadius: rStyle,

          ...backdropStyle,
          scale: backdropScale,
        }}
      >
        {tone !== "transparent" && tone !== "accent" && <GlassRefraction />}
      </motion.div>

      {/* Content — scales on press */}
      <motion.div
        className="pressable__content"
        style={{
          flexDirection: direction,
          padding: paddingStyle,
          alignItems: align,
        }}
      >
        {children}
      </motion.div>

      {/* Overlays (e.g. morphing pills) */}
      {overlay}
    </Root>
  );
}
