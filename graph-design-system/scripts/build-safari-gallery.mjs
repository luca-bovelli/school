import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
const out = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "../preview/qa/safari-regressions",
);
const sections = [];
for (const phase of ["before", "after"])
  for (const engine of ["chromium", "webkit"]) {
    let report;
    try {
      report = JSON.parse(
        await fs.readFile(path.join(out, phase, engine + ".json"), "utf8"),
      );
    } catch (e) {
      if (e.code === "ENOENT") continue;
      throw e;
    }
    const figures = report.shots
      .map(
        (file) =>
          '<figure><a href="' +
          phase +
          "/" +
          file +
          '"><img loading="lazy" src="' +
          phase +
          "/" +
          file +
          '"></a><figcaption>' +
          file +
          "</figcaption></figure>",
      )
      .join("");
    sections.push(
      "<section><h2>" +
        phase +
        " · " +
        engine +
        "</h2><p>" +
        report.records.filter((r) => r.pass).length +
        " / " +
        report.records.length +
        " checks pass. " +
        (phase === "before"
          ? "Expected failures in the preceding build."
          : "") +
        "</p><p>Build: <code>" +
        report.build +
        "</code></p><main>" +
        figures +
        "</main></section>",
    );
  }
await fs.writeFile(
  path.join(out, "index.html"),
  '<!doctype html><meta name="viewport" content="width=device-width,initial-scale=1"><title>Safari viewport and modal regression audit</title><style>body{background:#080808;color:#eee;font:15px system-ui;margin:24px}main{display:grid;grid-template-columns:repeat(auto-fit,minmax(280px,1fr));gap:24px}figure{margin:0}img{width:100%;height:380px;object-fit:contain;background:#000}figcaption,p{color:#aaa}code{word-break:break-all}</style><h1>Safari viewport and modal pixels</h1><p>Controlled browser checks with a large canvas viewport and changing keyboard geometry. These are not physical-device captures. Fine text detail verifies progressive blur; a disabled-shadow comparison verifies visible shadow.</p>' +
    sections.join(""),
);
console.log("Built before/after viewport and pixel screenshot catalogue.");
