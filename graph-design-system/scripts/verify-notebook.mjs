import fs from "node:fs/promises";
import { runBrowser } from "./browser-flows.mjs";
const results = await runBrowser("Chromium");
await fs.writeFile(
  new URL("../preview/qa/notebook-results.json", import.meta.url),
  JSON.stringify(results, null, 2),
);
if (results.some((r) => !r.pass)) process.exitCode = 1;
