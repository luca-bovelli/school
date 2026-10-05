/*
 * GlassMorph.tsx — one standard transition for glass containers.
 *
 * The shell owns size, position and corner radius and animates them. The
 * content is absolutely positioned so it never reflows while the shell moves,
 * and crossfades between states. That separation is the whole idea: a shape
 * that morphs and content that swaps, rather than both fighting each other.
 *
 * This animates size, which §7 forbids for the *workspace*. The distinction is
 * real: a rail resizing reflows the entire app every frame, while a control
 * this size is composited. See `docs/design/principles.md` §7.
 */

import { AnimatePresence, motion } from "motion/react";
import type { ReactNode } from "react";
import { materials, radii, workspaceSpring } from "../design";
import { GlassRefraction } from "./GlassRefraction";

export interface GlassMorphState {
  /** Distinguishes states. A change here runs the transition. */
  key: string;
  width: number;
  height: number;
  borderRadius?: number;
  content: ReactNode;
}

export interface GlassMorphProps {
  state: GlassMorphState;
  className?: string;
  tone?: "glass" | "transparent";
  ariaLabel?: string;
}

export function GlassMorph({
  state,
  className,
  tone = "glass",
  ariaLabel,
}: GlassMorphProps) {
  const { key, width, height, borderRadius = radii.xl, content } = state;

  return (
    <motion.div
      className={`glass-morph ${className ?? ""}`}
      role={ariaLabel ? "group" : undefined}
      aria-label={ariaLabel}
      animate={{ width, height, borderRadius }}
      transition={workspaceSpring}
      style={{ width, height, borderRadius }}
    >
      <motion.div
        className={`glass-morph__backdrop ${
          tone === "transparent" ? "material-transparent" : materials.glass
        }`}
        animate={{ borderRadius }}
        transition={workspaceSpring}
      >
        {tone !== "transparent" && <GlassRefraction />}
      </motion.div>
      {/*
       * Absolutely positioned and centred, so the outgoing and incoming
       * content occupy the same place and neither is laid out by the shell
       * mid-morph. Crossfade only — the shape is already doing the movement.
       */}
      <AnimatePresence initial={false} mode="popLayout">
        <motion.div
          key={key}
          className="glass-morph__content"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.14, ease: "easeOut" }}
        >
          {content}
        </motion.div>
      </AnimatePresence>
    </motion.div>
  );
}
