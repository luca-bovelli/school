/*
 * design/index.ts — Design system barrel export
 *
 * Single import point:
 *   import { colors, materials, textStyles, radii, heights, spacing } from '@/design'
 */

export { colors } from "./colors";
export type { ColorKey } from "./colors";

export { materials } from "./materials";
export type { MaterialKey } from "./materials";

export { textStyles } from "./typography";
export type { TextStyleKey } from "./typography";

export {
  controlGeometry,
  dimensionGrid,
  heights,
  radii,
  separators,
  shadows,
  sizes,
  spacing,
  widths,
} from "./spatial";

export {
  fadeTransition,
  liftSpring,
  menuInitialScale,
  menuTransition,
  microTransition,
  standardEase,
  workspaceSpring,
} from "./motion";
