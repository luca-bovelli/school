import { CornerDownLeft, Delete } from "lucide-react";
export function Shortcut({ text }: { text: string }) {
  const apple = /Mac|iPhone|iPad/.test(navigator.platform);
  const label = text
    .replaceAll("Ctrl / ⌘", apple ? "⌘" : "Ctrl")
    .replaceAll("⌘", apple ? "⌘" : "Ctrl");
  const parts = label.split(/(↵|⌫|Enter|Backspace|Delete)/g);
  return (
    <kbd aria-label={label.replace("↵", "Enter").replace("⌫", "Backspace")}>
      {parts.map((part, i) =>
        /^(↵|Enter)$/.test(part) ? (
          <CornerDownLeft
            key={i}
            className="shortcut-icon"
            aria-hidden="true"
          />
        ) : /^(⌫|Backspace|Delete)$/.test(part) ? (
          <Delete key={i} className="shortcut-icon" aria-hidden="true" />
        ) : (
          <span key={i}>{part}</span>
        ),
      )}
    </kbd>
  );
}
export const shortcut = (text: string) => <Shortcut text={text} />;
