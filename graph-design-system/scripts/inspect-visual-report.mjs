import fs from "node:fs/promises";
import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), ".."),
  require = createRequire(
    path.join(
      process.env.GRAPH_DS_BROWSER_MODULE_ROOT ||
        path.join(root, "node_modules"),
      "../package.json",
    ),
  );
const { chromium } = require("playwright"),
  directory = path.join(root, "preview/qa/visual-audit"),
  browser = await chromium.launch({ headless: true }),
  page = await browser.newPage({ viewport: { width: 1440, height: 1200 } });
const entries = [];
try {
  for (const engine of ["Chromium", "WebKit"]) {
    const html = await fs.readFile(path.join(directory, "index.html"), "utf8");
    const report = JSON.parse(
      html.match(
        /<script type="application\/json" id="data">([\s\S]*?)<\/script>/,
      )[1],
    ).reports.find((r) => r.engine === engine);
    for (let i = 0; i < report.frames.length; i += 8) {
      await page.goto(
        "http://127.0.0.1:4178/qa/visual-audit/index.html?compact=1&engine=" +
          engine +
          "&offset=" +
          i +
          "&limit=8",
      );
      await page.waitForSelector(".card");
      await page.evaluate(() =>
        Promise.all([...document.images].map((i) => i.decode())),
      );
      const file =
        "contact-" +
        engine.toLowerCase() +
        "-" +
        String(i / 8 + 1).padStart(2, "0") +
        ".png";
      await page.locator("#gallery").screenshot({
        path: path.join(directory, file),
        animations: "disabled",
      });
      entries.push({
        file,
        engine,
        frames: report.frames.slice(i, i + 8).map((f) => f.file),
      });
      console.log(file);
    }
  }
} finally {
  await browser.close();
}
await fs.writeFile(
  path.join(directory, "contact-sheets.json"),
  JSON.stringify(entries, null, 2),
);
