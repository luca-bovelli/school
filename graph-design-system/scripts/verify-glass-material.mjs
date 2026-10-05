import { installFrameCapture, captureFrame } from "./browserFrameCapture.mjs";
import fs from "node:fs/promises";
import path from "node:path";
import crypto from "node:crypto";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const directory = path.join(root, "preview/qa/glass-material");
await fs.mkdir(directory, { recursive: true });
const moduleRoot =
  process.env.GRAPH_DS_MODULE_ROOT || path.join(root, "node_modules");
const browserModules =
  process.env.GRAPH_DS_BROWSER_MODULE_ROOT || path.join(root, "node_modules");
const require = createRequire(path.join(browserModules, "../package.json"));
const esbuild = createRequire(path.join(moduleRoot, "../package.json"))(
  "esbuild",
);
const result = await esbuild.build({
  entryPoints: [path.join(root, "src/materials/glass/index.ts")],
  bundle: true,
  write: false,
  format: "esm",
  target: ["es2022"],
  loader: { ".glsl": "text" },
});
const runtime = result.outputFiles[0].text;
await fs.writeFile(path.join(directory, "runtime.mjs"), runtime);
const { chromium, webkit } = require("playwright");
const name = process.argv[2] || "chromium",
  engine = name === "webkit" ? webkit : chromium;
