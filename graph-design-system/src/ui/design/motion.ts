/**
 * One motion language for the whole app.
 *
 * workspaceSpring — critically damped geometry spring for workspace state
 * changes (panel slides, sheet presentation). Geometry that belongs to the
 * same transition must use this exact spring.
 *
 * Rest thresholds are deliberately tiny: a spring declares itself finished
 * when it is within `restDelta` of the target AND slower than `restSpeed`,
 * then snaps to the end value. With coarse thresholds (0.25 / 8) any
 * opacity or scale animation whose full range is smaller than the
 * threshold never plays at all.
 */
export const workspaceSpring = {
  type: "spring",
  stiffness: 560,
  damping: 44,
  mass: 0.85,
  restDelta: 0.01,
  restSpeed: 2,
} as const;

/**
 * Snappier spring for small elements that lift, pop, or settle:
 * drag ghosts, menus, pills.
 */
export const liftSpring = {
  type: "spring",
  stiffness: 520,
  damping: 34,
  restDelta: 0.01,
  restSpeed: 2,
} as const;

/** Standard easing for tweened UI transitions (matches the CSS `ease-out` family). */
export const standardEase = [0.32, 0.72, 0, 1] as const;

/** Opacity/scale entrances and exits (fades, crossfades). */
export const fadeTransition = {
  type: "tween",
  duration: 0.16,
  ease: standardEase,
} as const;

/** Quick micro-transitions: icon swaps, label changes, disabled states. */
export const microTransition = {
  type: "tween",
  duration: 0.12,
  ease: standardEase,
} as const;

/** Floating surfaces (menus, dropdowns, popovers) scaling in from their anchor. */
export const menuTransition = {
  type: "tween",
  duration: 0.14,
  ease: standardEase,
} as const;

/** Initial scale for floating surfaces before they settle at 1. */
export const menuInitialScale = 0.94;
