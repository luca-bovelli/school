import fs from "node:fs/promises";
import path from "node:path";
import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import { chromium, webkit } from "playwright";
import { installFrameCapture, captureFrame } from "./browserFrameCapture.mjs";
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), ".."),
  out = path.join(root, "preview/qa/overlays");
await fs.mkdir(out, { recursive: true });
const name = process.argv[2] || "chromium",
  browser = await (name === "webkit" ? webkit : chromium).launch({
    headless: true,
    ...(name === "chromium" ? { args: ["--enable-unsafe-swiftshader"] } : {}),
  });
const records = [],
  shots = [];
const check = (title, pass, detail) => {
  records.push({ title, pass: !!pass, detail });
  console.log(
    (pass ? "PASS " : "FAIL ") + title + " " + JSON.stringify(detail),
  );
};
try {
  for (const mobile of [false, true]) {
    const page = await browser.newPage({
      viewport: mobile
        ? { width: 390, height: 844 }
        : { width: 1100, height: 780 },
      hasTouch: mobile,
      isMobile: mobile,
      deviceScaleFactor: mobile ? 2 : 1,
    });
    const errors = [];
    page.on("pageerror", (e) => errors.push(e.message));
    await installFrameCapture(page);
    await page.addInitScript(() => {
      const names = new WeakMap();
      const proto = WebGLRenderingContext.prototype,
        location = proto.getUniformLocation,
        set = proto.uniform1f;
      proto.getUniformLocation = function (program, name) {
        const value = location.call(this, program, name);
        if (value) names.set(value, name);
        return value;
      };
      proto.uniform1f = function (location, value) {
        if (location && names.get(location) === "blurProgress")
          window.__blurProgress = value;
        return set.call(this, location, value);
      };
    });
    await page.addInitScript(() => {
      new MutationObserver(() => {
        const host = document.querySelector(
          ".notebook-app[data-sheet-visible]",
        );
        if (!host || window.__frozeEntrance) return;
        window.__frozeEntrance = true;
        for (const el of host.querySelectorAll(
          ".sheet-panel,.notebook-toolbar",
        )) {
          getComputedStyle(el).transform;
          for (const animation of el.getAnimations()) {
            animation.pause();
            animation.currentTime = 0;
          }
        }
      }).observe(document, {
        subtree: true,
        attributes: true,
        attributeFilter: ["data-sheet-visible"],
      });
    });
    await page.goto("http://127.0.0.1:4178/?revision=modular-document");
    await page.waitForFunction(() => window.notebookDebug);
    await page.evaluate(() => {
      const c = window.notebookDebug;
      c.engine.step = () => {};
      c.document.objects.n1.label = "One line title";
      c.document.objects.n3.label = "Another one line";
      c.documentRevision++;
      c.publish();
    });
    await page.waitForTimeout(200);
    const snapshot = () =>
      page.evaluate(() => {
        const c = window.notebookDebug;
        return {
          camera: { ...c.camera },
          size: [c.width, c.height],
          nodes: [...document.querySelectorAll(".graph-node-face")].map((e) => {
            const r = e.getBoundingClientRect();
            return [
              e.textContent,
              r.x,
              r.y,
              r.width,
              r.height,
              e.offsetWidth,
              e.offsetHeight,
            ];
          }),
          scroll: [scrollX, scrollY],
        };
      });
    const before = await snapshot();
    await page.getByRole("button", { name: "File", exact: true }).click();
    await page.waitForSelector(".ds-sheet[open]");
    const focus = await page.evaluate(() => ({
      active: document.activeElement.tagName,
      hover: [
        ...document.querySelectorAll(".sheet-header .glass-hover-pill"),
      ].map((e) => getComputedStyle(e).opacity),
    }));
    check(
      (mobile ? "Mobile " : "Desktop ") + "close button does not start hovered",
      focus.active === "DIALOG" && focus.hover.every((v) => +v === 0),
      focus,
    );
    const samples = [];
    for (const time of [0, 80, 180, 320]) {
      await page.evaluate((time) => {
        for (const el of document.querySelectorAll(
          ".sheet-panel,.notebook-toolbar",
        ))
          for (const animation of el.getAnimations()) {
            animation.pause();
            animation.currentTime = time;
          }
      }, time);
      await page.evaluate(async () => {
        for (let i = 0; i < 3; i++) await new Promise(requestAnimationFrame);
      });
      const current = await snapshot();
      check(
        (mobile ? "Mobile " : "Desktop ") +
          "background geometry remains unchanged at " +
          time +
          "ms",
        JSON.stringify(current) === JSON.stringify(before),
        current.size,
      );
      samples.push(
        await page.evaluate(() => ({
          blur: window.__blurProgress,
          toolbar: document
            .querySelector(".notebook-toolbar")
            .getBoundingClientRect().top,
          panel: document
            .querySelector(".sheet-panel")
            .getBoundingClientRect()
            .toJSON(),
          fallback: document
            .querySelector("[data-glass-fallback]")
            ?.getAttribute("data-glass-fallback"),
        })),
      );
      const filename =
        name + "-" + (mobile ? "mobile" : "desktop") + "-" + time + ".png";
      await captureFrame(page, { path: path.join(out, filename) });
      shots.push(filename);
    }
    check(
      (mobile ? "Mobile " : "Desktop ") +
        "blur increases gradually with panel position",
      samples[0].blur < 0.05 &&
        samples[1].blur > samples[0].blur &&
        samples[1].blur < 1 &&
        samples.at(-1).blur > 0.99,
      samples.map((s) => s.blur),
    );
    check(
      (mobile ? "Mobile " : "Desktop ") +
        "toolbar slides gradually below the viewport",
      samples[1].toolbar > samples[0].toolbar &&
        samples[1].toolbar < samples.at(-1).toolbar &&
        samples.at(-1).toolbar > before.size[1],
      samples.map((s) => s.toolbar),
    );
    check(
      (mobile ? "Mobile " : "Desktop ") + "shader stays active",
      samples.every((s) => !s.fallback),
      samples.map((s) => s.fallback),
    );
    await page.evaluate(() => {
      for (const el of document.querySelectorAll(
        ".sheet-panel,.notebook-toolbar",
      ))
        for (const a of el.getAnimations()) a.finish();
    });
    if (mobile) {
      const coverage = await page.evaluate(() => {
        const sheet = document.querySelector(".ds-sheet");
        return {
          bottom: sheet.getBoundingClientRect().bottom,
          height: innerHeight,
          radius: getComputedStyle(sheet).borderBottomLeftRadius,
        };
      });
      check(
        "Bottom sheet meets the screen edge with square bottom corners",
        Math.abs(coverage.bottom - coverage.height) < 1 &&
          coverage.radius === "0px",
        coverage,
      );
    }
    await page.getByRole("button", { name: "Close", exact: true }).click();
    await page.waitForSelector(".ds-sheet", { state: "detached" });
    await page.waitForTimeout(350);
    check(
      (mobile ? "Mobile " : "Desktop ") + "toolbar returns after closing",
      await page
        .locator(".notebook-toolbar")
        .evaluate(
          (el) => el.getBoundingClientRect().bottom <= innerHeight + 20,
        ),
    );
    await page
      .getByRole("button", { name: "Preferences", exact: true })
      .click();
    await page.waitForTimeout(350);
    check(
      "Preferences also starts with neutral close control",
      await page.evaluate(() => document.activeElement.tagName === "DIALOG"),
    );
    await page.getByRole("button", { name: "Close", exact: true }).click();
    await page.waitForSelector(".ds-sheet", { state: "detached" });
    check(
      (mobile ? "Mobile " : "Desktop ") + "no runtime errors",
      !errors.length,
      errors,
    );
    await page.close();
  }
} finally {
  await browser.close();
}
await fs.writeFile(
  path.join(out, name + ".json"),
  JSON.stringify({ name, records, shots }, null, 2),
);
if (records.some((r) => !r.pass)) process.exitCode = 1;
