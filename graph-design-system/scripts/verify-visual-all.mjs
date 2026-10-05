import { spawn } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";
const scripts = path.dirname(fileURLToPath(import.meta.url));
for (const [file, args] of [
  ["verify-refinements.mjs", []],
  ["verify-visual.mjs", ["Chromium"]],
  ["verify-visual.mjs", ["WebKit"]],
  ["build-visual-report.mjs", []],
]) {
  const code = await new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [path.join(scripts, file), ...args], {
      stdio: "inherit",
      windowsHide: true,
    });
    child.on("error", reject);
    child.on("exit", resolve);
  });
  if (code) process.exit(code);
}
