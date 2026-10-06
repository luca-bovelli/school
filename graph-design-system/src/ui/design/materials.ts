/**
 * Named CSS material classes. Their visual definitions live in index.css;
 * this object keeps component code semantic and type-safe.
 */
export const materials = {
  surface: "material-surface",
  behind: "material-behind",
  glass: "material-glass",
  glassActive: "material-glass-active",
  panel: "material-panel",
  input: "material-input",
  overlay: "material-overlay",
} as const;

export type MaterialKey = keyof typeof materials;
