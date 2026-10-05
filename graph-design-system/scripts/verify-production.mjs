import assert from "node:assert/strict";
import http from "node:http";
import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import crypto from "node:crypto";
import { chromium, webkit } from "playwright";
import { installFrameCapture, captureFrame } from "./browserFrameCapture.mjs";
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), ".."),
  dist = path.join(root, "dist");
const remote = process.argv[2],
  url = remote || "http://127.0.0.1:4180/";
let server;
if (!remote) {
  server = http.createServer(async (req, res) => {
    try {
      const pathname = new URL(req.url, url).pathname;
      const file = path.resolve(
        dist,
        "." + (pathname === "/" ? "/index.html" : pathname),
      );
      if (!file.startsWith(dist + path.sep)) {
        res.writeHead(403).end();
        return;
      }
      const bytes = await fs.readFile(file);
      res.setHeader(
        "Content-Type",
        file.endsWith(".js")
          ? "application/javascript"
          : file.endsWith(".css")
            ? "text/css"
            : "text/html",
      );
      res.end(bytes);
    } catch {
      res.writeHead(404).end();
    }
  });
  await new Promise((resolve) => server.listen(4180, "127.0.0.1", resolve));
}
const html = await (await fetch(url)).text();
const assets = [
  ...html.matchAll(/(?:src|href)="(\/assets\/app-[a-f0-9]{16}\.(?:js|css))"/g),
].map((m) => m[1]);
assert.equal(assets.length, 2);
for (const asset of assets) {
  const response = await fetch(new URL(asset, url));
  assert.ok(response.ok);
  const actual = Buffer.from(await response.arrayBuffer()),
    expected = await fs.readFile(path.join(dist, asset));
  assert.equal(
    crypto.createHash("sha256").update(actual).digest("hex"),
    crypto.createHash("sha256").update(expected).digest("hex"),
  );
  if (remote) assert.match(response.headers.get("cache-control"), /immutable/);
}
console.log(
  "PASS Production assets match the tested build" +
    (remote ? " and use immutable caching" : ""),
);
const out = path.join(root, "preview/qa/production");
await fs.mkdir(out, { recursive: true });
const records = [];
try {
  for (const [name, engine] of [
    ["chromium", chromium],
    ["webkit", webkit],
  ]) {
    const browser = await engine.launch({
      ...(name === "chromium" ? { args: ["--enable-unsafe-swiftshader"] } : {}),
    });
    try {
      const page = await browser.newPage({
          viewport: { width: 1100, height: 780 },
        }),
        errors = [];
      page.on("pageerror", (e) => errors.push(e.message));
      // Software WebGL can delay native input/readback; this is a correctness check.
      page.setDefaultTimeout(90000);
      await installFrameCapture(page);
      await page.goto(url);
      await page
        .getByRole("button", { name: "New note", exact: true })
        .waitFor();
      assert.equal(await page.evaluate(() => window.notebookDebug), undefined);
      await page.getByRole("button", { name: "New note", exact: true }).click();
      await page
        .getByRole("textbox", { name: "Note title", exact: true })
        .fill("Deployment check");
      await page
        .getByRole("textbox", { name: "Note content", exact: true })
        .fill("A production JSON round trip.");
      await page.getByRole("button", { name: "Done", exact: true }).click();
      await page.waitForSelector(".ds-sheet", { state: "detached" });
      await page
        .getByRole("button", { name: "Deployment check", exact: true })
        .waitFor();
      await page.getByRole("button", { name: "Undo", exact: true }).click();
      await page
        .getByRole("button", { name: "Deployment check", exact: true })
        .waitFor({ state: "detached" });
      await page.getByRole("button", { name: "Redo", exact: true }).click();
      await page
        .getByRole("button", { name: "Deployment check", exact: true })
        .waitFor();
      await page.getByRole("button", { name: "File", exact: true }).click();
      const [download] = await Promise.all([
        page.waitForEvent("download"),
        page.getByRole("button", { name: /^Export graph/ }).click(),
      ]);
      const doc = JSON.parse(await fs.readFile(await download.path(), "utf8"));
      assert.equal(doc.type, "doc");
      assert.ok(doc.content.some((n) => n.type === "graph"));
      assert.ok(JSON.stringify(doc).includes("Deployment check"));
      await page.getByRole("button", { name: "Close", exact: true }).click();
      await page.waitForSelector(".ds-sheet", { state: "detached" });
      await page.reload();
      await page
        .getByRole("button", { name: "Deployment check", exact: true })
        .waitFor();
      await page
        .getByRole("button", { name: "Preferences", exact: true })
        .click();
      await page.waitForSelector(".ds-sheet[data-progressive-blur=true]");
      await page.waitForFunction(() =>
        document
          .querySelector(".sheet-panel")
          .getAnimations()
          .every((animation) => animation.playState === "finished"),
      );
      // Present a shader frame after the CSS animation has reached its final geometry.
      await page.evaluate(
        () =>
          new Promise((resolve) =>
            requestAnimationFrame(() => requestAnimationFrame(resolve)),
          ),
      );
      assert.equal(
        await page.evaluate(() => document.activeElement.tagName),
        "DIALOG",
      );
      assert.deepEqual(errors, []);
      await captureFrame(page, {
        path: path.join(out, (remote ? "public-" : "local-") + name + ".png"),
      });
      records.push({
        engine: name,
        url,
        saveReload: true,
        undoRedo: true,
        tiptapExport: true,
        neutralClose: true,
        fullMaterial: true,
        errors,
      });
      console.log(
        "PASS " +
          name +
          " production create/undo/redo/export/reload and neutral preferences",
      );
    } finally {
      await browser.close();
    }
  }
  await fs.writeFile(
    path.join(out, (remote ? "public" : "local") + ".json"),
    JSON.stringify({ url, assets, records }, null, 2),
  );
} finally {
  if (server) await new Promise((resolve) => server.close(resolve));
}
