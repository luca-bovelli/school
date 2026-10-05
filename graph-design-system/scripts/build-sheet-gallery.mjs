import fs from "node:fs/promises";
import path from "node:path";
import crypto from "node:crypto";
import { fileURLToPath } from "node:url";
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), ".."),
  folder = path.join(root, "preview/qa/sheet-interactions");
const build = crypto
  .createHash("sha256")
  .update(await fs.readFile(path.join(root, "preview/index.html")))
  .digest("hex");
const escape = (s) =>
  String(s)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
const inputs = ["chromium-report.json", "webkit-report.json"];
let sections = "";
for (const file of inputs) {
  const report = JSON.parse(await fs.readFile(path.join(folder, file), "utf8"));
  if (report.build !== build)
    throw Error(file + " belongs to a different build");
  const good = report.checks.filter((c) => c.pass).length,
    bad = report.checks.length - good;
  let figures = "";
  for (const name of report.screenshots) {
    await fs.access(path.join(folder, name));
    const label = name
      .replace(/^(chromium|webkit)-/, "")
      .replace(/\.png$/, "")
      .replaceAll("-", " ");
    figures +=
      '<figure><a href="' +
      escape(name) +
      '"><img loading="lazy" src="' +
      escape(name) +
      '" alt="' +
      escape(label) +
      '"></a><figcaption>' +
      escape(label) +
      "</figcaption></figure>";
  }
  const mode = report.mode || "full optical material";
  const errors = report.errors?.length
    ? '<p class="limit">' + escape(report.errors[0].split("\n")[0]) + "</p>"
    : "";
  sections +=
    "<section><h2>" +
    escape(report.engine) +
    " · " +
    escape(mode) +
    "</h2><p>" +
    good +
    " / " +
    report.checks.length +
    " checks passed" +
    (bad ? " · " + bad + " failed" : "") +
    ' · <a href="' +
    file +
    '">machine-readable results</a></p>' +
    errors +
    (figures
      ? '<div class="grid">' + figures + "</div>"
      : "<p>No completed screenshots from this run. The optical WebKit audit could not finish because this Windows host repeatedly lost its graphics context during shader startup; its native pointer and focus checks are shown separately in the CSS fallback.</p>") +
    "</section>";
}
const html =
  '<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Sheets and selection · Screenshot audit</title><style>body{margin:0;background:#000;color:#eee;font:15px/1.5 system-ui}main{max-width:1400px;margin:auto;padding:32px}h1{font-size:28px}h2{font-size:20px}section{margin-top:44px}a{color:#80b9ff}.grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(280px,1fr));gap:20px}figure{margin:0;padding:12px;background:#151515;border-radius:20px}img{width:100%;height:300px;object-fit:contain;background:#000}figcaption{margin-top:10px;color:#bbb;text-transform:capitalize}.limit{color:#f2c17b}code{overflow-wrap:anywhere}</style><main><h1>Sheets and selection</h1><p>Current editor: <a href="/?revision=sheet-interactions">open graph notebook</a>. Click any screenshot to inspect the original pixels.</p><p>Build <code>' +
  build +
  "</code>. Desktop 1024 × 800; phone viewport 390 × 664 at 3× pixel density. Slide captures pause the native animation at 80/320ms. The keyboard coverage check simulates visualViewport resize, not a physical iPhone keyboard. The brief hover capture pauses shader presentation so software rendering cannot consume the entire 100ms CSS transition between automation calls.</p>" +
  sections +
  "<p>Performance profiling and the broader code review are deferred to the next pass.</p></main></html>";
await fs.writeFile(path.join(folder, "index.html"), html);
console.log("Created current-build interaction screenshot gallery.");
