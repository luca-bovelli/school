/**
 * Approved glass-lab preset. Geometry is supplied by CSS; only lighting brightness is a runtime override.
 * Roughness is the standard deviation of each independent tangent-space micro-slope.
 */
export const GLASS_PRESET = Object.freeze({
  shapeN: 2,
  capFlatness: 0.8,
  lightingZScale: 0.04,
  indexOfRefraction: 1.46,
  surfaceRoughness: 0.01,
  backgroundGap: 0,
  rimGain: 0.14,
  lightingBrightness: 1,
  // Dark coating derived from the observed black/white endpoints; Apple regular glass is adaptive.
  overlayOpacity: 0.42,
  overlayColour: Object.freeze([76 / 255, 76 / 255, 76 / 255] as const),
  transmissionTint: Object.freeze([0.88, 0.89, 0.91] as const),
});
