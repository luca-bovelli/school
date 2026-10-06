/** Semantic CSS references keep inline-colored Co-Student primitives themeable. */
export const colors = {
  primary: "var(--primary)",
  surface: "var(--surface)",
  white: "#ffffff",
  grey: "var(--muted)",
  accent: "var(--accent)",
  red: "var(--red)",
  green: "var(--green)",
  purple: "var(--purple)",
  gold: "var(--gold)",
} as const;
export type ColorKey = keyof typeof colors;
