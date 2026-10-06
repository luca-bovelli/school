import fs from "node:fs/promises";
import path from "node:path";
import crypto from "node:crypto";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const directory = path.join(root, "preview/qa/visual-audit");
const hash = (value) => crypto.createHash("sha256").update(value).digest("hex");
const summary = JSON.parse(
  await fs.readFile(path.join(directory, "summary.json"), "utf8"),
);
const current = hash(await fs.readFile(path.join(root, "preview/index.html")));
if (summary.buildSHA256 !== current || summary.failed.length)
  throw Error("Screenshot summary is stale or failing");
for (const file of [
  "graph-notebook-dark.html",
  "preview/graph-notebook-dark.html",
]) {
  if (hash(await fs.readFile(path.join(root, file))) !== current)
    throw Error("Notebook copies differ: " + file);
}
const counts = {};
for (const file of [
  "model-results.json",
  "cross-browser-results.json",
  "results.json",
]) {
  const records = JSON.parse(
    await fs.readFile(path.join(root, "preview/qa", file), "utf8"),
  );
  if (records.some((record) => !record.pass))
    throw Error("Failed check in " + file);
  counts[file] = records.length;
}
const core = await fs.readFile(
  path.join(root, "src/graph/runtime/graph-core.js"),
  "utf8",
);
const extracted = core.slice(0, core.indexOf("export {")).trim();
const original = await fs.readFile(
  path.join(root, "reference/graph-original.html"),
  "utf8",
);
const originalCore = original
  .slice(
    original.indexOf("/* 1. Geometry."),
    original.indexOf("/* 5. Application state"),
  )
  .trim();
if (
  extracted !== originalCore ||
  hash(extracted) !==
    "f7158a98e2bd6286d6762ca281002f1199527e38a67c4e3c472103bbedd09460"
)
  throw Error("Original core changed");
const reports = await Promise.all(
  ["chromium", "webkit"].map(async (engine) =>
    JSON.parse(
      await fs.readFile(
        path.join(directory, engine + "-manifest.json"),
        "utf8",
      ),
    ),
  ),
);
for (const report of reports) {
  if (
    report.buildSHA256 !== current ||
    report.errors.length ||
    report.checks.some((c) => !c.pass)
  )
    throw Error("Invalid manifest: " + report.engine);
  for (const frame of report.frames)
    await fs.access(path.join(directory, frame.file));
}
const refined = JSON.parse(
  await fs.readFile(
    path.join(root, "preview/qa/refinements/manifest.json"),
    "utf8",
  ),
);
if (
  refined.buildSHA256 !== current ||
  refined.errors.length ||
  refined.checks.some((c) => !c.pass)
)
  throw Error("Refinement evidence is stale or failing");
for (const frame of refined.frames)
  await fs.access(path.join(root, "preview/qa/refinements", frame.file));
const contacts = JSON.parse(
  await fs.readFile(path.join(directory, "contact-sheets.json"), "utf8"),
);
if (new Set(contacts.flatMap((c) => c.frames)).size !== summary.frames)
  throw Error("Contact sheets omit captures");
const require = createRequire(
  path.join(
    process.env.GRAPH_DS_BROWSER_MODULE_ROOT || path.join(root, "node_modules"),
    "../package.json",
  ),
);
const { chromium } = require("playwright");
const browser = await chromium.launch({ headless: true });
const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
const errors = [];
page.on("pageerror", (error) => errors.push(error.message));
try {
  await page.goto("http://127.0.0.1:4178/qa/visual-audit/index.html");
  await page.waitForSelector(".card");
  if ((await page.locator(".card").count()) !== summary.frames)
    throw Error("Gallery omitted frames");
  await page.evaluate(() =>
    Promise.all([...document.images].map((image) => image.decode())),
  );
  await page.locator("#engine").selectOption("WebKit");
  await page.locator("#viewport").selectOption("390x844");
  await page.locator("#category").selectOption("Toolbar");
  const expected = reports
    .find((r) => r.engine === "WebKit")
    .frames.filter(
      (f) =>
        f.viewport.width === 390 &&
        f.viewport.height === 844 &&
        (f.state === "default" || f.state.startsWith("toolbar-")),
    ).length;
  if ((await page.locator(".card").count()) !== expected)
    throw Error("Gallery filters failed");
  await page.locator("#crop").selectOption("full");
  await page.locator(".card details").first().locator("summary").click();
  if (
    !(await page.locator(".card details").first().getAttribute("open")) &&
    !(await page
      .locator(".card details")
      .first()
      .evaluate((el) => el.open))
  )
    throw Error("Recorded state cannot expand");
  await page.locator("#engine").selectOption("All");
  await page.locator("#viewport").selectOption("All");
  await page.locator("#category").selectOption("All");
  await page.locator("#crop").selectOption("focus");
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.screenshot({ path: path.join(directory, "report-overview.png") });
  if (errors.length) throw Error(errors.join("\n"));
} finally {
  await browser.close();
}
const result = {
  buildSHA256: current,
  screenshots: summary.frames,
  checks: Object.values(counts).reduce((a, b) => a + b, summary.checks),
  counts,
  screenshotChecks: summary.checks,
  contactSheets: contacts.length,
  report:
    "All captures decode; browser/viewport/category filters and recorded state work.",
  sourceIntegrity: "Original core preserved.",
  limits:
    "Physical iPhone Safari and native iOS visual equivalence are unverified.",
};
await fs.writeFile(
  path.join(directory, "delivery-validation.json"),
  JSON.stringify(result, null, 2),
);
console.log(JSON.stringify(result));
