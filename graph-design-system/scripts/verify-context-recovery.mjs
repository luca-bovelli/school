import crypto from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const build = crypto
  .createHash("sha256")
  .update(await fs.readFile(path.join(root, "preview/index.html")))
  .digest("hex");
const modules =
  process.env.GRAPH_DS_MODULE_ROOT || path.join(root, "node_modules");
const engines =
  process.env.GRAPH_DS_BROWSER_MODULE_ROOT || path.join(root, "node_modules");
const esbuild = createRequire(path.join(modules, "../package.json"))("esbuild");
const { chromium, webkit } = createRequire(
  path.join(engines, "../package.json"),
)("playwright");
const engine = process.argv[2] || "chromium";
const folder = path.join(root, "preview/qa/interaction-polish");
const runtime = path.join(folder, "recovery-runtime.mjs");
await esbuild.build({
  entryPoints: [path.join(root, "src/rendering/glass/index.ts")],
  bundle: true,
  format: "esm",
  loader: { ".glsl": "text" },
  outfile: runtime,
});
const browser = await (engine === "webkit" ? webkit : chromium).launch({
  headless: true,
  ...(engine === "chromium" ? { args: ["--enable-unsafe-swiftshader"] } : {}),
});
const checks = [],
  errors = [];
const check = (name, pass, detail) => {
  checks.push({ name, pass: !!pass, detail });
  console.log(
    (pass ? "PASS " : "FAIL ") + name + " " + JSON.stringify(detail ?? ""),
  );
};
try {
  const page = await browser.newPage({ viewport: { width: 800, height: 600 } });
  page.setDefaultTimeout(90000);
  page.on("pageerror", (e) => errors.push(String(e)));
  await page.goto(
    "http://127.0.0.1:4178/qa/interaction-polish/recovery-runtime.mjs",
    { waitUntil: "domcontentloaded", timeout: 90000 },
  );
  await page.setContent(
    '<html data-transparency="normal"><body style="margin:0;background:black"><div style="position:absolute;left:100px;top:100px;width:240px;height:60px;border-radius:20px"><canvas></canvas></div></body></html>',
  );
  const initial = await page.evaluate(async () => {
    const { GlassBackdrop } =
      await import("/qa/interaction-polish/recovery-runtime.mjs");
    let simulate = true;
    const link = WebGLRenderingContext.prototype.linkProgram;
    WebGLRenderingContext.prototype.linkProgram = function (p) {
      link.call(this, p);
      if (simulate) {
        simulate = false;
        window.__loseExtension = this.getExtension("WEBGL_lose_context");
        if (!window.__loseExtension)
          throw Error("Context-loss extension unavailable");
        window.__loseExtension.loseContext();
      }
    };
    const b = (window.__recoveryBackdrop = new GlassBackdrop()),
      canvas = document.querySelector("canvas");
    b.register(canvas);
    b.update(
      800,
      600,
      performance.now(),
      (ctx) => {
        ctx.fillStyle = "white";
        ctx.fillRect(100, 120, 240, 15);
      },
      "initial",
    );
    window.__originalOutput = b.output;
    return {
      failed: b.failed,
      reason: b.fallbackReason,
      visible: canvas.parentElement.dataset.glassFallback,
    };
  });
  check(
    "A loss during shader linking activates the readable fallback",
    initial.failed && initial.reason.includes("context lost"),
    initial,
  );
  await page.waitForTimeout(250);
  await page.evaluate(() => window.__loseExtension.restoreContext());
  await page.waitForFunction(() => window.__recoveryBackdrop.failed === false);
  const restored = await page.evaluate(() => {
    const b = window.__recoveryBackdrop,
      canvas = document.querySelector("canvas");
    b.update(
      800,
      600,
      performance.now(),
      (ctx) => {
        ctx.fillStyle = "white";
        ctx.fillRect(100, 120, 240, 15);
      },
      "restored",
    );
    return {
      sameCanvas: b.output === window.__originalOutput,
      lost: b.gl?.isContextLost(),
      refracted: canvas.parentElement.dataset.refracted,
      fallback: canvas.parentElement.dataset.glassFallback,
    };
  });
  check(
    "Restoration reuses the original canvas and context",
    restored.sameCanvas && restored.lost === false,
    restored,
  );
  check(
    "Restoration rebuilds the shader and clears the surface fallback",
    restored.refracted === "true" && !restored.fallback,
    restored,
  );
  check("No browser exceptions", errors.length === 0, errors);
} catch (e) {
  errors.push(String(e.stack || e));
  check("Recovery run completed", false, String(e));
} finally {
  await browser.close();
  await fs.writeFile(
    path.join(folder, engine + "-recovery.json"),
    JSON.stringify({ engine, build, checks, errors }, null, 2),
  );
}
if (checks.some((c) => !c.pass) || errors.length) process.exitCode = 1;
