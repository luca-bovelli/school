import { spawn } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";
const directory = path.dirname(fileURLToPath(import.meta.url));
for (const script of [
  "typecheck.mjs",
  "verify-architecture.mjs",
  "verify-session.mjs",
  ["verify-rich-text.mjs", "chromium"],
  ["verify-rich-text.mjs", "webkit"],
  "verify-model.mjs",
  "verify-document.mjs",
  "verify-history.mjs",
  "verify-rectangle-contact.mjs",
  "verify-shared-rendering.mjs",
  ["verify-library.mjs", "chromium"],
  ["verify-library.mjs", "webkit"],
  "verify-notebook.mjs",
  "verify-webkit.mjs",
  ["verify-overlays.mjs", "chromium"],
  ["verify-overlays.mjs", "webkit"],
  ["verify-safari-regressions.mjs", "chromium"],
  ["verify-safari-regressions.mjs", "webkit"],
  ["verify-context-recovery.mjs", "chromium"],
  ["verify-context-recovery.mjs", "webkit"],
]) {
  const exitCode = await new Promise((resolve, reject) => {
    const [name, ...args] = Array.isArray(script) ? script : [script];
    const child = spawn(
      process.execPath,
      [path.join(directory, name), ...args],
      {
        env: process.env,
        stdio: "inherit",
        windowsHide: true,
      },
    );
    child.on("error", reject);
    child.on("exit", resolve);
  });
  if (exitCode) {
    process.exitCode = exitCode;
    break;
  }
}
