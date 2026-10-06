import geometry from "../../geometry/control-geometry.json";
/**
 * Spatial design tokens.
 *
 * Layout dimensions use a 4px base grid. 1px is reserved for hairlines and
 * 2px for borders or optical corrections; neither is a spacing step.
 */

export const dimensionGrid = {
  unit: 4,
  hairline: 1,
  optical: 2,
} as const;

export const heights = {
  /** Grabber thickness. */
  xs: 4,
  /** Icons and small elements. */
  sm: 20,
  /** Context-menu rows and compact items. */
  md: geometry.cell,
  /** Buttons and toolbar items. */
  lg: geometry.cell,
  /** Compact containers. */
  xl: 56,
  /** Input bar. */
  xxl: 56,
  /** Recording button and workspace chrome. */
  xxxl: 80,
} as const;

export const radii = {
  /** Subtle rounding. */
  xs: 4,
  /** Small inner corners. */
  sm: 8,
  /** Small pills and tags. */
  md: 12,
  /** Standard buttons, panels, and cards. */
  lg: 16,
  /** Large containers. */
  xl: 20,
  /** Perfect circle. */
  full: 9999,
} as const;

export const spacing = {
  /** Tight internal padding. */
  xs: 4,
  /** Icon-to-label and small component gaps. */
  sm: 8,
  /** Inter-item gap. */
  md: 12,
  /** Primary content padding. */
  lg: 20,
  /** Editor content gap. */
  xl: 24,
  /** Between chapter groups. */
  xxl: 40,
  /** Curriculum scroll inset. */
  xxxl: 52,
} as const;

export const widths = {
  /** Curriculum and chat side panels. */
  sidePanel: 288,
  /** Tab bar container. */
  tabBar: 200,
  /** Grabber handle. */
  grabber: 52,
} as const;

export const sizes = {
  /** Standard icon size. */
  icon: geometry.icon,
  /** Status dot. */
  dot: 8,
} as const;

export const shadows = {
  glass: "var(--glass-shadow)",
  elevated: "var(--glass-shadow)",
} as const;

export const separators = {
  divider: {
    borderColor: "var(--separator)",
    borderWidth: "1px",
    borderStyle: "solid" as const,
  },
  activeBorder: {
    borderColor: "var(--accent)",
    borderWidth: "0px 0px 0px 8px",
    borderStyle: "solid" as const,
  },
} as const;

/** Shared shell, cell and graph-node geometry. */
export { controlGeometry } from "../../geometry/controlGeometry";
