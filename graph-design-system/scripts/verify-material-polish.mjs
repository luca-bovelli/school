import { installFrameCapture, captureFrame } from "./browserFrameCapture.mjs";
import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";
import crypto from "node:crypto";
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const out = path.join(root, "preview/qa/material-polish");
await fs.mkdir(out, { recursive: true });
const modules =
  process.env.GRAPH_DS_MODULE_ROOT || path.join(root, "node_modules");
const browsers =
  process.env.GRAPH_DS_BROWSER_MODULE_ROOT || path.join(root, "node_modules");
const { chromium, webkit } = createRequire(
  path.join(browsers, "../package.json"),
)("playwright");
const esbuild = createRequire(path.join(modules, "../package.json"))("esbuild");
const bundle = await esbuild.build({
  stdin: {
    contents: 'export * from "./src/materials/glass/index.ts";',
    resolveDir: root,
  },
  bundle: true,
  write: false,
  format: "esm",
  target: "es2022",
  loader: { ".glsl": "text" },
});
await fs.writeFile(path.join(out, "runtime.mjs"), bundle.outputFiles[0].text);
const engine = process.argv[2] || "chromium";
const browser = await (engine === "webkit" ? webkit : chromium).launch({
  headless: true,
  ...(engine === "chromium" ? { args: ["--enable-unsafe-swiftshader"] } : {}),
});
const report = {
  engine,
  build: crypto
    .createHash("sha256")
    .update(await fs.readFile(path.join(root, "preview/index.html")))
    .digest("hex"),
  checks: [],
  screenshots: [],
  errors: [],
};
const check = (name, pass, detail) => {
  report.checks.push({ name, pass: !!pass, detail });
  console.log(
    (pass ? "PASS " : "FAIL ") + name + " " + JSON.stringify(detail ?? ""),
  );
};
const shot = async (page, name) => {
  await page.waitForTimeout(450);
  const file = engine + "-" + name + ".png";
  await captureFrame(page, { path: path.join(out, file) });
  report.screenshots.push(file);
};
try {
  const page = await browser.newPage({
    viewport: { width: 1440, height: 1000 },
    deviceScaleFactor: 1,
  });
  await installFrameCapture(page);
  page.on("pageerror", (e) => report.errors.push(String(e)));
  await page.goto("http://127.0.0.1:4178/?revision=tinted-lan");
  await page.waitForFunction(
    () =>
      window.notebookDebug &&
      document.querySelectorAll(".notebook-toolbar [data-refracted=true]")
        .length === 3,
    undefined,
    { timeout: 45000 },
  );
  await page.evaluate(() => document.fonts.ready);
  const colors = await page.evaluate(() => {
    const s = getComputedStyle(document.documentElement);
    return Object.fromEntries(
      [
        "accent",
        "red",
        "green",
        "purple",
        "gold",
        "secondary",
        "muted",
        "surface",
        "graph-selected",
      ].map((k) => [k, s.getPropertyValue("--" + k).trim()]),
    );
  });
  check(
    "Published Apple dark palette",
    colors.accent === "#0091ff" &&
      colors.red === "#ff4245" &&
      colors.green === "#30d158" &&
      colors.purple === "#db34f2" &&
      colors.gold === "#ffd600" &&
      colors.surface === "#1c1c1e",
    colors,
  );
  await shot(page, "editor");
  await page.evaluate(() => {
    const c = notebookDebug,
      objects = { a: { type: "node", parent: null, label: "Origin" } },
      positions = { a: [0, 0] },
      edges = {};
    const names = ["E", "SE", "S", "SW", "W", "NW", "N", "NE"];
    for (let i = 0; i < 8; i++) {
      objects[names[i]] = { type: "node", parent: null, label: names[i] };
      positions[names[i]] = [
        Math.cos((i * Math.PI) / 4) * 280,
        Math.sin((i * Math.PI) / 4) * 280,
      ];
      edges["e" + i] = { source: "a", target: names[i] };
    }
    objects.g = { type: "group", parent: null, label: "Bracket" };
    objects.m = { type: "node", parent: "g", label: "Member" };
    positions.g = [-440, 180];
    positions.m = [0, 0];
    edges.eg = { source: "g", target: "SW" };
    c.importJSON(
      JSON.stringify({
        schemaVersion: 1,
        objects,
        edges,
        layout: { positions },
        settings: {
          spring: "euclidean",
          repulsion: "euclidean",
          gravity: "euclidean",
          speed: 1,
          breathing: 1,
          curves: 1,
        },
      }),
    );
    c.engine.step = () => {};
    c.camera = { x: 720, y: 430, z: 1 };
    c.message = "";
    c.show(null);
    c.select();
    c.publish();
  });
  await page.waitForTimeout(450);
  const distances = await page.evaluate(() => {
    const c = notebookDebug;
    const points = new Map();
    const distance = (id, p) => {
      let poly = points.get(id);
      if (!poly) {
        const el =
          c.document.objects[id].type === "node"
            ? document.querySelector('[data-contour="' + id + '"]')
            : document.querySelector(
                '.graph-group[data-object="' + id + '"] .graph-brackets',
              );
        const length = el.getTotalLength(),
          matrix = el.getScreenCTM();
        poly = Array.from({ length: 513 }, (_, i) => {
          const q = el.getPointAtLength((i / 512) * length);
          return new DOMPoint(q.x, q.y).matrixTransform(matrix);
        });
        points.set(id, poly);
      }
      const q = {
        x: c.camera.x + p[0] * c.camera.z,
        y: c.camera.y + p[1] * c.camera.z,
      };
      let nearest = Infinity;
      for (let i = 1; i < poly.length; i++) {
        const a = poly[i - 1],
          b = poly[i],
          dx = b.x - a.x,
          dy = b.y - a.y;
        const t = Math.max(
          0,
          Math.min(
            1,
            ((q.x - a.x) * dx + (q.y - a.y) * dy) / (dx * dx + dy * dy || 1),
          ),
        );
        nearest = Math.min(
          nearest,
          Math.hypot(q.x - a.x - t * dx, q.y - a.y - t * dy),
        );
      }
      return nearest / c.camera.z;
    };
    return [...c.paths].map(([id, curve]) => ({
      id,
      visible: !!curve.d,
      source: distance(c.document.edges[id].source, curve.at(0)),
      target: distance(c.document.edges[id].target, curve.at(1)),
    }));
  });
  check(
    "Actual rendered node/bracket outlines have uniform 4-unit clearance",
    distances.every(
      (d) =>
        d.visible &&
        Math.abs(d.source - 4) < 0.5 &&
        Math.abs(d.target - 4) < 0.5,
    ),
    distances,
  );
  check(
    "Arrowhead uses an explicit tip and scale",
    await page.evaluate(() => {
      const head = document.querySelector('[data-arrowhead="e0"]');
      return (
        !!head &&
        getComputedStyle(head).strokeWidth === "1.4px" &&
        head.getAttribute("d").startsWith("M ") &&
        !document.querySelector("marker")
      );
    }),
  );
  await shot(page, "arrow-clearance");

  const fixture = await page.evaluate(() => notebookDebug.snapshot());
  await page.evaluate(() => {
    const c = notebookDebug;
    c.select(["a", "g"]);
  });
  const zoomRecords = [];
  for (const zoom of [0.35, 1, 2]) {
    await page.evaluate((z) => {
      notebookDebug.camera = { x: 720, y: 430, z };
      notebookDebug.publish();
    }, zoom);
    await page.waitForFunction((expected) => {
      const paths = [
        document.querySelector('[data-contour="a"]'),
        document.querySelector('.graph-group[data-object="g"] .graph-contour'),
      ];
      return paths.every((p) => {
        p.getBoundingClientRect();
        return Math.abs(p.getScreenCTM().a - expected) < 0.0001;
      });
    }, zoom);
    zoomRecords.push(
      await page.evaluate(() => {
        const c = notebookDebug,
          head = document.querySelector('[data-arrowhead="e0"]');
        const contours = [
          document.querySelector('[data-contour="a"]'),
          document.querySelector(
            '.graph-group[data-object="g"] .graph-contour',
          ),
        ];
        return {
          zoom: c.camera.z,
          headWidth: head.getBBox().width,
          headScreenWidth: head.getBoundingClientRect().width,
          headStroke: getComputedStyle(head).strokeWidth,
          edgeWidth: getComputedStyle(document.querySelector(".graph-edge"))
            .strokeWidth,
          contours: contours.map((p) => {
            const s = getComputedStyle(p);
            return {
              width: s.strokeWidth,
              dash: s.strokeDasharray,
              vector: s.vectorEffect,
              scale: p.getScreenCTM().a,
            };
          }),
        };
      }),
    );
    await shot(page, "zoom-" + String(zoom).replace(".", "-"));
  }
  check(
    "Arrowhead geometry follows zoom independently of line thickness",
    zoomRecords.every(
      (r) =>
        Math.abs(r.headWidth - 8) < 0.01 &&
        Math.abs(r.headScreenWidth / r.zoom - 8) < 0.01 &&
        r.headStroke === "1.4px" &&
        r.edgeWidth === "1.75px",
    ),
    zoomRecords,
  );
  check(
    "Nodes and groups share identical screen-space selection dots at every zoom",
    zoomRecords.every((r) =>
      r.contours.every(
        (p) =>
          p.width === "2.25px" &&
          Math.abs(parseFloat(p.dash) - 1) < .001 &&
          Math.abs(parseFloat(p.dash.split(/[, ]+/)[1]) - 5) < .05 &&
          p.vector === "non-scaling-stroke" &&
          Math.abs(p.scale - r.zoom) < 0.0001,
      ),
    ),
    zoomRecords,
  );
  await page.evaluate(() => {
    notebookDebug.camera = { x: 720, y: 430, z: 1 };
    notebookDebug.select();
    notebookDebug.publish();
  });
  await page.evaluate(() => {
    const c = notebookDebug;
    c.document.objects.inner = { type: "group", parent: "g", label: "" };
    c.document.layout.positions.inner = [0, 0];
    c.document.objects.m.parent = "inner";
    c.engine.rebuild();
    c.publish();
  });
  await page.waitForTimeout(150);
  const fills = await page.evaluate(() => ({
    outer: getComputedStyle(
      document.querySelector('.graph-group[data-object="g"] .graph-group-fill'),
    ).fill,
    inner: getComputedStyle(
      document.querySelector(
        '.graph-group[data-object="inner"] .graph-group-fill',
      ),
    ).fill,
    nodeClip: getComputedStyle(
      document.querySelector('[data-node="m"] .graph-node-face'),
    ).clipPath,
    shaped: Array.from(document.querySelectorAll("[data-squircle]")).length,
  }));
  check(
    "Nested groups are unfilled; matte nodes and controls use the shared squircle equation",
    fills.inner === "none" &&
      fills.outer !== "none" &&
      fills.nodeClip.startsWith("polygon(") &&
      fills.shaped > 12,
    { ...fills, nodeClip: fills.nodeClip.slice(0, 80) },
  );
  await shot(page, "nested-unfilled");
  await page.evaluate((data) => {
    const c = notebookDebug;
    c.importJSON(JSON.stringify(data));
    c.engine.step = () => {};
    c.camera = { x: 720, y: 430, z: 1 };
    c.message = "";
    c.show(null);
  }, fixture);
  await page.waitForTimeout(150);
  const drag = await page.evaluate(() => ({
    start: notebookDebug.toScreen(notebookDebug.engine.center("SW")),
    end: notebookDebug.toScreen(notebookDebug.engine.center("g")),
  }));
  await page.mouse.move(...drag.start);
  await page.mouse.down();
  await page.mouse.move(...drag.end, { steps: 12 });
  await page.waitForTimeout(650);
  await page.mouse.up();
  const membership = await page.evaluate(() => ({
    parent: notebookDebug.document.objects.SW.parent,
    edge: !!notebookDebug.document.edges.eg,
  }));
  check(
    "Half-second drag into a connected group removes its now internal connection",
    membership.parent === "g" && !membership.edge,
    membership,
  );
  await shot(page, "connected-group-entry");
  await page.evaluate(() => notebookDebug.undo());
  check(
    "Drag undo restores membership and group connection",
    await page.evaluate(
      () =>
        notebookDebug.document.objects.SW.parent === null &&
        !!notebookDebug.document.edges.eg,
    ),
  );
  const removed = await page.evaluate(() => {
    const c = notebookDebug,
      before = JSON.stringify(c.document.layout.positions.SW);
    c.select(["g"]);
    c.ungroup();
    return {
      group: !!c.document.objects.g,
      edge: !!c.document.edges.eg,
      externalMoved: before !== JSON.stringify(c.document.layout.positions.SW),
      members: c.selected,
    };
  });
  check(
    "Ungroup deletes its connections without spawning or moving an off-screen node",
    !removed.group &&
      !removed.edge &&
      !removed.externalMoved &&
      removed.members.includes("m"),
    removed,
  );
  await shot(page, "ungrouped");
  await page.evaluate(() => notebookDebug.undo());
  check(
    "Ungroup undo restores the original endpoint group",
    await page.evaluate(
      () =>
        notebookDebug.document.objects.g.type === "group" &&
        !!notebookDebug.document.edges.eg,
    ),
  );
  await page.evaluate(() => {
    const c = notebookDebug;
    c.select(["a", "E"]);
    c.group();
  });
  await page.locator(".rename-input").waitFor();
  const blankGroup = await page.evaluate(() => notebookDebug.selected[0]);
  check(
    "New group editor is blank and offers an optional-name placeholder",
    (await page.locator(".rename-input").inputValue()) === "" &&
      (
        await page.locator(".rename-input").getAttribute("placeholder")
      ).includes("optional"),
  );
  await shot(page, "unnamed-group-editor");
  await page.locator(".rename-input").press("Enter");
  check(
    "Enter creates an unnamed group without a label",
    await page.evaluate(
      (id) =>
        notebookDebug.document.objects[id].label === "" &&
        !document.querySelector(".notebook-sheet[open]"),
      blankGroup,
    ),
  );
  await page.evaluate(
    (id) => notebookDebug.show({ kind: "rename", id }),
    blankGroup,
  );
  await page.locator(".rename-input").waitFor();
  await page.mouse.click(50, 50);
  check(
    "Clicking outside also accepts an unnamed group",
    await page.evaluate(
      (id) =>
        notebookDebug.document.objects[id].label === "" &&
        !document.querySelector(".notebook-sheet[open]"),
      blankGroup,
    ),
  );
  await page.evaluate((data) => {
    const c = notebookDebug;
    c.importJSON(JSON.stringify(data));
    c.engine.step = () => {};
    c.camera = { x: 720, y: 430, z: 1 };
    c.message = "";
    c.show(null);
  }, fixture);
  await page.waitForTimeout(150);
  const opening = await page.evaluate(async () => {
    const c = notebookDebug,
      camera = JSON.stringify(c.camera),
      face = document.querySelector('[data-node="a"] .graph-node-face'),
      baseline = face.getBoundingClientRect().top;
    const samples = [];
    c.show({ kind: "editor" });
    for (let i = 0; i < 20; i++) {
      await new Promise(requestAnimationFrame);
      const canvas = document.querySelector(".modal-shader-background"),
        rect = canvas?.getBoundingClientRect();
      samples.push({
        nodeY: face.getBoundingClientRect().top,
        cameraSame: JSON.stringify(c.camera) === camera,
        scrollY: window.scrollY,
        shaderX: rect?.x,
        shaderY: rect?.y,
      });
    }
    return { baseline, samples };
  });
  check(
    "Modal opening leaves the canvas stationary and its shader aligned",
    opening.samples.every(
      (s) =>
        Math.abs(s.nodeY - opening.baseline) < 0.1 &&
        s.cameraSame &&
        s.scrollY === 0,
    ) &&
      opening.samples
        .slice(-10)
        .every((s) => Math.abs(s.shaderX) < 0.1 && Math.abs(s.shaderY) < 0.1),
    opening,
  );

  await page.evaluate(() => notebookDebug.show({ kind: "editor" }));
  await page.waitForFunction(() =>
    document.querySelector(".notebook-sheet[data-progressive-blur=true]"),
  );
  await shot(page, "localized-blur");
  await page.evaluate(() => notebookDebug.show(null));
  await page.emulateMedia({ contrast: "more" });
  await page.waitForFunction(
    () =>
      getComputedStyle(document.documentElement)
        .getPropertyValue("--accent")
        .trim() === "#5cb8ff",
  );
  const high = await page.evaluate(() => {
    const s = getComputedStyle(document.documentElement);
    return [
      s.getPropertyValue("--accent").trim(),
      s.getPropertyValue("--red").trim(),
    ];
  });
  check(
    "Published increased-contrast colors",
    high[0] === "#5cb8ff" && high[1] === "#ff6165",
    high,
  );
  await page.emulateMedia({ contrast: "no-preference" });
  const mobile = await browser.newPage({
    viewport: { width: 390, height: 844 },
    deviceScaleFactor: 1,
    isMobile: true,
    hasTouch: true,
  });
  await installFrameCapture(mobile);
  await mobile.goto("http://127.0.0.1:4178/?revision=tinted-lan");
  await mobile.waitForFunction(
    () =>
      window.notebookDebug &&
      document.querySelectorAll(".notebook-toolbar [data-refracted=true]")
        .length === 3,
  );
  await shot(mobile, "phone");
  await mobile.evaluate(() => notebookDebug.show({ kind: "physics" }));
  await mobile.waitForFunction(() =>
    document.querySelector(".notebook-sheet[data-progressive-blur=true]"),
  );
  await shot(mobile, "phone-settings");
  await mobile.close();
  await page.close();
  // Controlled scenes establish coating and blur behavior independently of the graph fixture.
  const optics = await browser.newPage({
    viewport: { width: 1000, height: 600 },
    deviceScaleFactor: 1,
  });
  optics.on("pageerror", (e) => report.errors.push(String(e)));
  await installFrameCapture(optics);
  await optics.goto("http://127.0.0.1:4178/qa/visual-audit/index.html");
  await optics.setContent(
    '<style>body{margin:0;background:black;color:white;font:16px system-ui}.surface{position:fixed;left:100px;top:200px;width:320px;height:100px;border-radius:20px;--glass-lighting-brightness:.5}canvas{position:absolute}span{position:relative;z-index:1}</style><div class="surface"><canvas></canvas></div>',
  );
  await optics.bringToFront();
  await optics.waitForFunction(() => !document.hidden);
  const coating = await optics.evaluate(async () => {
    document.documentElement.dataset.transparency = "normal";
    const { GlassBackdrop } = await import("/qa/material-polish/runtime.mjs");
    window.opticalBackdrop = new GlassBackdrop();
    const host = document.querySelector(".surface"),
      canvas = host.querySelector("canvas");
    opticalBackdrop.register(canvas);
    const sample = () =>
      Array.from(
        canvas
          .getContext("2d")
          .getImageData(
            Math.floor(canvas.width / 2),
            Math.floor(canvas.height / 2),
            1,
            1,
          ).data,
      );
    opticalBackdrop.update(
      innerWidth,
      innerHeight,
      performance.now(),
      (ctx) => {
        ctx.fillStyle = "#000";
        ctx.fillRect(0, 0, innerWidth, innerHeight);
      },
      "black",
    );
    const black = sample();
    opticalBackdrop.invalidate();
    opticalBackdrop.update(
      innerWidth,
      innerHeight,
      performance.now() + 2000,
      (ctx) => {
        ctx.fillStyle = "#fff";
        ctx.fillRect(0, 0, innerWidth, innerHeight);
      },
      "white",
    );
    return {
      black,
      white: sample(),
      fallback: host.dataset.glassFallback,
      hidden: document.hidden,
      rect: host.getBoundingClientRect().toJSON(),
      targets: opticalBackdrop.targets.size,
    };
  });
  check(
    "42% coating raises black to #202020",
    coating.black.slice(0, 3).every((v) => Math.abs(v - 32) <= 1),
    coating,
  );
  check(
    "White transmission and coating match optical attenuation",
    coating.white.slice(0, 3).every((v) => v >= 164 && v <= 173) &&
      !coating.fallback,
    coating.white,
  );
  const blur = await optics.evaluate(async () => {
    opticalBackdrop.dispose();
    document.body.innerHTML =
      '<div class="notebook-sheet" open style="position:fixed;left:750px;top:60px;width:230px;height:480px;border-radius:20px;background:#1c1c1e"><canvas></canvas><span>Progressive blur: 0–6px</span></div>';
    const { GlassBackdrop } = await import("/qa/material-polish/runtime.mjs");
    window.opticalBackdrop = new GlassBackdrop();
    const canvas = document.querySelector("canvas");
    opticalBackdrop.register(canvas, "modal");
    opticalBackdrop.update(
      innerWidth,
      innerHeight,
      performance.now() + 4000,
      (ctx) => {
        ctx.fillStyle = "#000";
        ctx.fillRect(0, 0, innerWidth, innerHeight);
        ctx.fillStyle = "#fff";
        for (let x = 0; x < innerWidth; x += 8)
          ctx.fillRect(x, 0, 4, innerHeight);
      },
      "stripes",
    );
    const context = canvas.getContext("2d");
    const contrast = (x) => {
      const p = context.getImageData(x, 300, 64, 1).data;
      const values = Array.from({ length: 64 }, (_, i) => p[i * 4]);
      const mean = values.reduce((a, b) => a + b) / values.length;
      return Math.sqrt(
        values.reduce((a, b) => a + (b - mean) ** 2, 0) / values.length,
      );
    };
    return {
      far: contrast(200),
      near: contrast(680),
      fallback: canvas.parentElement.dataset.glassFallback,
    };
  });
  check(
    "Far side remains sharp; blur is confined near panel",
    blur.far > 100 && blur.near < blur.far * 0.3 && !blur.fallback,
    blur,
  );
  await shot(optics, "blur-stripes");
  check(
    "No uncaught browser errors",
    report.errors.length === 0,
    report.errors,
  );
  await optics.evaluate(() => opticalBackdrop.dispose());
  await optics.close();
} finally {
  await fs.writeFile(
    path.join(out, engine + "-manifest.json"),
    JSON.stringify(report, null, 2),
  );
  await browser.close();
}
if (report.checks.some((c) => !c.pass) || report.errors.length)
  process.exitCode = 1;
