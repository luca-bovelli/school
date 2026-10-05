import fs from "node:fs/promises";
import path from "node:path";
import assert from "node:assert/strict";
import { fileURLToPath, pathToFileURL } from "node:url";
import { build } from "esbuild";
import { chromium } from "playwright";
import React from "react";
import { renderToString } from "react-dom/server";
import { installFrameCapture, captureFrame } from "./browserFrameCapture.mjs";
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), ".."),
  out = path.join(root, "preview/qa/library");
await fs.mkdir(out, { recursive: true });
const ui = await import(pathToFileURL(path.join(root, "lib/index.js")));
assert.equal(typeof ui.Sheet, "function");
assert.equal(typeof ui.GlassBackdrop, "function");
console.log("PASS Library imports on the server without browser globals");
const notebook = await import(
  pathToFileURL(path.join(root, "lib/notebook.js"))
);
assert.ok(
  renderToString(
    React.createElement(notebook.NotebookApp, {
      controller: new notebook.NotebookController(null),
      embedded: true,
    }),
  ).includes("graph-canvas"),
);
console.log("PASS Embedded editor can render on the server");
const pkg = JSON.parse(
  await fs.readFile(path.join(root, "package.json"), "utf8"),
);
for (const item of Object.values(pkg.exports)) {
  for (const file of typeof item === "string" ? [item] : Object.values(item))
    await fs.access(path.join(root, file));
}
console.log("PASS Every package export exists, including declarations and CSS");
await fs.writeFile(
  path.join(out, "consumer.tsx"),
  `import React from 'react';import {createRoot} from 'react-dom/client';import {NotebookApp,NotebookController} from '@graph-notes/design-system/notebook';const a=new NotebookController(null),b=new NotebookController(null);for(const c of [a,b]){c.engine.step=()=>{};c.clear();c.addNote(c===a?'First':'Second','',[0,0],null);c.show(null);c.select([]);}a.command(()=>{a.document.objects['quoted"[]id']=a.document.objects.n1;a.document.layout.positions['quoted"[]id']=a.document.layout.positions.n1;delete a.document.objects.n1;delete a.document.layout.positions.n1;});Object.assign(window,{instances:[a,b]});const root=createRoot(document.getElementById('root')!);function render(first=true){root.render(<React.StrictMode><><section key="first">{first&&<NotebookApp controller={a} embedded/>}</section><section key="second"><NotebookApp controller={b} embedded/></section></></React.StrictMode>)}Object.assign(window,{unmountFirst:()=>render(false)});render();`,
);
const built = await build({
  entryPoints: [path.join(out, "consumer.tsx")],
  bundle: true,
  write: false,
  format: "iife",
  jsx: "automatic",
  define: { "process.env.NODE_ENV": '"development"' },
});
const css = (
  await Promise.all(
    ["theme.css", "sheet.css", "notebook.css"].map((name) =>
      fs.readFile(path.join(root, "lib", name), "utf8"),
    ),
  )
).join("\n");
await fs.writeFile(
  path.join(out, "index.html"),
  '<html data-theme="graph-dark"><style>body{margin:0}#root{display:grid;grid-template-columns:1fr 1fr;height:680px}section{min-width:0;border-right:1px solid #444}</style><style>' +
    css.replace(/@import[^;]+;/g, "") +
    '</style><body><div id="root"></div><script>' +
    built.outputFiles[0].text.replaceAll("</script", "<\\/script") +
    "</script></body></html>",
);
// Use the compiled library's scoped tokens and material CSS, without its imports being stripped.
const tokens = await fs.readFile(path.join(root, "lib/tokens.css"), "utf8"),
  geometry = await fs.readFile(
    path.join(root, "lib/design/geometry.css"),
    "utf8",
  ),
  material = await fs.readFile(
    path.join(root, "lib/materials/glass/material.css"),
    "utf8",
  );
let html = await fs.readFile(path.join(out, "index.html"), "utf8");
html = html.replace(
  "<style>",
  "<style>" + geometry + tokens.replace(/@import[^;]+;/g, "") + material,
);
await fs.writeFile(path.join(out, "index.html"), html);
const browser = await chromium.launch({
  args: ["--enable-unsafe-swiftshader"],
});
try {
  const page = await browser.newPage({
    viewport: { width: 1100, height: 780 },
  });
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await installFrameCapture(page);
  await page.goto("http://127.0.0.1:4178/qa/library/index.html");
  await page.waitForFunction(() => window.instances);
  await page.waitForTimeout(300);
  const result = await page.evaluate(() => {
    const ids = [...document.querySelectorAll("svg [id]")].map((el) => el.id);
    const apps = [...document.querySelectorAll(".notebook-app")];
    return {
      ids,
      distinct: new Set(ids).size,
      sizes: window.instances.map((c) => [c.width, c.height]),
      contexts: apps.map(
        (app) => app.querySelectorAll("[data-refracted]").length,
      ),
      fallback: [...document.querySelectorAll("[data-glass-fallback]")].map(
        (el) => el.getAttribute("data-glass-fallback"),
      ),
    };
  });
  assert.equal(result.ids.length, result.distinct);
  assert.deepEqual(result.sizes, [
    [549, 680],
    [549, 680],
  ]);
  assert.equal(result.fallback.length, 0);
  console.log(
    "PASS Two editor instances have independent SVG IDs, viewport sizes and material scopes",
  );
  await page.getByRole("button", { name: "First", exact: true }).click();
  assert.deepEqual(
    await page.evaluate(() => window.instances.map((c) => c.selected)),
    [['quoted"[]id'], []],
  );
  console.log(
    "PASS Selection and quoted IDs remain isolated between instances",
  );
  await page.keyboard.press("Control+a");
  assert.deepEqual(await page.evaluate(() => window.instances[1].selected), []);
  console.log("PASS Hotkeys affect the active editor only");
  await page.evaluate(() => window.instances[0].show({ kind: "file" }));
  await page.waitForTimeout(450);
  assert.equal(
    await page.locator(".notebook-app").nth(1).locator("dialog[open]").count(),
    0,
  );
  assert.deepEqual(
    await page.evaluate(() => window.instances.map((c) => [c.width, c.height])),
    [
      [549, 680],
      [549, 680],
    ],
  );
  console.log(
    "PASS A modal belongs to its editor and does not resize either canvas",
  );
  await page.evaluate(() => window.instances[0].show(null));
  await page.waitForTimeout(450);
  assert.deepEqual(errors, []);
  await captureFrame(page, { path: path.join(out, "two-instances.png") });
  await page.evaluate(() => window.unmountFirst());
  await page.waitForTimeout(200);
  assert.equal(await page.locator(".notebook-app").count(), 1);
  assert.ok((await page.locator("[data-refracted=true]").count()) > 0);
  assert.deepEqual(errors, []);
  console.log(
    "PASS Strict Mode and unmounting one editor leave the other material active",
  );
  await fs.writeFile(
    path.join(out, "results.json"),
    JSON.stringify(result, null, 2),
  );
} finally {
  await browser.close();
}
