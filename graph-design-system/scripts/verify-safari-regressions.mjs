import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import crypto from "node:crypto";
import { chromium, webkit } from "playwright";
import { installFrameCapture, captureFrame } from "./browserFrameCapture.mjs";
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const engine = process.argv[2] || "chromium",
  phase = process.argv[3] || "after";
const out = path.join(root, "preview/qa/safari-regressions", phase);
await fs.mkdir(out, { recursive: true });
const browser = await { chromium, webkit }[engine].launch(
  engine === "chromium" ? { args: ["--enable-unsafe-swiftshader"] } : {},
);
const records = [],
  shots = [];
function check(name, pass, detail) {
  records.push({ name, pass: !!pass, detail });
  console.log(
    (pass ? "PASS " : "FAIL ") +
      name +
      " " +
      (detail === undefined ? "" : JSON.stringify(detail)),
  );
}
async function frame(page, time) {
  await page.evaluate(async (time) => {
    for (const el of document.querySelectorAll(
      ".sheet-panel,.notebook-toolbar",
    ))
      for (const a of el.getAnimations()) {
        a.pause();
        a.currentTime = time;
      }
    for (let i = 0; i < 3; i++) await new Promise(requestAnimationFrame);
  }, time);
}
async function pixels(page, label, regions) {
  const file = engine + "-" + label + ".png";
  const bytes = await captureFrame(page, { path: path.join(out, file) });
  shots.push(file);
  return page.evaluate(
    async ({ image, regions }) => {
      const img = new Image();
      img.src = "data:image/png;base64," + image;
      await img.decode();
      const canvas = document.createElement("canvas");
      canvas.width = img.width;
      canvas.height = img.height;
      const ctx = canvas.getContext("2d");
      ctx.drawImage(img, 0, 0);
      const scale = img.width / innerWidth;
      return Object.fromEntries(
        Object.entries(regions).map(([name, r]) => {
          const w = Math.max(2, Math.round(r.width * scale)),
            h = Math.max(2, Math.round(r.height * scale));
          const data = ctx.getImageData(
            Math.round(r.x * scale),
            Math.round(r.y * scale),
            w,
            h,
          ).data;
          let total = 0,
            energy = 0,
            count = 0;
          for (let y = 0; y < h; y++)
            for (let x = 0; x < w; x++) {
              const i = (y * w + x) * 4,
                v = (data[i] + data[i + 1] + data[i + 2]) / 3;
              total += v;
              if (x + 1 < w) {
                const j = i + 4;
                energy += Math.abs(
                  v - (data[j] + data[j + 1] + data[j + 2]) / 3,
                );
                count++;
              }
            }
          const mean = total / (w * h);
          return [
            name,
            {
              mean,
              energy: energy / count,
              normalized: energy / count / Math.max(mean, 1),
            },
          ];
        }),
      );
    },
    { image: bytes.toString("base64"), regions },
  );
}
try {
  for (const [layout, width, height] of [
    ["desktop", 1100, 780],
    ["phone", 390, 844],
    ["tablet", 820, 1180],
  ]) {
    const page = await browser.newPage({
      viewport: { width, height },
      hasTouch: layout !== "desktop",
      isMobile: layout !== "desktop",
      deviceScaleFactor: 1,
    });
    const errors = [];
    page.on("pageerror", (e) => errors.push(e.message));
    await installFrameCapture(page);
    await page.addInitScript(() => {
      new MutationObserver(() => {
        if (
          !document.querySelector(".notebook-app[data-sheet-visible]") ||
          window.__entranceFrozen
        )
          return;
        window.__entranceFrozen = true;
        for (const el of document.querySelectorAll(
          ".sheet-panel,.notebook-toolbar",
        )) {
          getComputedStyle(el).transform;
          for (const a of el.getAnimations()) {
            a.pause();
            a.currentTime = 0;
          }
        }
      }).observe(document, {
        subtree: true,
        attributes: true,
        attributeFilter: ["data-sheet-visible"],
      });
    });
    await page.goto("http://127.0.0.1:4178/?revision=safari-regressions");
    await page.waitForFunction(
      () =>
        window.notebookDebug &&
        document.querySelectorAll(".notebook-toolbar [data-refracted=true]")
          .length === 3,
    );
    await page.evaluate(() => document.fonts.ready);
    // Safari's large canvas viewport can be taller than its visible viewport while browser chrome is expanded.
    await page.addStyleTag({
      content:
        ".notebook-app:not(.is-embedded){height:calc(100dvh + 120px)!important}",
    });
    await page.waitForTimeout(100);
    const bar = await page
      .locator(".notebook-toolbar .glass-button__cell")
      .first()
      .boundingBox();
    check(
      layout + " visible controls fit the smaller visible viewport",
      bar.y >= 0 && bar.y + bar.height <= height - 1,
      { bar, visibleHeight: height },
    );
    const phone = width <= 700,
      panelEdge = phone ? height * 0.15 : width - 440;
    const centres = phone
      ? [
          [width / 2, 36],
          [width / 2, panelEdge - 24],
        ]
      : [
          [140, height / 2],
          [panelEdge - 80, height / 2],
        ];
    await page.evaluate((centres) => {
      const c = window.notebookDebug;
      c.engine.step = () => {};
      c.clear();
      c.camera = { x: 0, y: 0, z: 1 };
      for (const p of centres)
        c.addNote("I I I I I I I I I I I I I I I I", "", p, null);
      c.show(null);
      c.select([]);
      c.message = "";
      c.publish();
    }, centres);
    await page.waitForTimeout(150);
    const regions = await page.evaluate(
      ({ phone, panelEdge, centres }) => {
        const nodes = [...document.querySelectorAll(".graph-node-face")];
        const roi = (el) => {
          const r = el.getBoundingClientRect();
          return {
            x: r.x + 24,
            y: r.y + r.height / 2 - 9,
            width: r.width - 48,
            height: 18,
          };
        };
        return {
          far: roi(nodes[0]),
          near: roi(nodes[1]),
          shadow: phone
            ? { x: centres[1][0] - 4, y: panelEdge - 10, width: 8, height: 8 }
            : { x: panelEdge - 10, y: centres[1][1] + 16, width: 8, height: 8 },
        };
      },
      { phone, panelEdge, centres },
    );
    const baseline = await pixels(page, layout + "-baseline", regions);
    const background = () =>
      page.evaluate(() => {
        const c = window.notebookDebug;
        return {
          camera: { ...c.camera },
          size: [c.width, c.height],
          canvas: document
            .querySelector(".graph-canvas")
            .getBoundingClientRect()
            .toJSON(),
          nodes: [...document.querySelectorAll(".graph-node-face")].map((el) =>
            el.getBoundingClientRect().toJSON(),
          ),
        };
      });
    const before = await background();
    await page.evaluate(() => window.notebookDebug.show({ kind: "file" }));
    await page.locator(".ds-sheet[open]").waitFor();
    const states = [];
    // Sample before the fine text pattern reaches the 8-bit contrast floor.
    // Two heavily blurred frames may differ by a quantization step even as sigma grows.
    for (const time of [0, 20, 320]) {
      await frame(page, time);
      states.push(await pixels(page, layout + "-" + time, regions));
      check(
        layout + " unchanged canvas at " + time + "ms",
        JSON.stringify(await background()) === JSON.stringify(before),
      );
    }
    const clip = await page
      .locator(".ds-sheet")
      .evaluate((el) => getComputedStyle(el).clipPath);
    check(
      layout + " dialog leaves its backdrop and shadow unmasked",
      clip === "none",
      { masked: clip !== "none" },
    );
    const ratios = states.map(
      (s) => s.near.normalized / baseline.near.normalized,
    );
    const farRatio = states[2].far.normalized / baseline.far.normalized;
    check(
      layout + " blur remains weaker away from the panel",
      farRatio > 0.5 && farRatio > ratios[2] + 0.25,
      { farRatio, nearRatio: ratios[2] },
    );
    check(
      layout + " neutral dialog focus has no container outline",
      await page
        .locator(".ds-sheet")
        .evaluate((el) => getComputedStyle(el).outlineStyle === "none"),
    );
    check(
      layout + " actual backdrop pixels become progressively blurred",
      ratios[0] > 0.85 &&
        ratios[1] < ratios[0] - 0.08 &&
        ratios[2] < ratios[1] &&
        ratios[2] < 0.55,
      { ratios },
    );
    await page.addStyleTag({
      content: ".sheet-surface{filter:none!important}",
    });
    const noShadow = await pixels(page, layout + "-shadow-disabled", regions);
    check(
      layout + " panel shadow darkens pixels outside the panel",
      noShadow.shadow.mean - states[2].shadow.mean > 1,
      { on: states[2].shadow.mean, off: noShadow.shadow.mean },
    );
    const toolbarPositions = [];
    for (const [loss, offset] of [
      [200, 0],
      [340, 24],
      [270, 0],
      [0, 0],
    ]) {
      toolbarPositions.push(
        await page.evaluate(
          async ({ loss, offset }) => {
            Object.defineProperty(visualViewport, "height", {
              configurable: true,
              value: innerHeight - loss,
            });
            Object.defineProperty(visualViewport, "offsetTop", {
              configurable: true,
              value: offset,
            });
            visualViewport.dispatchEvent(new Event("resize"));
            for (let i = 0; i < 3; i++)
              await new Promise(requestAnimationFrame);
            const bar = document.querySelector(".notebook-toolbar"),
              r = bar.getBoundingClientRect();
            return {
              top: r.top,
              visibility: getComputedStyle(bar).visibility,
              offset: getComputedStyle(
                document.querySelector(".notebook-app"),
              ).getPropertyValue("--keyboard-offset"),
            };
          },
          { loss, offset },
        ),
      );
    }
    check(
      layout + " hidden toolbar never follows keyboard geometry",
      toolbarPositions.every(
        (p) => Math.abs(p.top - toolbarPositions[0].top) < 1 && p.top > height,
      ),
      toolbarPositions,
    );
    check(
      layout + " completed toolbar exit is explicitly hidden",
      toolbarPositions.every((p) => p.visibility === "hidden"),
      toolbarPositions,
    );
    await pixels(page, layout + "-keyboard", regions);
    await page.getByRole("button", { name: "Close", exact: true }).click();
    await page.locator(".ds-sheet").waitFor({ state: "detached" });
    await page.waitForTimeout(400);
    const restored = await page
      .locator(".notebook-toolbar .glass-button__cell")
      .first()
      .boundingBox();
    check(
      layout + " toolbar returns fully visible",
      restored.y >= 0 && restored.y + restored.height <= height - 1,
      restored,
    );
    check(layout + " no runtime errors", errors.length === 0, errors);
    await page.close();
  }
} finally {
  await browser.close();
}
await fs.writeFile(
  path.join(out, engine + ".json"),
  JSON.stringify(
    {
      engine,
      phase,
      build: crypto
        .createHash("sha256")
        .update(await fs.readFile(path.join(root, "preview/index.html")))
        .digest("hex"),
      records,
      shots,
    },
    null,
    2,
  ),
);
if (records.some((r) => !r.pass)) process.exitCode = 1;
