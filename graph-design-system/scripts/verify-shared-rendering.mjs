import fs from "node:fs/promises";
import path from "node:path";
import crypto from "node:crypto";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { build } from "esbuild";
import { chromium, webkit } from "playwright";
import { installFrameCapture, captureFrame } from "./browserFrameCapture.mjs";
const root = path.resolve(import.meta.dirname, ".."),
  out = path.join(root, "preview/qa/shared-rendering");
await fs.mkdir(out, { recursive: true });
await build({
  entryPoints: [path.join(root, "src/rendering/glass/GlassBackdrop.ts")],
  outfile: path.join(out, "runtime.mjs"),
  bundle: true,
  format: "esm",
  loader: { ".glsl": "text" },
});
const buildHash = crypto
  .createHash("sha256")
  .update(await fs.readFile(path.join(root, "preview/index.html")))
  .digest("hex");
const names = process.argv[2] ? [process.argv[2]] : ["chromium", "webkit"],
  records = [];
for (const name of names) {
  const browser = await (name === "webkit" ? webkit : chromium).launch({
    ...(name === "chromium" ? { args: ["--enable-unsafe-swiftshader"] } : {}),
  });
  try {
    for (const variant of [false, true, "dpr3"]) {
      const mobile = variant !== false,
        highDPR = variant === "dpr3";
      const prefix =
        name + "-" + (mobile ? "phone" + (highDPR ? "-dpr3" : "") : "desktop");
      const page = await browser.newPage({
        viewport: mobile
          ? highDPR
            ? { width: 393, height: 852 }
            : { width: 390, height: 844 }
          : { width: 1100, height: 780 },
        deviceScaleFactor: highDPR ? 3 : mobile ? 2 : 1,
        isMobile: mobile,
        hasTouch: mobile,
      });
      const errors = [];
      page.on("pageerror", (e) => errors.push(e.message));
      await installFrameCapture(page);
      await page.addInitScript(() => {
        new MutationObserver(() => {
          const app = document.querySelector(
            ".notebook-app[data-sheet-visible]",
          );
          if (!app || window.__frozeEntrance) return;
          window.__frozeEntrance = true;
          for (const e of app.querySelectorAll(
            ".sheet-panel,.notebook-toolbar",
          )) {
            getComputedStyle(e).transform;
            for (const animation of e.getAnimations()) {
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
      await page.addInitScript(() => {
        const proto = WebGLRenderingContext.prototype,
          names = new WeakMap(),
          location = proto.getUniformLocation,
          set = proto.uniform1f;
        proto.getUniformLocation = function (program, name) {
          const value = location.call(this, program, name);
          if (value) names.set(value, name);
          return value;
        };
        proto.uniform1f = function (location, value) {
          if (location && names.get(location) === "blurProgress")
            window.__shaderProgress = value;
          return set.call(this, location, value);
        };
        const original = WebGLRenderingContext.prototype.texImage2D;
        WebGLRenderingContext.prototype.texImage2D = function (...args) {
          if (args[5] instanceof HTMLCanvasElement) {
            // Snapshot the pixels actually uploaded; the staging canvas may be
            // repainted while a newer text capture waits behind the atomic swap.
            const copy = document.createElement("canvas");
            copy.width = args[5].width;
            copy.height = args[5].height;
            copy.getContext("2d").drawImage(args[5], 0, 0);
            window.__graphSource = copy;
            window.__graphTextAtUpload = [
              ...document.querySelectorAll(
                ".graph-node-label,.graph-group-label,.graph-edge-label",
              ),
            ]
              .map((e) => e.textContent)
              .join("|");
            window.__graphCameraAtUpload = JSON.stringify(
              window.notebookDebug?.camera,
            );
          }
          return original.apply(this, args);
        };
      });
      await page.goto("http://127.0.0.1:4178/?revision=shared-scene");
      await page.waitForFunction(
        () =>
          window.notebookDebug &&
          document.querySelector("[data-refracted=true]"),
      );
      await page.addStyleTag({
        content:
          ".graph-node-label{color:#ff00ff!important}.graph-group-label,.graph-edge-label{fill:#ff00ff!important}",
      });
      await page.evaluate(() => {
        const c = window.notebookDebug;
        // Freeze both body physics and cosmetic port motion for the layout comparison.
        // Production keeps both running; the interaction suite checks that separately.
        c.engine.step = () => {};
        window.__routingFrame = c.frame.bind(c);
        c.command(() => {
          for (const edge of Object.values(c.document.edges))
            if (edge.label) edge.label += ".";
          c.document.objects.n2.label = "A second clue.";
          c.document.objects.n4.label = "A conclusion.";
          c.document.edges.e2.label = "supports.";
          c.document.objects.n1.label = "One line title";
          c.document.objects.n3.label = "Another one line";
          c.document.objects.g1.label = "Evidence along the curve";
          c.document.edges.e1.label = "suggests an explanation";
        });
      });
      await page.waitForFunction(
        () => !document.querySelector("[data-glass-source-pending]"),
      );
      await page.waitForFunction(() => {
        const label = document.querySelector(
          '[data-edge="e1"] .graph-edge-label',
        );
        return (
          label?.textContent === "suggests an explanation" &&
          !document.querySelector("[data-glass-source-pending]")
        );
      });
      await page.waitForTimeout(200);
      // Fix the completed route geometry as well as the body positions. Even dt=0
      // projects cosmetic ports onto their brackets; it is not a routing freeze.
      await page.evaluate(() => {
        window.notebookDebug.frame = () => {};
      });
      await page.waitForFunction(
        () =>
          window.__graphTextAtUpload?.includes("Evidence along the curve") &&
          window.__graphTextAtUpload?.includes("Another one line") &&
          !document.querySelector("[data-glass-source-pending]"),
      );
      const snapshot = () =>
        page.evaluate(() => ({
          camera: { ...window.notebookDebug.camera },
          size: [window.notebookDebug.width, window.notebookDebug.height],
          labels: [
            ...document.querySelectorAll(
              ".graph-node-label,.graph-group-label,.graph-edge-label",
            ),
          ]
            .filter((e) => e.textContent)
            .map((e) => ({
              text: e.textContent,
              kind: e.getAttribute("class"),
              rect: e.getBoundingClientRect().toJSON(),
            })),
          faces: [...document.querySelectorAll(".graph-node-face")].map((e) => [
            e.getBoundingClientRect().width,
            e.getBoundingClientRect().height,
          ]),
          paths: [...document.querySelectorAll(".graph-group-label-path")].map(
            (e) => e.getAttribute("d"),
          ),
        }));
      const before = await snapshot();
      await captureFrame(page, {
        path: path.join(out, prefix + "-native.png"),
      });
      const saveSource = async (suffix) => {
        const data = await page.evaluate(() =>
          window.__graphSource.toDataURL(),
        );
        await fs.writeFile(
          path.join(out, prefix + suffix + ".png"),
          Buffer.from(data.split(",")[1], "base64"),
        );
      };
      await saveSource("-texture");
      await page.getByRole("button", { name: "File", exact: true }).click();
      await page.waitForFunction(() =>
        document.querySelector("[data-progressive-blur=true]"),
      );
      const phases = [];
      for (const time of [0, 80, 180, 320]) {
        await page.evaluate((time) => {
          for (const element of document.querySelectorAll(
            ".sheet-panel,.notebook-toolbar",
          ))
            for (const animation of element.getAnimations()) {
              animation.pause();
              animation.currentTime = time;
            }
        }, time);
        await page.waitForFunction(
          () => {
            const host = document
                .querySelector(".ds-sheet")
                .getBoundingClientRect(),
              panel = document
                .querySelector(".sheet-panel")
                .getBoundingClientRect(),
              mobile = matchMedia("(max-width:700px)").matches;
            const offset = mobile ? panel.y - host.y : panel.x - host.x,
              extent = mobile ? panel.height : panel.width + 24;
            const progress = Math.max(0, Math.min(1, 1 - offset / extent));
            return Math.abs(window.__shaderProgress - progress) < 0.0001;
          },
          undefined,
          { timeout: 30000 },
        );
        assert.deepEqual(
          await snapshot(),
          before,
          prefix + " native graph layout shifted during modal",
        );
        await captureFrame(page, {
          path: path.join(out, prefix + "-modal-" + time + ".png"),
        });
        phases.push(
          await page.evaluate(() => {
            const canvas = document.querySelector(".modal-shader-background");
            const data = canvas
              .getContext("2d")
              .getImageData(0, 0, canvas.width, canvas.height).data;
            let alpha = 0;
            for (let i = 3; i < data.length; i += 4) alpha += data[i];
            return {
              width: canvas.width,
              height: canvas.height,
              alpha,
              panel: document
                .querySelector(".sheet-panel")
                .getBoundingClientRect()
                .toJSON(),
            };
          }),
        );
      }
      assert.equal(
        phases[0].alpha,
        0,
        prefix + " zero-progress overlay should be transparent",
      );
      assert.ok(
        phases[1].alpha > 0 && phases.at(-1).alpha > 0,
        prefix + " progressive blur must actually render",
      );
      const coverage = await page.evaluate(() => {
        const canvas = document.querySelector(".modal-shader-background"),
          r = canvas.getBoundingClientRect(),
          panel = document
            .querySelector(".sheet-panel")
            .getBoundingClientRect();
        return {
          canvas: r.toJSON(),
          panel: panel.toJSON(),
          innerHeight,
          toolbar: getComputedStyle(document.querySelector(".notebook-toolbar"))
            .visibility,
        };
      });
      assert.equal(coverage.toolbar, "hidden");
      if (mobile) {
        assert.ok(Math.abs(coverage.panel.bottom - coverage.innerHeight) < 1);
        assert.ok(coverage.canvas.bottom <= coverage.panel.top + 35);
      } else
        assert.ok(
          coverage.canvas.left > 0,
          "Zero-blur left region should retain the native DOM",
        );
      await page.getByRole("button", { name: "Close", exact: true }).click();
      await page.waitForSelector(".ds-sheet", { state: "detached" });
      await page.waitForTimeout(400);
      assert.deepEqual(await snapshot(), before);
      await page.evaluate(() => {
        const c = window.notebookDebug;
        // The modal comparison is finished. Re-route around the expanded face,
        // so the wrapping fixture does not compare text occluded by a stale edge.
        c.frame = window.__routingFrame;
        c.command(() => {
          c.document.objects.n3.label =
            "A deliberately long label that wraps onto multiple lines in its native layout";
          // Keep the expanded face clear of edge-label glyphs. Occlusion at a
          // rasterized silhouette tests shape antialiasing, not text placement.
          c.document.layout.positions.g1 = [-400, -35];
          c.document.layout.positions.n3 = [200, -35];
          c.document.layout.positions.n4 = [650, 145];
        });
      });
      await page.waitForFunction(
        () =>
          window.__graphTextAtUpload?.includes("A deliberately long label") &&
          !document.querySelector("[data-glass-source-pending]"),
      );
      await page.evaluate(async () => {
        const c = window.notebookDebug;
        c.fit();
        for (let i = 0; i < 3; i++) await new Promise(requestAnimationFrame);
        c.frame = () => {};
      });
      await page.waitForFunction(
        () =>
          window.__graphCameraAtUpload ===
            JSON.stringify(window.notebookDebug.camera) &&
          !document.querySelector("[data-glass-source-pending]"),
      );
      const wrapped = await snapshot();
      await captureFrame(page, {
        path: path.join(out, prefix + "-wrapped-native.png"),
      });
      await saveSource("-wrapped-texture");
      assert.deepEqual(errors, []);
      const record = {
        build: buildHash,
        prefix,
        before,
        wrapped,
        phases,
        coverage,
        errors,
        physicalIOS: false,
      };
      records.push(record);
      await fs.writeFile(
        path.join(out, prefix + ".json"),
        JSON.stringify(record, null, 2),
      );
      console.log(
        "PASS " +
          prefix +
          " native layout, real blur pixels, transparent zero region and wrapped text",
      );
      await page.close();
    }
  } finally {
    await browser.close();
  }
  // Isolate numeric fixtures from the high-DPR screenshot process and its GPU resources.
  // Numeric check against a direct variable Gaussian, not against another implementation layer.
  for (const dense of [false, true]) {
    const kernelBrowser = await (name === "webkit" ? webkit : chromium).launch({
      ...(name === "chromium" ? { args: ["--enable-unsafe-swiftshader"] } : {}),
    });
    try {
      const page = await kernelBrowser.newPage({
        viewport: { width: 512, height: 192 },
      });
      if (dense)
        await page.addInitScript(() => {
          const original = WebGLRenderingContext.prototype.getExtension;
          WebGLRenderingContext.prototype.getExtension = function (name) {
            return name === "OES_texture_half_float"
              ? null
              : original.call(this, name);
          };
        });
      await page.goto("http://127.0.0.1:4178/qa/shared-rendering/runtime.mjs");
      const kernel = await page.evaluate(async () => {
        const { GlassBackdrop } =
          await import("/qa/shared-rendering/runtime.mjs");
        document.body.innerHTML = "";
        document.documentElement.dataset.transparency = "normal";
        const host = document.createElement("div"),
          canvas = document.createElement("canvas");
        canvas.style.position = "fixed";
        host.append(canvas);
        document.body.append(host);
        const b = new GlassBackdrop();
        const hidden = document.createElement("div"),
          hiddenCanvas = document.createElement("canvas");
        hidden.style.display = "none";
        hidden.append(hiddenCanvas);
        document.body.append(hidden);
        b.register(canvas, "modal", () => ({
          rectangle: new DOMRect(480, 0, 32, 192),
          fieldRectangle: new DOMRect(400, 0, 112, 192),
          progress: 1,
          axis: "x",
          radius: 0,
          bottomSquare: false,
          colour: [28, 28, 30],
        }));
        const unregisterHidden = b.register(hiddenCanvas, "modal", () => null);
        b.update(
          512,
          192,
          performance.now(),
          (ctx) => {
            ctx.fillStyle = "#fff";
            ctx.fillRect(366, 60, 2, 64);
          },
          "impulse",
        );
        const rect = canvas.getBoundingClientRect(),
          pixels = canvas
            .getContext("2d")
            .getImageData(0, 0, canvas.width, canvas.height);
        const samples = [];
        for (const x of [350, 360, 365, 366, 367, 372, 380]) {
          const value =
            pixels.data[(91 * canvas.width + Math.floor(x - rect.x)) * 4];
          const start = 400 - Math.min(320, 512 * 0.24),
            end = 400 + 22.4,
            t = Math.max(0, Math.min(1, (x + 0.5 - start) / (end - start))),
            p = t * t * (3 - 2 * t),
            sigma = 12 * p;
          let total = 0,
            h = 0,
            v = 0;
          for (
            let i = -Math.floor(3 * sigma);
            i <= Math.floor(3 * sigma);
            i++
          ) {
            const weight = Math.exp(-0.5 * (i / sigma) ** 2);
            total += weight;
            if (x + i >= 366 && x + i < 368) h += weight;
            if (91 + i >= 60 && 91 + i < 124) v += weight;
          }
          const linear = ((h * v) / (total * total)) * (1 - 0.3 * p),
            expected =
              255 *
              (linear <= 0.0031308
                ? 12.92 * linear
                : 1.055 * linear ** (1 / 2.4) - 0.055);
          samples.push({
            x,
            value,
            expected,
            error: Math.abs(value - expected),
          });
        }
        // Async text captures must retain a complete image, then swap on readiness.
        const original = canvas
          .getContext("2d")
          .getImageData(0, 0, canvas.width, canvas.height).data;
        b.invalidate();
        b.update(512, 192, performance.now(), () => false, "pending");
        const held = canvas
          .getContext("2d")
          .getImageData(0, 0, canvas.width, canvas.height).data;
        const retained = original.every((v, i) => v === held[i]);
        const activeWhilePending =
          host.dataset.progressiveBlur === "true" &&
          host.hasAttribute("data-glass-source-pending") &&
          hidden.hasAttribute("data-glass-source-pending");
        b.invalidate();
        b.update(
          512,
          192,
          performance.now(),
          (ctx) => {
            ctx.fillStyle = "#f00";
            ctx.fillRect(366, 60, 2, 64);
          },
          "pending",
        );
        const replacement = canvas
          .getContext("2d")
          .getImageData(0, 0, canvas.width, canvas.height).data;
        const swapped =
          !host.hasAttribute("data-glass-source-pending") &&
          !hidden.hasAttribute("data-glass-source-pending") &&
          replacement.some((v, i) => v !== original[i]);
        const result = {
          atomicCapture: { retained, activeWhilePending, swapped },
          samples,
          fallback: b.fallbackReason,
          kernel: b.halfFloatType ? "linear-paired" : "srgb-dense",
        };
        unregisterHidden();
        b.dispose();
        return result;
      });
      assert.equal(kernel.fallback, "");
      assert.deepEqual(kernel.atomicCapture, {
        retained: true,
        activeWhilePending: true,
        swapped: true,
      });
      assert.ok(
        kernel.samples.every((s) => s.error < 4),
        JSON.stringify(kernel),
      );
      await fs.writeFile(
        path.join(out, name + (dense ? "-dense" : "-linear") + "-kernel.json"),
        JSON.stringify(kernel, null, 2),
      );
      console.log(
        "PASS " +
          name +
          " " +
          (dense ? "dense fallback" : "available optimized kernel") +
          " variable Gaussian matches direct numeric reference",
      );
      await page.close();
    } finally {
      await kernelBrowser.close();
    }
  }
}
const compare = spawnSync(
  "python",
  [
    path.join(root, "scripts/compare-graph-labels.py"),
    out,
    ...records.map((r) => r.prefix),
  ],
  { encoding: "utf8" },
);
console.log(compare.stdout);
if (compare.status !== 0)
  throw Error(compare.stderr || "Label geometry comparison failed");

const figures = records
  .map((r) => {
    const image = (file, caption) =>
      '<figure><a href="' +
      file +
      '"><img loading="lazy" src="' +
      file +
      '"></a><figcaption>' +
      caption +
      "</figcaption></figure>";
    return (
      "<section><h2>" +
      r.prefix +
      "</h2><p>Native positions, dimensions and paths remain identical through opening and closing. Click a capture to inspect its full resolution.</p>" +
      image(
        r.prefix + "-comparison.png",
        "Native graph / shared texture / amplified difference",
      ) +
      image(
        r.prefix + "-wrapped-comparison.png",
        "Wrapped native labels / shared texture / amplified difference",
      ) +
      '<div class="phases">' +
      [0, 80, 180, 320]
        .map((t) =>
          image(r.prefix + "-modal-" + t + ".png", "Modal " + t + "ms"),
        )
        .join("") +
      "</div></section>"
    );
  })
  .join("");
await fs.writeFile(
  path.join(out, "index.html"),
  '<!doctype html><meta name="viewport" content="width=device-width,initial-scale=1"><title>Shared rendering audit</title><style>body{background:#080808;color:#eee;font:15px system-ui;margin:24px}p,figcaption{color:#aaa}img{width:100%;background:#000}figure{margin:16px 0}.phases{display:flex;gap:16px;overflow:auto}.phases figure{flex:0 0 280px}.phases img{height:340px;object-fit:contain}code{overflow-wrap:anywhere}</style><h1>Shared native layout and true progressive blur</h1><p>Chromium and WebKit desktop/phone automation. Magenta is a test-only ink mask. Differences allow antialiasing, not rewrapping or shifted anchors. These are not physical iOS captures.</p><p>Build <code>' +
    buildHash +
    "</code></p>" +
    figures,
);
