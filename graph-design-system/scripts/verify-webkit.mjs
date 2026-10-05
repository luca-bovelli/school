import fs from "node:fs/promises";
import { runBrowser } from "./browser-flows.mjs";
const results = await runBrowser("WebKit");
const chromium = JSON.parse(
  await fs.readFile(
    new URL("../preview/qa/notebook-results.json", import.meta.url),
    "utf8",
  ),
);
await fs.writeFile(
  new URL("../preview/qa/cross-browser-results.json", import.meta.url),
  JSON.stringify([...chromium, ...results], null, 2),
);
if (results.some((r) => !r.pass)) process.exitCode = 1;