const browser = await engine.launch({
  headless: true,
  ...(name === "chromium" ? { args: ["--enable-unsafe-swiftshader"] } : {}),
});
const report = {
  engine: name,
  buildSHA256: crypto
    .createHash("sha256")
    .update(await fs.readFile(path.join(root, "preview/index.html")))
    .digest("hex"),
  checks: [],
  errors: [],
  screenshots: [],
};
function check(name, pass, detail) {
  report.checks.push({ name, pass: !!pass, detail });
  console.log(
    (pass ? "PASS " : "FAIL ") + name + " " + JSON.stringify(detail ?? ""),
  );
}
async function screenshot(page, label) {
  // Material readiness can precede the native menu/dialog opening animation.
  await page.waitForTimeout(400);
  const file = name + "-" + label + ".png";
  await captureFrame(page, { path: path.join(directory, file) });
  report.screenshots.push(file);
}
try {
  const page = await browser.newPage({
    viewport: { width: 1440, height: 1000 },
    deviceScaleFactor: 1,
  });
  await installFrameCapture(page);
  page.on("pageerror", (error) => report.errors.push(String(error)));
  await page.route("**/qa/glass-material/runtime.mjs", (route) =>
    route.fulfill({ body: runtime, contentType: "application/javascript" }),
  );
  await page.goto("http://127.0.0.1:4178/?revision=css-glass-material");
  await page.waitForFunction(
    () =>
      window.notebookDebug &&
      document.querySelectorAll(".notebook-toolbar [data-refracted=true]")
        .length === 3,
    undefined,
    { timeout: 45000 },
  );
  await page.evaluate(() => document.fonts.ready);
  await page.evaluate(async () => {
    window.materialAPI = await import("/qa/glass-material/runtime.mjs");
  });
  check(
    "Frozen screenshot preset",
    await page.evaluate(() => {
      const p = materialAPI.GLASS_PRESET;
      return (
        Object.isFrozen(p) &&
        p.shapeN === 2 &&
        p.capFlatness === 0.8 &&
        p.lightingZScale === 0.04 &&
        p.indexOfRefraction === 1.46 &&
        p.surfaceRoughness === 0.01 &&
        p.lightingBrightness === 1 &&
        p.overlayOpacity === 0.42 &&
        p.overlayColour.every((c) => c === 76 / 255) &&
        p.backgroundGap === 0
      );
    }),
  );
  check(
    "Default toolbar uses shared material",
    (await page.locator(".notebook-toolbar [data-refracted=true]").count()) ===
      3,
  );
  check(
    "Pure black matte graph",
    await page.evaluate(
      () =>
        getComputedStyle(document.querySelector(".graph-canvas"))
          .backgroundColor === "rgb(0, 0, 0)" &&
        !document.querySelector(".graph-node .glass-refraction"),
    ),
  );
  await screenshot(page, "editor-default");
  await page.evaluate(() => {
    const button = document.createElement("button");
    button.id = "material-probe";
    button.className = "glass-material";
    button.style.cssText =
      "position:fixed;left:70px;top:100px;width:320px;height:80px;border-radius:40px;z-index:80;color:white;font:17px system-ui";
    button.textContent = "CSS glass material";
    window.materialClicks = 0;
    button.onclick = () => window.materialClicks++;
    document.body.append(button);
  });
  await page.waitForFunction(
    () =>
      document.getElementById("material-probe")?.dataset.refracted === "true",
  );
  const geometry = await page.evaluate(() =>
    materialAPI.measureGlassGeometry(document.getElementById("material-probe")),
  );
  check(
    "CSS supplies geometry and brightness",
    geometry.width === 320 &&
      geometry.height === 80 &&
      geometry.radius === 40 &&
      geometry.lightingBrightness === 1,
    geometry,
  );
  check(
    "One automatic canvas",
    (await page.locator("#material-probe > canvas").count()) === 1,
  );
  check(
    "Shader owns the contour",
    await page.evaluate(
      () =>
        getComputedStyle(document.querySelector("#material-probe canvas"))
          .borderRadius === "0px",
    ),
  );
  await page.click("#material-probe");
  check(
    "Native click remains active",
    await page.evaluate(() => materialClicks === 1),
  );
  const capture = () =>
    page.evaluate(() =>
      document.querySelector("#material-probe canvas").toDataURL(),
    );
  const original = await capture();
  await page.evaluate(() =>
    document
      .getElementById("material-probe")
      .style.setProperty("--glass-lighting-brightness", "0"),
  );
  await page.waitForFunction(
    (original) =>
      document.querySelector("#material-probe canvas").toDataURL() !== original,
    original,
  );
  check("Brightness change rerenders without scene changes", true);
  const dark = await capture();
  await page.evaluate(() =>
    document
      .getElementById("material-probe")
      .style.setProperty("--glass-lighting-brightness", "1"),
  );
  await page.waitForFunction(
    (dark) =>
      document.querySelector("#material-probe canvas").toDataURL() !== dark,
    dark,
  );
  await page.evaluate(() => {
    const e = document.getElementById("material-probe");
    e.style.width = "240px";
    e.style.height = "60px";
    e.style.borderRadius = "12px";
  });
  await page.waitForFunction(
    () =>
      document.querySelector("#material-probe canvas").width === 240 &&
      document.querySelector("#material-probe canvas").height === 60,
  );
  const radius12 = await capture();
  await page.evaluate(
    () =>
      (document.getElementById("material-probe").style.borderRadius = "30px"),
  );
  await page.waitForFunction(
    (radius12) =>
      document.querySelector("#material-probe canvas").toDataURL() !== radius12,
    radius12,
  );
  check("Size and radius changes update the shader", true);
  await page.evaluate(
    () =>
      (document.getElementById("material-probe").textContent =
        "Updated native label"),
  );
  await page.waitForFunction(
    () =>
      document.querySelector("#material-probe canvas") &&
      document.getElementById("material-probe").dataset.refracted === "true",
  );
  check(
    "Canvas recovers after native content replacement",
    (await page.locator("#material-probe > canvas").count()) === 1,
  );
  await screenshot(page, "css-object");
  await page.evaluate(() => {
    const e = document.getElementById("material-probe");
    e.className = "";
    window.removedMaterialCanvas = e.querySelector("canvas");
  });
  await page.waitForFunction(
    () => !document.querySelector("#material-probe canvas"),
  );
  check(
    "Removing the class unregisters the material",
    await page.evaluate(
      () => !document.getElementById("material-probe").dataset.refracted,
    ),
  );
  await page.evaluate(() => {
    const e = document.getElementById("material-probe");
    e.dataset.material = "glass";
  });
  await page.waitForFunction(
    () =>
      document.getElementById("material-probe").dataset.refracted === "true",
  );
  check(
    "Data attribute provides the same material",
    (await page.locator("#material-probe > canvas").count()) === 1,
  );
  await page.evaluate(() => document.getElementById("material-probe").remove());
  await page.evaluate(() => {
    const c = window.notebookDebug,
      id = Object.keys(c.document.objects).find(
        (id) => c.document.objects[id].type === "node",
      );
    c.select([id]);
    c.show({ kind: "menu", point: [550, 600], item: id });
  });
  await page.waitForFunction(() =>
    document.querySelector(".context-menu [data-refracted=true]"),
  );
  check("Context menu shares the material", true);
  await screenshot(page, "node-menu");
  await page.evaluate(() => window.notebookDebug.show({ kind: "editor" }));
  await page.waitForFunction(() =>
    document.querySelector(".notebook-sheet[open][data-progressive-blur=true]"),
  );
  await page.waitForFunction(() =>
    document.querySelector(".sheet-header [data-refracted=true]"),
  );
  check("Dialog blur and glass button coexist", true);
  await screenshot(page, "add-node");
  await page.evaluate(() => {
    window.notebookDebug.show(null);
    document.documentElement.dataset.transparency = "reduce";
  });
  await page.waitForFunction(
    () => document.querySelectorAll("[data-refracted=true]").length === 0,
  );
  check("Reduced transparency disables shader surfaces", true);
  await page.evaluate(
    () => (document.documentElement.dataset.transparency = "normal"),
  );
  await page.waitForFunction(
    () =>
      document.querySelectorAll(".notebook-toolbar [data-refracted=true]")
        .length === 3,
  );
  check("Transparency can be restored", true);
  check(
    "No shader fallback",
    (await page.locator("[data-glass-fallback]").count()) === 0,
  );
  const mobile = await browser.newPage({
    viewport: { width: 390, height: 844 },
    deviceScaleFactor: 1,
    isMobile: true,
    hasTouch: true,
  });
  await installFrameCapture(mobile);
  mobile.on("pageerror", (error) => report.errors.push(String(error)));
  await mobile.goto("http://127.0.0.1:4178/?revision=css-glass-material");
  await mobile.waitForFunction(
    () =>
      window.notebookDebug &&
      document.querySelectorAll(".notebook-toolbar [data-refracted=true]")
        .length === 3,
    undefined,
    { timeout: 45000 },
  );
  check(
    "Mobile remains one scrollable toolbar row",
    await mobile.evaluate(() => {
      const t = document.querySelector(".notebook-toolbar");
      return (
        getComputedStyle(t).flexWrap === "nowrap" &&
        t.scrollWidth > t.clientWidth &&
        document.documentElement.scrollWidth === innerWidth
      );
    }),
  );
  await screenshot(mobile, "phone");
  await mobile.evaluate(() => window.notebookDebug.show({ kind: "editor" }));
  await mobile.waitForFunction(() =>
    document.querySelector(".notebook-sheet[open][data-progressive-blur=true]"),
  );
  await screenshot(mobile, "phone-add-node");
  check(
    "Mobile dialog shader renders",
    (await mobile.locator("[data-glass-fallback]").count()) === 0,
  );
  check("No browser errors", report.errors.length === 0, report.errors);
} finally {
  await fs.writeFile(
    path.join(directory, name + "-manifest.json"),
    JSON.stringify(report, null, 2),
  );
  await browser.close();
}
if (report.checks.some((c) => !c.pass) || report.errors.length)
  process.exitCode = 1;
