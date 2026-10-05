import fs from "node:fs/promises";
import path from "node:path";
import crypto from "node:crypto";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), ".."),
  directory = path.join(root, "preview/qa/refinements");
await fs.mkdir(directory, { recursive: true });
const moduleRoot =
    process.env.GRAPH_DS_MODULE_ROOT || path.join(root, "node_modules"),
  require = createRequire(path.join(moduleRoot, "../package.json"));
await require("esbuild").build({
  loader: { ".glsl": "text" },
  entryPoints: [path.join(root, "src/primitives/GlassRefraction.tsx")],
  bundle: true,
  format: "esm",
  outfile: path.join(root, "preview/qa/optical-runtime.mjs"),
  nodePaths: [moduleRoot],
  jsx: "automatic",
  define: { "process.env.NODE_ENV": '"production"' },
});
const browserRequire = createRequire(
    path.join(
      process.env.GRAPH_DS_BROWSER_MODULE_ROOT || moduleRoot,
      "../package.json",
    ),
  ),
  { chromium, webkit } = browserRequire("playwright");
const manifest = {
  date: new Date().toISOString(),
  buildSHA256: crypto
    .createHash("sha256")
    .update(await fs.readFile(path.join(root, "preview/index.html")))
    .digest("hex"),
  checks: [],
  frames: [],
  errors: [],
};
const opticsOnly = process.argv.includes("--optics-only");
if (opticsOnly) {
  const previous = JSON.parse(
    await fs.readFile(path.join(directory, "manifest.json"), "utf8"),
  );
  if (
    previous.buildSHA256 !== manifest.buildSHA256 ||
    previous.errors.length ||
    previous.checks.some((c) => !c.pass)
  )
    throw Error("Optical recapture requires a passing current-build baseline");
  manifest.frames = previous.frames.filter(
    (f) =>
      ![
        "optical-stripe",
        "progressive-stripes",
        "progressive-axis-pattern",
      ].includes(f.state),
  );
  manifest.checks = previous.checks.filter(
    (c) =>
      ![
        "Glass convolution",
        "Broad curved bevel",
        "Highlight fades",
        "Actual Gaussian blur",
        "Axis-aligned bright lines",
      ].some((n) => c.name.startsWith(n)),
  );
}
function check(engine, name, pass, detail) {
  manifest.checks.push({ engine, name, pass: !!pass, detail });
  console.log(
    (pass ? "PASS " : "FAIL ") +
      engine +
      " " +
      name +
      (detail ? " " + JSON.stringify(detail) : ""),
  );
}
for (const [engineName, engine] of [
  ["Chromium", chromium],
  ["WebKit", webkit],
]) {
  const browser = await engine.launch({
    headless: true,
    ...(engineName === "Chromium"
      ? { args: ["--enable-unsafe-swiftshader"] }
      : {}),
  });
  try {
    for (const viewport of [
      { width: 1440, height: 1000 },
      { width: 390, height: 844 },
    ].filter(() => !opticsOnly)) {
      const context = await browser.newContext({ viewport }),
        page = await context.newPage();
      page.on("pageerror", (e) =>
        manifest.errors.push({ engine: engineName, message: e.message }),
      );
      await page.goto("http://127.0.0.1:4178/");
      await page.waitForFunction(() => !!window.notebookDebug);
      const capture = async (state) => {
        await page.waitForTimeout(280);
        await page.waitForFunction(() =>
          [...document.querySelectorAll(".notebook-sheet[open]")].every((e) =>
            e.getAnimations().every((a) => a.playState === "finished"),
          ),
        );
        const file =
          engineName.toLowerCase() +
          "-" +
          viewport.width +
          "x" +
          viewport.height +
          "-" +
          state +
          ".png";
        await page.screenshot({ path: path.join(directory, file) });
        const metadata = await page.evaluate(() => {
          const rectangle = (selector) => {
            const el = document.querySelector(selector);
            if (!el) return null;
            const r = el.getBoundingClientRect();
            return { x: r.x, y: r.y, width: r.width, height: r.height };
          };
          return {
            sheet: rectangle(".notebook-sheet[open]"),
            menu: rectangle(".notebook-menu"),
            bar: rectangle(".notebook-toolbar"),
            previewMs: window.notebookDebug.groupPreviewMs,
          };
        });
        manifest.frames.push({
          engine: engineName,
          viewport,
          state,
          file,
          caption: state.replaceAll("-", " "),
          metadata,
        });
      };
      await page.evaluate(() => {
        const c = window.notebookDebug;
        c.engine.step = () => {};
        c.importJSON(
          JSON.stringify({
            schemaVersion: 1,
            objects: {
              outer: { type: "group", parent: null, label: "Research" },
              inner: { type: "group", parent: "outer", label: "Sources" },
              a: { type: "node", parent: "inner", label: "An observation" },
              b: { type: "node", parent: "outer", label: "Another source" },
              d: { type: "node", parent: null, label: "A conclusion" },
            },
            edges: {
              e1: { source: "inner", target: "d", label: "supports" },
              e2: { source: "b", target: "d", label: "" },
            },
            layout: {
              positions: {
                outer: [-140, 0],
                inner: [-60, 0],
                a: [0, 0],
                b: [130, 65],
                d: [220, 0],
              },
            },
            settings: c.document.settings,
          }),
        );
        c.camera = {
          x: innerWidth / 2,
          y: innerHeight * 0.48,
          z: innerWidth < 700 ? 0.55 : 1,
        };
        c.show(null);
        c.message = "";
        c.select([]);
      });
      await capture("nested-default");
      await page.evaluate(() => window.notebookDebug.select(["outer"]));
      await capture("nested-selected");
      await page.evaluate(() => window.notebookDebug.select(["a"]));
      await capture("node-selected");
      const lines = await page.evaluate(() => ({
        group: getComputedStyle(document.querySelector(".graph-group-fill"))
          .strokeDasharray,
        node: getComputedStyle(
          document.querySelector(".graph-node-outline rect"),
        ).strokeDasharray,
        animation: getComputedStyle(
          document.querySelector(".graph-node.selected rect"),
        ).animationName,
        offset: getComputedStyle(
          document.querySelector(".graph-node.selected rect"),
        ).strokeDashoffset,
        edge: getComputedStyle(document.querySelector(".graph-edge"))
          .strokeWidth,
        bracket: [...document.querySelectorAll(".graph-brackets")]
          .map((e) => e.getAttribute("d"))
          .join(" "),
        timing: window.notebookDebug.groupPreviewMs,
      }));
      check(
        engineName,
        "Dotted node and group outlines with clockwise selection",
        lines.group.replaceAll("px", "") === "1, 5" &&
          lines.node.replaceAll("px", "") === "1, 5" &&
          lines.animation === "selected-dots",
        lines,
      );
      const dotState = await page.evaluate(async () => {
        const c = window.notebookDebug;
        const group = document.querySelector(
          '.graph-group[data-object="outer"] .graph-group-fill',
        );
        const node = document.querySelector(".graph-node:not(.selected) rect");
        const nodeDefault = getComputedStyle(node).stroke;
        const selectedWidth = getComputedStyle(
          document.querySelector(".graph-node.selected rect"),
        ).strokeWidth;
        const original = group.getAnimations()[0];
        c.select(["outer"]);
        await new Promise((r) => requestAnimationFrame(r));
        await new Promise((r) => requestAnimationFrame(r));
        const same = group.getAnimations()[0] === original,
          selectedGroup = getComputedStyle(group);
        const groupWidth = selectedGroup.strokeWidth,
          groupDash = selectedGroup.strokeDasharray;
        c.select([]);
        await new Promise((r) => requestAnimationFrame(r));
        const frozen = group.getAnimations()[0]?.currentTime;
        c.select(["outer"]);
        await new Promise((r) => requestAnimationFrame(r));
        const resumed = group.getAnimations()[0]?.currentTime;
        const result = {
          nodeDefault,
          selectedWidth,
          groupWidth,
          groupDash,
          same,
          frozen,
          resumed,
        };
        c.select(["a"]);
        return result;
      });
      check(
        engineName,
        "Unselected nodes have no outline; selection enlarges dots at the same spacing",
        dotState.nodeDefault === "rgba(0, 0, 0, 0)" &&
          dotState.selectedWidth === "2.25px" &&
          dotState.groupWidth === "2.25px" &&
          dotState.groupDash.replaceAll("px", "") === "1, 5",
        dotState,
      );
      check(
        engineName,
        "Group selection preserves its animation and resumes its existing dot phase",
        dotState.same && dotState.resumed >= dotState.frozen,
        dotState,
      );
      const offset = await page
        .locator(".graph-node.selected rect")
        .evaluate((e) => getComputedStyle(e).strokeDashoffset);
      await page.waitForTimeout(180);
      check(
        engineName,
        "Selection dots move along the path",
        offset !==
          (await page
            .locator(".graph-node.selected rect")
            .evaluate((e) => getComputedStyle(e).strokeDashoffset)),
      );
      check(
        engineName,
        "Thicker edges and rounded bracket corners",
        lines.edge === "1.75px" && lines.bracket.includes("Q"),
      );
      check(engineName, "Preview timing is 500ms", lines.timing === 500);
      await page.evaluate(() => {
        const c = window.notebookDebug;
        c.show({
          kind: "menu",
          item: "a",
          point: [innerWidth * 0.45, innerHeight * 0.52],
        });
      });
      await capture("shortcut-menu");
      check(
        engineName,
        "Enter and delete shortcuts use library icons",
        (await page.locator(".notebook-menu kbd .shortcut-icon").count()) === 2,
      );
      await page.keyboard.press("Escape");
      await page.getByRole("button", { name: "New note", exact: true }).click();
      await page.waitForSelector(".notebook-sheet[data-progressive-blur=true]");
      await capture("new-note-progressive");
      const panel = await page.locator(".notebook-sheet").evaluate((e) => {
        const r = e.getBoundingClientRect();
        return {
          x: r.x,
          y: r.y,
          width: r.width,
          height: r.height,
          center: r.y + r.height / 2,
          view: innerHeight,
          filter: getComputedStyle(e, "::backdrop").backdropFilter,
          shader: e.querySelector("canvas").width,
          fallback: e.dataset.glassFallback,
        };
      });
      check(
        engineName,
        "Progressive shader active without CSS blur layers",
        panel.shader > 0 && panel.filter === "none" && !panel.fallback,
        panel,
      );
      await page
        .locator(".notebook-sheet")
        .evaluate((e) => (e.style.transform = "translateY(17px)"));
      await page.waitForFunction(() => {
        const r = document
          .querySelector(".modal-shader-background")
          .getBoundingClientRect();
        return Math.abs(r.x) < 1 && Math.abs(r.y) < 1;
      });
      await capture("progressive-moving-panel");
      const moving = await page
        .locator(".modal-shader-background")
        .boundingBox();
      check(
        engineName,
        "Progressive backdrop remains viewport-aligned when the panel moves",
        Math.abs(moving.x) < 1 &&
          Math.abs(moving.y) < 1 &&
          Math.abs(moving.width - viewport.width) < 1 &&
          Math.abs(moving.height - viewport.height) < 1,
        moving,
      );
      await page
        .locator(".notebook-sheet")
        .evaluate((e) => (e.style.transform = ""));
      if (viewport.width > 700)
        check(
          engineName,
          "Desktop panel is vertically centered",
          Math.abs(panel.center - panel.view / 2) < 1,
          panel,
        );
      await page.keyboard.press("Escape");
      await page.evaluate(() => {
        const c = window.notebookDebug;
        c.document.layout.positions.d = [
          0,
          (innerHeight / 2 - 46) / c.camera.z,
        ];
        c.select(["d"]);
        c.show({
          kind: "menu",
          item: "d",
          point: [innerWidth / 2 - 134, innerHeight - 245],
        });
        c.publish();
      });
      await capture("glass-single-image");
      await page.keyboard.press("Escape");
      await page.evaluate(() => {
        const c = window.notebookDebug;
        c.select(["a"]);
        c.reparent(null);
        c.show(null);
        c.select([]);
        c.document.layout.positions.a = [-300, -130];
        c.document.layout.positions.d = [220, 0];
        c.engine.rebuild();
        c.publish();
      });
      await capture("nested-empty-group");
      const empty = await page.evaluate(() => {
        const p = window.notebookDebug.engine.polygon("inner"),
          x = p.map((p) => p[0]),
          y = p.map((p) => p[1]);
        return {
          width: Math.max(...x) - Math.min(...x),
          height: Math.max(...y) - Math.min(...y),
        };
      });
      check(
        engineName,
        "Empty group keeps the complete placeholder margin",
        Math.abs(empty.width - 144) < 0.01 &&
          Math.abs(empty.height - 84) < 0.01,
        empty,
      );
      check(
        engineName,
        "No horizontal page overflow",
        await page.evaluate(
          () => document.documentElement.scrollWidth === innerWidth,
        ),
      );
      await context.close();
    }
    const page = await browser.newPage({
      viewport: { width: 1000, height: 600 },
    });
    await page.route("**/qa/optical-runtime.mjs", async (route) =>
      route.fulfill({
        contentType: "application/javascript",
        body: await fs.readFile(
          path.join(root, "preview/qa/optical-runtime.mjs"),
          "utf8",
        ),
      }),
    );
    await page.goto("http://127.0.0.1:4178/qa/visual-audit/summary.json");
    await page.setContent(
      '<style>body{margin:0;background:#000}.surface{position:fixed;left:100px;top:200px;width:200px;height:100px;border-radius:20px}canvas{position:absolute;width:100%;height:100%}</style><div class="surface"><canvas></canvas></div>',
    );
    const profile = await page.evaluate(async () => {
      document.documentElement.dataset.transparency = "normal";
      const { GlassBackdrop } = await import("/qa/optical-runtime.mjs"),
        backdrop = new GlassBackdrop(),
        canvas = document.querySelector("canvas");
      backdrop.register(canvas);
      backdrop.update(
        innerWidth,
        innerHeight,
        performance.now(),
        (ctx) => {
          ctx.fillStyle = "#000";
          ctx.fillRect(0, 0, innerWidth, innerHeight);
          ctx.fillStyle = "#fff";
          ctx.fillRect(200, 0, 1, innerHeight);
        },
        "stripe",
      );
      const ctx = canvas.getContext("2d"),
        scale = canvas.width / 200;
      const values = [];
      for (let x = 90; x <= 110; x++)
        values.push(
          ctx.getImageData(Math.floor(x * scale), Math.floor(50 * scale), 1, 1)
            .data[0],
        );
      const peak = Math.max(...values),
        center = values.indexOf(peak);
      let monotonic = true;
      for (let i = 1; i <= center; i++)
        if (values[i] + 1 < values[i - 1]) monotonic = false;
      for (let i = center + 1; i < values.length; i++)
        if (values[i] > values[i - 1] + 1) monotonic = false;
      const top = [],
        bottom = [];
      for (let y = 0; y < 22; y++) {
        top.push(
          ctx.getImageData(Math.floor(65 * scale), Math.floor(y * scale), 1, 1)
            .data[0],
        );
        bottom.push(
          ctx.getImageData(
            Math.floor(65 * scale),
            Math.floor((99 - y) * scale),
            1,
            1,
          ).data[0],
        );
      }
      const interior = ctx.getImageData(
        Math.floor(65 * scale),
        Math.floor(50 * scale),
        1,
        1,
      ).data[0];
      const result = {
        top,
        bottom,
        interior,
        sideCorner: ctx.getImageData(
          Math.floor(6 * scale),
          Math.floor(12 * scale),
          1,
          1,
        ).data[0],
        values,
        monotonic,
        active: canvas.parentElement.dataset.refracted,
        fallback: backdrop.fallbackReason,
      };
      backdrop.dispose();
      return result;
    });
    check(
      engineName,
      "Glass convolution produces one continuous peak, no displaced copies",
      profile.monotonic && profile.active === "true" && !profile.fallback,
      profile,
    );
    check(
      engineName,
      "Broad curved bevel receives normal-driven lighting at both top and bottom",
      profile.top.filter((v) => v > profile.interior + 6).length >= 5 &&
        profile.bottom.filter((v) => v > profile.interior + 6).length >= 5,
      { top: profile.top, bottom: profile.bottom, interior: profile.interior },
    );
    const peak = Math.max(...profile.top) - profile.interior,
      side = profile.sideCorner - profile.interior,
      front = profile.top[8] - profile.interior;
    check(
      engineName,
      "Highlight fades faster toward the viewer than around the side corner",
      side > peak * 0.3 && front < side * 0.15,
      { peak, side, front, sideCorner: profile.sideCorner },
    );
    await page.screenshot({
      path: path.join(
        directory,
        engineName.toLowerCase() + "-optical-stripe.png",
      ),
    });
    manifest.frames.push({
      engine: engineName,
      state: "optical-stripe",
      viewport: { width: 1000, height: 600 },
      file: engineName.toLowerCase() + "-optical-stripe.png",
    });
    const gradient = await page.evaluate(async () => {
      document.body.innerHTML =
        '<div class="notebook-sheet" open style="position:fixed;left:760px;top:24px;width:216px;height:552px"><canvas style="position:absolute;inset:0;width:100vw;height:100vh"></canvas></div>';
      const { GlassBackdrop } = await import("/qa/optical-runtime.mjs"),
        backdrop = new GlassBackdrop(),
        canvas = document.querySelector("canvas");
      backdrop.register(canvas, "modal");
      backdrop.update(
        innerWidth,
        innerHeight,
        performance.now(),
        (ctx) => {
          for (let y = 0; y < innerHeight; y++) {
            ctx.fillStyle = y % 8 < 4 ? "#fff" : "#000";
            ctx.fillRect(0, y, innerWidth, 1);
          }
        },
        "stripes",
      );
      const ctx = canvas.getContext("2d"),
        scale = canvas.width / innerWidth,
        variance = (x) => {
          const values = [];
          for (let y = 50; y < innerHeight - 50; y++)
            values.push(
              ctx.getImageData(
                Math.floor(x * scale),
                Math.floor(y * scale),
                1,
                1,
              ).data[0],
            );
          const mean = values.reduce((a, b) => a + b, 0) / values.length;
          return (
            values.reduce((a, b) => a + (b - mean) ** 2, 0) / values.length
          );
        };
      const result = {
        far: variance(80),
        middle: variance(400),
        near: variance(740),
        active: canvas.parentElement.dataset.progressiveBlur,
        fallback: backdrop.fallbackReason,
      };
      window.opticalBackdrop = backdrop;
      return result;
    });
    check(
      engineName,
      "Actual Gaussian blur grows continuously toward the panel",
      gradient.active === "true" &&
        gradient.far > gradient.middle &&
        gradient.middle > gradient.near &&
        gradient.far > gradient.near * 8 &&
        !gradient.fallback,
      gradient,
    );
    await page.screenshot({
      path: path.join(
        directory,
        engineName.toLowerCase() + "-progressive-stripes.png",
      ),
    });
    manifest.frames.push({
      engine: engineName,
      state: "progressive-stripes",
      viewport: { width: 1000, height: 600 },
      file: engineName.toLowerCase() + "-progressive-stripes.png",
    });
    const axis = await page.evaluate(async () => {
      window.opticalBackdrop.dispose();
      const { GlassBackdrop } = await import("/qa/optical-runtime.mjs");
      const backdrop = new GlassBackdrop(),
        canvas = document.querySelector("canvas");
      backdrop.register(canvas, "modal");
      backdrop.update(
        innerWidth,
        innerHeight,
        performance.now(),
        (ctx) => {
          ctx.fillStyle = "#000";
          ctx.fillRect(0, 0, innerWidth, innerHeight);
          ctx.fillStyle = "#fff";
          ctx.strokeStyle = "#fff";
          ctx.lineWidth = 1;
          ctx.fillRect(0, 200, 750, 1);
          ctx.fillRect(650, 260, 1, 300);
          for (let x = 30; x < 740; x += 48)
            for (let y = 30; y < 130; y += 32) ctx.strokeRect(x, y, 24, 16);
          ctx.fillStyle = "#fff";
          ctx.fillRect(140, 380, 160, 75);
          ctx.fillRect(360, 380, 160, 75);
        },
        "axis-pattern",
      );
      const ctx = canvas.getContext("2d"),
        scale = canvas.width / innerWidth;
      const profile = (vertical) => {
        const values = [];
        for (let k = -40; k <= 40; k++)
          values.push(
            ctx.getImageData(
              Math.floor((vertical ? 740 : 650 + k) * scale),
              Math.floor((vertical ? 200 + k : 300) * scale),
              1,
              1,
            ).data[0],
          );
        const peak = Math.max(...values),
          center = values.indexOf(peak);
        let monotonic = true;
        for (let i = 1; i <= center; i++)
          if (values[i] + 1 < values[i - 1]) monotonic = false;
        for (let i = center + 1; i < values.length; i++)
          if (values[i] > values[i - 1] + 1) monotonic = false;
        return { values, peak, monotonic };
      };
      window.opticalBackdrop = backdrop;
      return {
        horizontal: profile(true),
        vertical: profile(false),
        active: canvas.parentElement.dataset.progressiveBlur,
        fallback: backdrop.fallbackReason,
      };
    });
    check(
      engineName,
      "Axis-aligned bright lines blur into a single smooth peak without sampling-grid copies",
      axis.horizontal.monotonic &&
        axis.vertical.monotonic &&
        axis.horizontal.peak > 0 &&
        axis.vertical.peak > 0 &&
        axis.active === "true" &&
        !axis.fallback,
      axis,
    );
    await page.screenshot({
      path: path.join(
        directory,
        engineName.toLowerCase() + "-progressive-axis-pattern.png",
      ),
    });
    manifest.frames.push({
      engine: engineName,
      state: "progressive-axis-pattern",
      viewport: { width: 1000, height: 600 },
      file: engineName.toLowerCase() + "-progressive-axis-pattern.png",
    });
    await page.close();
  } catch (error) {
    manifest.errors.push({ engine: engineName, message: String(error) });
    console.error(error);
  } finally {
    await browser.close();
  }
}
await fs.writeFile(
  path.join(directory, "manifest.json"),
  JSON.stringify(manifest, null, 2),
);
console.log(
  JSON.stringify({
    frames: manifest.frames.length,
    checks: manifest.checks.length,
    failed: manifest.checks.filter((c) => !c.pass),
    errors: manifest.errors,
  }),
);
if (manifest.errors.length || manifest.checks.some((c) => !c.pass))
  process.exitCode = 1;
