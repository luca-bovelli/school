import type { ClipboardPort } from "../../graph/ports";
/** Browser globals are accessed only when an actual clipboard command runs. */
export const browserClipboard: ClipboardPort = {
  readText: () => navigator.clipboard.readText(),
  writeText: (text) => navigator.clipboard.writeText(text),
};
