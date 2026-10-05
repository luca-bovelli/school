import fs from "node:fs/promises";
import path from "node:path";
import crypto from "node:crypto";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const out = path.join(root, "preview/qa/interaction-polish");
await fs.mkdir(out, { recursive: true });
const browserRoot =
  process.env.GRAPH_DS_BROWSER_MODULE_ROOT || path.join(root, "node_modules");
const { chromium, webkit } = createRequire(
  path.join(browserRoot, "../package.json"),
)("playwright");
const engine = process.argv[2] || "chromium";
const mobileOnly = process.argv.includes("--mobile-only");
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
  const file = engine + "-" + name + ".png";
  // Freeze one presented frame only while serializing its pixels. Continuous
  // software WebGL work otherwise starves screenshot capture on this Windows host.
  await page.evaluate(() => window.__setFramePause(true));
  try {
    await page.screenshot({ path: path.join(out, file), timeout: 120000 });
    report.screenshots.push(file);
  } finally {
    await page.evaluate(() => window.__setFramePause(false));
  }
};
async function open(options = {}) {
  const page = await browser.newPage({
    viewport: { width: 1024, height: 800 },
    deviceScaleFactor: 1,
    ...options,
  });
  page.setDefaultTimeout(60000);
  page.on("pageerror", (e) => report.errors.push(String(e)));
  await page.addInitScript(() => {
    const names = new WeakMap();
    window.__links = [];
    const originalLink = WebGLRenderingContext.prototype.linkProgram;
    WebGLRenderingContext.prototype.linkProgram = function (program) {
      originalLink.call(this, program);
      window.__links.push({
        linked: this.getProgramParameter(program, this.LINK_STATUS),
        log: this.getProgramInfoLog(program),
        error: this.getError(),
        lost: this.isContextLost(),
        sources: this.getAttachedShaders(program)?.map((s) => ({
          log: this.getShaderInfoLog(s),
          start: this.getShaderSource(s).slice(0, 180),
        })),
      });
    };
    const raf = requestAnimationFrame.bind(window),
      queued = [];
    let paused = false;
    window.requestAnimationFrame = (callback) =>
      raf((time) => {
        if (paused) queued.push(callback);
        else {
          callback(time);
          const probe = window.__pressProbe;
          if (
            probe &&
            window.notebookDebug &&
            (notebookDebug.visualScales.get(probe.id) || 1) > 1.015
          ) {
            probe.peak = notebookDebug.visualScales.get(probe.id);
            paused = true;
            probe.captured = true;
          }
        }
      });
    window.__setFramePause = (value) => {
      paused = value;
      if (!value) for (const callback of queued.splice(0)) raf(callback);
    };
    window.__glassRects = [];
    window.__paintedText = [];
    window.__paintedStrokes = [];
    const get = WebGLRenderingContext.prototype.getUniformLocation,
      uniform = WebGLRenderingContext.prototype.uniform4f;
    WebGLRenderingContext.prototype.getUniformLocation = function (
      program,
      name,
    ) {
      const result = get.call(this, program, name);
      if (result) names.set(result, name);
      return result;
    };
    WebGLRenderingContext.prototype.uniform4f = function (location, ...v) {
      if (names.get(location) === "rectangle") {
        window.__glassRects.push({ time: performance.now(), v });
        if (window.__glassRects.length > 400) window.__glassRects.shift();
      }
      return uniform.call(this, location, ...v);
    };
    const fill = CanvasRenderingContext2D.prototype.fillText,
      stroke = CanvasRenderingContext2D.prototype.stroke;
    CanvasRenderingContext2D.prototype.fillText = function (text, ...args) {
      window.__paintedText.push(String(text));
      if (window.__paintedText.length > 1000) window.__paintedText.shift();
      return fill.call(this, text, ...args);
    };
    CanvasRenderingContext2D.prototype.stroke = function (...args) {
      if (!args.length) {
        window.__paintedStrokes.push(
          this.lineWidth *
            Math.hypot(this.getTransform().a, this.getTransform().b),
        );
        if (window.__paintedStrokes.length > 400)
          window.__paintedStrokes.shift();
      }
      return stroke.apply(this, args);
    };
  });
  await page.emulateMedia({
    colorScheme: "dark",
    contrast: "no-preference",
    reducedMotion: "no-preference",
  });
  await page.goto("http://127.0.0.1:4178/?revision=interaction-polish");
  await page.waitForFunction(() => window.notebookDebug);
  await page.evaluate(() => {
    document.documentElement.dataset.transparency = "normal";
    window.__bootStep = notebookDebug.engine.step;
    notebookDebug.engine.step = () => {};
  });
  try {
    await page.waitForFunction(
      () =>
        document.querySelectorAll(".notebook-toolbar [data-refracted=true]")
          .length === 3,
    );
  } catch (e) {
    console.log(
      "BOOT",
      JSON.stringify(
        await page.evaluate(() => ({
          links: window.__links,
          fallback: [...document.querySelectorAll("[data-glass-fallback]")].map(
            (el) => el.dataset.glassFallback,
          ),
        })),
      ),
    );
    throw e;
  }
  await page.evaluate(() => document.fonts.ready);
  return page;
}
async function fixture(page) {
  await page.evaluate(() => {
    const c = notebookDebug;
    c.show(null);
    c.importJSON(
      JSON.stringify({
        schemaVersion: 1,
        objects: {
          a: { type: "node", parent: null, label: "Thoughtful notes" },
          b: { type: "node", parent: null, label: "A short title" },
          c: {
            type: "node",
            parent: null,
            label:
              "A longer title that intentionally wraps across several lines",
          },
          g: { type: "group", parent: null, label: "Cluster" },
          m: { type: "node", parent: "g", label: "Member" },
        },
        edges: { e: { source: "a", target: "b", label: "" } },
        layout: {
          positions: {
            a: [-220, -90],
            b: [100, -90],
            c: [-200, 120],
            g: [280, 160],
            m: [0, 0],
          },
        },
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
    window.__originalStep = window.__bootStep || c.engine.step;
    c.engine.step = () => {};
    c.camera = { x: 620, y: 400, z: 1 };
    c.select(["a", "g"]);
    c.message = "";
    c.publish();
  });
  await page.waitForFunction(
    () =>
      document.querySelector('[data-contour="a"]')?.getAttribute("d")?.length >
      30,
  );
  await page.waitForTimeout(350);
  await page.waitForFunction(
    () =>
      notebookDebug.request === null &&
      !document.querySelector(".notebook-menu, .notebook-sheet"),
  );
}
async function frames(page, count = 10) {
  await page.evaluate(async (count) => {
    for (let i = 0; i < count; i++) await new Promise(requestAnimationFrame);
  }, count);
}
try {
  if (!mobileOnly) {
    const page = await open();
    await fixture(page);
    await shot(page, "desktop");
    const records = [];
    for (const z of [0.35, 1, 2]) {
      await page.evaluate((z) => {
        notebookDebug.camera.z = z;
        window.__paintedStrokes = [];
      }, z);
      await page.waitForFunction(
        (z) =>
          Math.abs(
            document.querySelector('[data-arrowhead="e"]').getScreenCTM().a - z,
          ) < 0.0001,
        z,
      );
      await frames(page, 3);
      records.push(
        await page.evaluate(() => {
          const head = document.querySelector('[data-arrowhead="e"]'),
            s = getComputedStyle(head),
            c = notebookDebug;
          return {
            zoom: c.camera.z,
            width: head.getBBox().width,
            stroke: s.strokeWidth,
            vector: s.vectorEffect,
            paintedConstant: window.__paintedStrokes.some(
              (v) => Math.abs(v - 1.4) < 0.001,
            ),
          };
        }),
      );
      await shot(page, "arrows-zoom-" + String(z).replace(".", "-"));
    }
    check(
      "Arrowheads scale in geometry and retain 1.4px SVG and refraction stroke",
      records.every(
        (r) =>
          Math.abs(r.width - 8) < 0.01 &&
          r.stroke === "1.4px" &&
          r.vector === "non-scaling-stroke" &&
          r.paintedConstant,
      ),
      records,
    );
    await page.evaluate(() => (notebookDebug.camera.z = 1));
    await frames(page, 5);
    const contours = await page.evaluate(() => {
      return [
        ...document.querySelectorAll(".graph-contour:not(.graph-marquee)"),
      ].map((p) => {
        const m = p.getScreenCTM(),
          scale = Math.hypot(m.a, m.b),
          length = p.getTotalLength() * scale,
          count = Number(p.dataset.contourCount),
          period = Number(p.dataset.contourPeriod);
        return {
          count,
          period,
          error: Math.abs(length - count * period),
          dash: getComputedStyle(p).strokeDasharray,
          phase: parseFloat(getComputedStyle(p).strokeDashoffset),
        };
      });
    });
    check(
      "Every closed contour fits a complete repeating dot pattern",
      contours.every(
        (r) => r.count > 0 && Math.abs(r.period - 6) < 0.08 && r.error < 0.02,
      ),
      contours,
    );
    const phase = await page
      .locator('[data-contour="a"]')
      .evaluate((p) => p.style.strokeDashoffset);
    await frames(page, 6);
    check(
      "Dots advance continuously across the fitted seam",
      (await page
        .locator('[data-contour="a"]')
        .evaluate((p) => p.style.strokeDashoffset)) !== phase,
    );
    await page.evaluate(() => {
      const c = notebookDebug;
      c.down(
        {
          pointerId: 90,
          pointerType: "mouse",
          button: 0,
          shiftKey: false,
          ctrlKey: false,
          metaKey: false,
          altKey: false,
        },
        [20, 20],
        {},
      );
      c.move(90, [790, 680]);
    });
    await frames(page, 4);
    check(
      "Marquee uses the same animated blue screen-space contour",
      await page
        .locator(".graph-marquee")
        .evaluate(
          (p) =>
            p.classList.contains("graph-contour") &&
            p.classList.contains("active") &&
            getComputedStyle(p).strokeWidth === "2.25px" &&
            Number(p.dataset.contourCount) > 0,
        ),
    );
    await shot(page, "dotted-marquee");
    await page.evaluate(() => notebookDebug.cancelGesture());
    // Read the live browser's own label layout, then verify the modal does not invent new lines.
    const before = await page
      .locator('[data-node="a"] .graph-node-face')
      .evaluate((p) => ({
        width: p.offsetWidth,
        height: p.offsetHeight,
        rects: p.querySelector(".graph-node-label").getClientRects().length,
      }));
    await page.evaluate(() => {
      window.__paintedText = [];
      notebookDebug.show({ kind: "physics" });
    });
    await page.waitForFunction(
      () =>
        document.querySelector(".notebook-sheet")?.dataset.progressiveBlur ===
        "true",
    );
    await frames(page, 6);
    const after = await page
      .locator('[data-node="a"] .graph-node-face')
      .evaluate((p) => ({
        width: p.offsetWidth,
        height: p.offsetHeight,
        rects: p.querySelector(".graph-node-label").getClientRects().length,
      }));
    check(
      "Modal preserves native node dimensions and the exact single-line backdrop title",
      JSON.stringify(before) === JSON.stringify(after) &&
        (await page.evaluate(
          () =>
            window.__paintedText.includes("Thoughtful notes") &&
            !window.__paintedText.includes("Thoughtful"),
        )),
      { before, after },
    );
    const animation = await page.locator(".notebook-sheet").evaluate((p) => ({
      name: getComputedStyle(p.querySelector(".sheet-panel")).animationName,
      duration: getComputedStyle(p.querySelector(".sheet-panel"))
        .animationDuration,
    }));
    check(
      "Desktop sheet has a translated entering animation",
      animation.name === "sheet-present" && animation.duration === "0.32s",
      animation,
    );
    await shot(page, "live-modal-labels");
    const live = await page.evaluate(async () => {
      const c = notebookDebug;
      let steps = 0;
      c.engine.step = function () {
        steps++;
        window.__originalStep.call(this);
      };
      const before = JSON.stringify(c.document.layout.positions);
      for (let i = 0; i < 8; i++) await new Promise(requestAnimationFrame);
      const changed = before !== JSON.stringify(c.document.layout.positions);
      c.engine.step = () => {};
      return { steps, changed };
    });
    check(
      "Open modal continues real graph simulation",
      live.steps > 0 && live.changed,
      live,
    );
    await page.evaluate(() => notebookDebug.show(null));
    await fixture(page);
    // Check the whole shell, glyph and pill during both one-row and multi-row presses.
    for (const item of [undefined, "a"]) {
      await page.evaluate((item) => {
        notebookDebug.select(item ? ["a"] : []);
        notebookDebug.show({ kind: "menu", point: [180, 180], item });
      }, item);
      await page.waitForSelector(".notebook-menu .context-menu");
      await frames(page, 12);
      const row = page
        .locator(".notebook-menu [role=menuitem]:not(:disabled)")
        .first();
      const base = await row.locator("svg").first().boundingBox();
      const point = await row.boundingBox();
      await page.mouse.move(
        point.x + point.width / 2,
        point.y + point.height / 2,
      );
      await page.mouse.down();
      await frames(page, 8);
      const feedback = await row.evaluate((p) => {
        const shell = p.closest(".glass-surface"),
          pill = shell.querySelector(".glass-hover-pill"),
          s = getComputedStyle(shell);
        return {
          pressed: shell.dataset.pressed,
          scale: new DOMMatrix(s.transform).a,
          clip: s.clipPath,
          overflow: s.overflow,
          pill: pill && Number(getComputedStyle(pill).opacity),
        };
      });
      const enlarged = await row.locator("svg").first().boundingBox();
      check(
        (item ? "Multi-row" : "Single-row") +
          " menu scales glass, contents and visible pill without clipping",
        feedback.pressed === "true" &&
          feedback.scale > 1.025 &&
          feedback.clip === "none" &&
          feedback.overflow === "visible" &&
          feedback.pill > 0.9 &&
          enlarged.width / base.width > 1.025,
        feedback,
      );
      await shot(page, item ? "multi-menu-pressed" : "single-menu-pressed");
      // Release outside the row so this feedback photograph does not invoke Edit.
      await page.mouse.move(12, 12);
      await page.mouse.up();
      await page.evaluate(() => notebookDebug.show(null));
    }
    await fixture(page);
    const node = page.locator('[data-node="a"] .graph-node-face'),
      base = await node.boundingBox();
    await page.mouse.move(base.x + base.width / 2, base.y + base.height / 2);
    await page.evaluate(() => (window.__pressProbe = { id: "a" }));
    await page.mouse.down();
    await page.waitForFunction(() => window.__pressProbe?.captured, undefined, {
      polling: 20,
    });
    const pressed = await node.boundingBox();
    check(
      "Node receives a short whole-object press enlargement",
      pressed.width / base.width > 1.015,
      { base: base.width, pressed: pressed.width },
    );
    await page.evaluate(() => (window.__pressProbe = null));
    await shot(page, "node-pressed");
    await page.waitForFunction(() => notebookDebug.gesture?.kind === "connect");
    await frames(page, 10);
    const held = await node.boundingBox();
    check(
      "Desktop long press switches to connection mode at ordinary object size",
      Math.abs(held.width / base.width - 1) < 0.002,
      held.width / base.width,
    );
    await shot(page, "desktop-long-press");
    await page.evaluate(() => notebookDebug.cancelGesture());
    await page.mouse.up();
    await page.evaluate(() => {
      window.__pressProbe = { id: "g" };
      const c = notebookDebug,
        p = c.toScreen(c.engine.center("g"));
      c.down(
        {
          pointerId: 99,
          pointerType: "mouse",
          button: 0,
          shiftKey: false,
          ctrlKey: false,
          metaKey: false,
          altKey: false,
        },
        p,
        { object: "g" },
      );
    });
    await page.waitForFunction(() => window.__pressProbe?.captured, undefined, {
      polling: 20,
    });
    await page.evaluate(() => (window.__pressProbe = null));
    check(
      "Groups receive the same press enlargement",
      await page
        .locator('.graph-group[data-object="g"]')
        .evaluate((p) => p.transform.baseVal.consolidate().matrix.a > 1.015),
    );
    await shot(page, "group-pressed");
    await page.evaluate(() => notebookDebug.cancelGesture());
    await page.close();
  }
  const mobile = await open({
    viewport: { width: 390, height: 844 },
    isMobile: true,
    hasTouch: true,
  });
  await fixture(mobile);
  await mobile.evaluate(() => {
    notebookDebug.camera = { x: 190, y: 340, z: 0.55 };
    notebookDebug.select(["a", "b"]);
  });
  await frames(mobile, 4);
  const touch = await mobile.evaluate(() => {
    const c = notebookDebug,
      e = (id) => ({
        pointerId: id,
        pointerType: "touch",
        button: 0,
        shiftKey: false,
        ctrlKey: false,
        metaKey: false,
        altKey: false,
      });
    c.down(e(1), [50, 200], { object: "a" });
    const preserved = c.selected.includes("b");
    c.down(e(2), [200, 200], { object: "c" });
    c.up(2, [200, 200]);
    c.down(e(3), [260, 340], { object: "g" });
    c.up(3, [260, 340]);
    c.up(1, [50, 200]);
    return { preserved, selected: c.selected };
  });
  check(
    "Mobile held-anchor taps maintain and extend the existing selection",
    touch.preserved &&
      ["a", "b", "c", "g"].every((id) => touch.selected.includes(id)),
    touch,
  );
  await shot(mobile, "mobile-selection");
  // Scroll on each presentation frame and inspect the shader rectangle used for that frame.
  const scroll = await mobile.evaluate(async () => {
    const toolbar = document.querySelector(".notebook-toolbar"),
      failures = [];
    const max = toolbar.scrollWidth - toolbar.clientWidth;
    for (let i = 0; i < 14; i++) {
      toolbar.scrollLeft = (max * i) / 13;
      await new Promise(requestAnimationFrame);
      const targets = [...toolbar.querySelectorAll("[data-refracted=true]")];
      for (const target of targets) {
        const r = target.getBoundingClientRect();
        const found = window.__glassRects
          .slice(-20)
          .some(
            ({ v }) =>
              Math.abs(v[0] - r.x) < 0.1 &&
              Math.abs(v[1] - r.y) < 0.1 &&
              Math.abs(v[2] - r.width) < 0.1 &&
              Math.abs(v[3] - r.height) < 0.1,
          );
        if (!found) failures.push({ frame: i, x: r.x });
      }
    }
    return { max, failures };
  });
  check(
    "Mobile toolbar refraction follows every scroll frame",
    scroll.max > 0 && !scroll.failures.length,
    scroll,
  );
  await shot(mobile, "mobile-scrolled");
  const button = mobile.getByRole("button", { name: "Redo", exact: true });
  await button.evaluate((p) =>
    p.dispatchEvent(
      new PointerEvent("pointerdown", {
        bubbles: true,
        pointerType: "touch",
        pointerId: 70,
        button: 0,
      }),
    ),
  );
  // Redo may be disabled; use the enabled undo button or file control instead.
  await mobile.evaluate(() => {
    const p = document.querySelector(".toolbar-graph button:not(:disabled)");
    p.dispatchEvent(
      new PointerEvent("pointerdown", {
        bubbles: true,
        pointerType: "touch",
        pointerId: 71,
        button: 0,
      }),
    );
  });
  await frames(mobile, 8);
  const touchFeedback = await mobile.evaluate(() => {
    const shell = document.querySelector(
        ".notebook-toolbar [data-pressed=true]",
      ),
      pill = shell?.querySelector(".glass-hover-pill");
    return {
      scale: shell ? new DOMMatrix(getComputedStyle(shell).transform).a : 0,
      pill: pill ? Number(getComputedStyle(pill).opacity) : 0,
    };
  });
  check(
    "Touch press shows the desktop pill and scales the entire toolbar segment",
    touchFeedback.scale > 1.025 && touchFeedback.pill > 0.9,
    touchFeedback,
  );
  await shot(mobile, "mobile-toolbar-pressed");
  await mobile.evaluate(() =>
    document
      .querySelector(".toolbar-graph button:not(:disabled)")
      .dispatchEvent(
        new PointerEvent("pointerup", {
          bubbles: true,
          pointerType: "touch",
          pointerId: 71,
          button: 0,
        }),
      ),
  );
  await mobile.evaluate(() => notebookDebug.show({ kind: "physics" }));
  await frames(mobile, 20);
  const sheet = await mobile.locator(".notebook-sheet").evaluate((p) => {
    const r = p.getBoundingClientRect(),
      s = getComputedStyle(p);
    return {
      bottom: r.bottom,
      viewport: innerHeight,
      left: r.left,
      right: r.right,
      bottomRadii: [s.borderBottomLeftRadius, s.borderBottomRightRadius],
      animation: getComputedStyle(p.querySelector(".sheet-panel"))
        .animationName,
      path: p.style.getPropertyValue("--squircle-path"),
    };
  });
  check(
    "Mobile sheet reaches the bottom with square bottom corners",
    Math.abs(sheet.bottom - sheet.viewport) < 0.5 &&
      sheet.bottomRadii.every((v) => v === "0px") &&
      sheet.path.includes("390.000px") &&
      sheet.path.includes("0.000px"),
    { ...sheet, path: sheet.path.slice(-100) },
  );
  check(
    "Mobile sheet has its own upward entry animation",
    sheet.animation === "sheet-present-mobile",
  );
  await shot(mobile, "mobile-bottom-sheet");
  await mobile.evaluate(() => notebookDebug.show(null));
  // A translated context-menu entrance must be sampled at its current screen position.
  const motion = await mobile.evaluate(async () => {
    const c = notebookDebug;
    c.show({ kind: "menu", point: [20, 100] });
    let failures = 0,
      seen = 0;
    for (let i = 0; i < 18; i++) {
      await new Promise(requestAnimationFrame);
      const target = document.querySelector(
        ".notebook-menu [data-refracted=true]",
      );
      if (!target) continue;
      seen++;
      const r = target.getBoundingClientRect();
      if (
        !window.__glassRects
          .slice(-20)
          .some(
            ({ v }) =>
              Math.abs(v[0] - r.x) < 0.1 &&
              Math.abs(v[1] - r.y) < 0.1 &&
              Math.abs(v[2] - r.width) < 0.1,
          )
      )
        failures++;
    }
    return { seen, failures };
  });
  check(
    "Context-menu entrance keeps shader sampling anchored to the current frame",
    motion.seen > 0 && motion.failures === 0,
    motion,
  );
  await shot(mobile, "mobile-context");
  check("No browser exceptions", report.errors.length === 0, report.errors);
  await mobile.close();
} catch (e) {
  const livePages = browser.contexts().flatMap((context) => context.pages());
  const lastPage = livePages.at(-1);
  if (lastPage)
    report.failureState = await lastPage
      .evaluate(() => {
        const face = document.querySelector('[data-node="a"] .graph-node-face'),
          r = face?.getBoundingClientRect(),
          hit =
            r &&
            document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2);
        return {
          request: notebookDebug?.request,
          gesture: notebookDebug?.gesture?.kind,
          pointers: notebookDebug?.pointers?.size,
          probe: window.__pressProbe,
          scales: [...notebookDebug.visualScales],
          hit: hit?.outerHTML.slice(0, 250),
          menus: document.querySelectorAll(".notebook-menu, .notebook-sheet")
            .length,
        };
      })
      .catch(() => null);
  report.errors.push(String(e.stack || e));
  check("Run completed", false, String(e));
} finally {
  await browser.close();
  await fs.writeFile(
    path.join(
      out,
      engine + (mobileOnly ? "-mobile-report.json" : "-report.json"),
    ),
    JSON.stringify(report, null, 2),
  );
}
if (report.checks.some((c) => !c.pass) || report.errors.length)
  process.exitCode = 1;
