/** Framework-neutral classes; no Tailwind build is required. */
export const textStyles = {
  title: "ds-text-title",
  body: "ds-text-body",
  transcript: "ds-text-display",
  tab: "ds-text-tab",
  suggestion: "ds-text-suggestion",
  sidebarTitle: "ds-text-sidebar-title",
} as const;
export type TextStyleKey = keyof typeof textStyles;
