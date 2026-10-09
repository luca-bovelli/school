import assert from "node:assert/strict";
import crypto from "node:crypto";
import fs from "node:fs/promises";
import http from "node:http";
import path from "node:path";
import { chromium, webkit } from "playwright";
import { installFrameCapture, captureFrame } from "./browserFrameCapture.mjs";
const root = path.resolve(import.meta.dirname, ".."),
  dist = path.join(root, "dist"),
  out = path.join(root, "preview/qa/production");
await fs.mkdir(out, { recursive: true });
const local = process.argv[2] === "local";
let server, url;
if (local) {
  server = http.createServer(async (req, res) => {
    try {
      const pathname = new URL(req.url, "http://localhost").pathname;
      const file = path.resolve(
        dist,
        "." + decodeURIComponent(pathname === "/" ? "/index.html" : pathname),
      );
      if (!file.startsWith(dist + path.sep)) {
        res.writeHead(403).end();
        return;
      }
      const type = path.extname(file);
      res.setHeader(
        "Content-Type",
        type === ".js"
          ? "application/javascript"
          : type === ".css"
            ? "text/css"
            : "text/html",
      );
      res.end(await fs.readFile(file));
    } catch {
      res.writeHead(404).end();
    }
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  url = "http://127.0.0.1:" + server.address().port;
} else
  url =
    process.argv[2] ||
    JSON.parse(
      await fs.readFile(path.join(root, "qa/netlify-deployment.json"), "utf8"),
    ).url;
const records = [];
async function verifyAssets(page) {
  const assets = await page
    .locator("script[src],link[rel=stylesheet]")
    .evaluateAll((els) =>
      els
        .map(
          (e) =>
            new URL(
              e.getAttribute("src") || e.getAttribute("href"),
              location.href,
            ).pathname,
        )
        .filter((p) => p.startsWith("/assets/")),
    );
  for (const asset of assets) {
    const response = await page.request.get(url + asset);
    assert.equal(response.status(), 200);
    const expected = await fs.readFile(path.join(dist, asset.slice(1)));
    assert.equal(
      crypto
        .createHash("sha256")
        .update(await response.body())
        .digest("hex"),
      crypto.createHash("sha256").update(expected).digest("hex"),
      "Published asset must match the tested production build",
    );
    if (!local) assert.match(response.headers()["cache-control"], /immutable/);
  }
  return assets;
}
try {
  for (const [name, engine] of [
    ["chromium", chromium],
    ["webkit", webkit],
  ]) {
    const browser = await engine.launch(
      name === "chromium" ? { args: ["--enable-unsafe-swiftshader"] } : {},
    );
    try {
      for (const mobile of [false, true]) {
        const prefix =
          (local ? "local-" : "live-") +
          name +
          "-" +
          (mobile ? "phone" : "desktop");
        const page = await browser.newPage({
          viewport: mobile
            ? { width: 393, height: 852 }
            : { width: 1100, height: 780 },
          deviceScaleFactor: mobile ? 3 : 1,
          isMobile: mobile,
          hasTouch: mobile,
        });
        page.setDefaultTimeout(90000);
        const errors = [];
        page.on("pageerror", (e) => errors.push(e.message));
        page.on("response", (r) => {
          if (r.status() >= 400)
            errors.push("HTTP " + r.status() + " " + r.url());
        });
        await installFrameCapture(page);
        const response = await page.goto(url + "/?revision=shared-rendering");
        assert.equal(response.status(), 200);
        await page.waitForFunction(
          () =>
            document.querySelectorAll(".notebook-toolbar [data-refracted=true]")
              .length === 3,
        );
        assert.equal(
          await page.evaluate(() => typeof window.notebookDebug),
          "undefined",
          "Production must omit the debug controller",
        );
        const assets = await verifyAssets(page);
        await captureFrame(page, {
          path: path.join(out, prefix + "-canvas.png"),
        });
        const dimensions = () =>
          page
            .locator(".graph-node-face")
            .evaluateAll((els) =>
              els.map((e) => [
                getComputedStyle(e).width,
                getComputedStyle(e).height,
                e.textContent,
              ]),
            );
        const before = await dimensions();
        await page.getByRole("button", { name: "File", exact: true }).click();
        await page.waitForFunction(
          () =>
            document.querySelector("[data-progressive-blur=true]") &&
            getComputedStyle(document.querySelector(".notebook-toolbar"))
              .visibility === "hidden",
        );
        assert.deepEqual(await dimensions(), before);
        if (mobile)
          assert.ok(
            await page
              .locator(".sheet-panel")
              .evaluate(
                (e) =>
                  Math.abs(e.getBoundingClientRect().bottom - innerHeight) < 1,
              ),
          );
        await captureFrame(page, {
          path: path.join(out, prefix + "-modal.png"),
        });
        await page.getByRole("button", { name: "Close", exact: true }).click();
        await page.waitForSelector(".ds-sheet", { state: "detached" });
        await page.waitForFunction(
          () =>
            getComputedStyle(document.querySelector(".notebook-toolbar"))
              .visibility === "visible" &&
            document.querySelectorAll(".notebook-toolbar [data-refracted=true]")
              .length === 3,
        );
        if (!mobile) {
          await page.mouse.click(80, 100, { button: "right" });
          await page.getByRole("menuitem", { name: /New note here/ }).waitFor();
          await captureFrame(page, {
            path: path.join(out, prefix + "-context.png"),
          });
        }
        assert.deepEqual(errors, []);
        records.push({ prefix, url, assets, errors });
        console.log(
          "PASS " +
            prefix +
            " production assets, real glass/blur, stable text, toolbar restoration and native controls",
        );
        const textResponse = await page.goto(url + "/rich-text/index.html");
        assert.equal(textResponse.status(), 200);
        await page.waitForSelector(
          '.glass-surface__backdrop[data-refracted="true"]',
        );
        assert.equal(
          await page.evaluate(() => typeof window.richTextDebug),
          "undefined",
        );
        const textAssets = await verifyAssets(page);
        const content = page.getByRole("textbox", {
          name: "Note content",
          exact: true,
        });
        // Native selection works for touch documents too, where desktop Ctrl+A is unavailable.
        const selectDocument = () =>
          content.evaluate((element) => {
            element.focus();
            const selection = window.getSelection();
            const range = document.createRange();
            range.selectNodeContents(element);
            selection.removeAllRanges();
            selection.addRange(range);
            document.dispatchEvent(new Event("selectionchange"));
          });
        const press = (element) => (mobile ? element.tap() : element.click());
        await selectDocument();
        await page.keyboard.type("Production note");
        assert.equal(await content.textContent(), "Production note");
        await selectDocument();
        await press(page.getByRole("button", { name: "Bold", exact: true }));
        assert.equal(
          await content.locator("strong").textContent(),
          "Production note",
        );
        await press(page.getByRole("button", { name: "Undo", exact: true }));
        assert.equal(await content.locator("strong").count(), 0);
        await press(page.getByRole("button", { name: "Redo", exact: true }));
        assert.equal(
          await content.locator("strong").textContent(),
          "Production note",
        );
        const nativeLayout = () =>
          content.evaluate((element) =>
            Array.from(element.children).map((child) => {
              const r = child.getBoundingClientRect();
              return [r.x, r.y, r.width, r.height];
            }),
          );
        const textBefore = await nativeLayout();
        await press(page.getByRole("button", { name: "View", exact: true }));
        await press(
          page.getByRole("menuitem", { name: "Find and replace", exact: true }),
        );
        await page.waitForFunction(
          () =>
            document.querySelector('[data-progressive-blur="true"]') &&
            getComputedStyle(document.querySelector(".rich-text-toolbar-dock"))
              .visibility === "hidden",
        );
        assert.deepEqual(await nativeLayout(), textBefore);
        await captureFrame(page, {
          path: path.join(out, prefix + "-text-panel.png"),
        });
        assert.deepEqual(errors, []);
        records.push({
          prefix: prefix + "-rich-text",
          url,
          assets: textAssets,
          errors,
        });
        console.log(
          "PASS " +
            prefix +
            " separate rich text production assets, formatting/history, shader and stable modal layout",
        );
        await page.close();
      }
    } finally {
      await browser.close();
    }
  }
  await fs.writeFile(
    path.join(out, (local ? "local" : "live") + ".json"),
    JSON.stringify({ records, physicalIOS: false }, null, 2),
  );
} finally {
  if (server) await new Promise((resolve) => server.close(resolve));
}
