/*
 * design/index.ts — Design system barrel export
 *
 * Single import point:
 *   import { colors, materials, textStyles, radii, heights, spacing } from '@/design'
 */

export { colors } from './colors'
export type { ColorKey } from './colors'

export { materials } from './materials'
export type { MaterialKey } from './materials'

export { textStyles } from './typography'
export type { TextStyleKey } from './typography'

export {
  dimensionGrid,
  controlGeometry,
  radii,
  heights,
  widths,
  sizes,
  spacing,
  shadows,
  separators,
} from './spatial'

export {
  workspaceSpring,
  liftSpring,
  standardEase,
  fadeTransition,
  microTransition,
  menuTransition,
  menuInitialScale,
} from './motion'

