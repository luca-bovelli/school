import fs from "node:fs/promises";
import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import { spawnSync } from "node:child_process";
import { installFrameCapture, captureFrame } from "./browserFrameCapture.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const directory = path.join(root, "preview/qa/html-texture-lab");
const modules =
  process.env.GRAPH_DS_BROWSER_MODULE_ROOT || path.join(root, "node_modules");
const { chromium, webkit } = createRequire(
  path.join(modules, "../package.json"),
)("playwright");
const names = process.argv[2] ? [process.argv[2]] : ["chromium", "webkit"];
const reports = [];
for (const name of names) {
  const browser = await (name === "webkit" ? webkit : chromium).launch({
    headless: true,
    ...(name === "chromium" ? { args: ["--enable-unsafe-swiftshader"] } : {}),
  });
  try {
    for (const fixture of [
      {
        name: "desktop",
        viewport: { width: 1200, height: 1050 },
        deviceScaleFactor: 1,
      },
      {
        name: "phone",
        viewport: { width: 393, height: 1400 },
        deviceScaleFactor: 3,
        isMobile: true,
        hasTouch: true,
      },
    ]) {
      const context = await browser.newContext(fixture);
      const page = await context.newPage();
      page.setDefaultTimeout(45000);
      await installFrameCapture(page);
      const errors = [];
      page.on("pageerror", (error) => errors.push(String(error)));
      await page.goto("http://127.0.0.1:4178/qa/html-texture-lab/index.html");
      await page.waitForFunction(() => window.htmlTextureLab?.ready);
      await page.waitForFunction(
        () => document.querySelector("#glass").dataset.refracted === "true",
      );
      const cold = await page.evaluate(() => htmlTextureLab.measurements[0]);
      await page.locator("#show-glass").uncheck();
      const layout = () =>
        page.evaluate(() =>
          [
            ...document
              .querySelector("#source")
              .querySelectorAll(".node,.rich,.rich p"),
          ].map((e) => ({
            text: e.textContent,
            rectangle: e.getBoundingClientRect().toJSON(),
          })),
        );
      const before = await layout();
      await page.evaluate(() => htmlTextureLab.capture(true));
      const after = await layout();
      if (JSON.stringify(before) !== JSON.stringify(after))
        throw new Error("Capture changed native layout");
      const identity = await page.evaluate(() => {
        const { snapshot, output } = htmlTextureLab,
          width = output.width,
          height = output.height;
        const a = snapshot
          .getContext("2d")
          .getImageData(0, 0, width, height).data;
        const gl = output.getContext("webgl"),
          b = new Uint8Array(a.length);
        gl.readPixels(0, 0, width, height, gl.RGBA, gl.UNSIGNED_BYTE, b);
        let sum = 0,
          max = 0,
          changed = 0;
        for (let y = 0; y < height; y++)
          for (let x = 0; x < width; x++)
            for (let channel = 0; channel < 3; channel++) {
              const difference = Math.abs(
                a[(y * width + x) * 4 + channel] -
                  b[((height - 1 - y) * width + x) * 4 + channel],
              );
              sum += difference;
              max = Math.max(max, difference);
              if (difference) changed++;
            }
        const extension = gl.getExtension("WEBGL_debug_renderer_info");
        return {
          meanAbsoluteChannelError: sum / (width * height * 3),
          maxChannelError: max,
          changedChannelFraction: changed / (width * height * 3),
          renderer: extension
            ? gl.getParameter(extension.UNMASKED_RENDERER_WEBGL)
            : "unavailable",
        };
      });
      if (identity.maxChannelError > 1)
        throw new Error("GPU identity failed: " + JSON.stringify(identity));
      const prefix = name + "-" + fixture.name;
      await page
        .locator("#source")
        .screenshot({ path: path.join(directory, prefix + "-native.png") });
      await page
        .locator("#texture")
        .screenshot({ path: path.join(directory, prefix + "-texture.png") });
      const timing = await page.evaluate(() => htmlTextureLab.benchmark());
      await page.locator("#motion").check();
      await page.waitForTimeout(1200);
      await page.locator("#motion").uncheck();
      const moving = await page.evaluate(async () => {
        await htmlTextureLab.capture(true);
        return htmlTextureLab.measurements.filter(
          (s) => s.framesAdvancedDuringCapture > 0,
        );
      });
      await page.evaluate(async () => {
        document.querySelector("#title").value = "Observation";
        document.querySelector("#moving-node").textContent = "Observation";
        document.querySelector("#moving-node").style.transform = "";
        await htmlTextureLab.capture(true);
      });
      await page.locator("#show-glass").check();
      await page.waitForFunction(
        () => document.querySelector("#glass").dataset.refracted === "true",
      );
      const glassBefore = await page.locator("#glass").boundingBox();
      await page.mouse.move(glassBefore.x + 80, glassBefore.y + 22);
      await page.mouse.down();
      await page.mouse.move(glassBefore.x + 98, glassBefore.y + 42, {
        steps: 4,
      });
      await page.mouse.up();
      const glassAfter = await page.locator("#glass").boundingBox();
      if (
        Math.abs(glassAfter.x - glassBefore.x - 18) > 1 ||
        Math.abs(glassAfter.y - glassBefore.y - 20) > 1
      )
        throw new Error("Glass drag failed");
      await page.waitForTimeout(150);
      await captureFrame(page, {
        path: path.join(directory, prefix + "-glass.png"),
        fullPage: true,
      });
      if (errors.length) throw new Error(errors.join("\n"));
      const entry = {
        engine: name,
        fixture: fixture.name,
        headlessWindowsDiagnostic: true,
        physicalIOS: false,
        nativeLayoutUnchanged: true,
        glassDragVerified: true,
        cold,
        identity,
        timing,
        movingCaptureCount: moving.length,
        movingFramesAdvanced: moving.map((s) => s.framesAdvancedDuringCapture),
        errors,
      };
      reports.push(entry);
      await fs.writeFile(
        path.join(directory, prefix + ".json"),
        JSON.stringify(entry, null, 2),
      );
      console.log(
        JSON.stringify({
          engine: name,
          fixture: fixture.name,
          coldMs: cold.captureMs,
          changedMedianMs: timing.changedCapture.median,
          changedP95Ms: timing.changedCapture.p95,
          uploadMedianMs: timing.uploadAndWait.median,
          gpuIdentityMaxError: identity.maxChannelError,
          movingSamples: moving.length,
        }),
      );
      await context.close();
    }
  } finally {
    await browser.close();
  }
}
await fs.writeFile(
  path.join(directory, "report.json"),
  JSON.stringify(
    {
      dependency: JSON.parse(
        await fs.readFile(path.join(directory, "dependency.json"), "utf8"),
      ),
      reports,
    },
    null,
    2,
  ),
);

// Compare real browser screenshots, including HTML-vs-SVG rasterization differences.
// The GPU identity check above tests only the captured image and its texture upload.
const comparison = spawnSync(
  "python",
  [path.join(root, "scripts/compare-html-texture.py"), directory],
  { encoding: "utf8" },
);
if (comparison.status !== 0) throw new Error(comparison.stderr);
console.log(comparison.stdout.trim());
