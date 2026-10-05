import fs from "node:fs/promises";
import path from "node:path";
import crypto from "node:crypto";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import { installFrameCapture, captureFrame } from "./browserFrameCapture.mjs";
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const out = path.join(root, "preview/qa/sheet-interactions");
await fs.mkdir(out, { recursive: true });
const { chromium, webkit, devices } = createRequire(
  path.join(
    process.env.GRAPH_DS_BROWSER_MODULE_ROOT || path.join(root, "node_modules"),
    "../package.json",
  ),
)("playwright");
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
function check(name, pass, detail) {
  report.checks.push({ name, pass: !!pass, detail });
  console.log(
    (pass ? "PASS " : "FAIL ") + name + " " + JSON.stringify(detail ?? ""),
  );
}
async function shot(page, name) {
  const file = engine + "-" + name + ".png";
  await captureFrame(page, { path: path.join(out, file) });
  report.screenshots.push(file);
}
async function frames(page, count = 4) {
  await page.evaluate(async (n) => {
    for (let i = 0; i < n; i++) await new Promise(requestAnimationFrame);
  }, count);
}
async function open(mobile = false) {
  const page = await browser.newPage(
    mobile
      ? { ...devices["iPhone 13"], defaultBrowserType: undefined }
      : { viewport: { width: 1024, height: 800 } },
  );
  page.setDefaultTimeout(60000);
  page.on("pageerror", (e) => report.errors.push(String(e)));
  await installFrameCapture(page);
  await page.emulateMedia({
    colorScheme: "dark",
    reducedMotion: "no-preference",
    contrast: "no-preference",
  });
  await page.goto("http://127.0.0.1:4178/?revision=sheet-interactions");
  await page.waitForFunction(() => window.notebookDebug);
  await page.evaluate(() => {
    document.documentElement.dataset.transparency = "normal";
    notebookDebug.engine.step = () => {};
    notebookDebug.importJSON(
      JSON.stringify({
        schemaVersion: 1,
        objects: {
          inner: { type: "group", parent: "outer", label: "Inner" },
          a: { type: "node", parent: "inner", label: "First note" },
          b: { type: "node", parent: "inner", label: "Second note" },
          outer: { type: "group", parent: null, label: "Outer" },
          c: { type: "node", parent: "outer", label: "Outside inner" },
        },
        edges: {},
        layout: {
          positions: {
            outer: [0, 0],
            inner: [0, 0],
            a: [-90, 0],
            b: [90, 0],
            c: [0, 180],
          },
        },
      }),
    );
    notebookDebug.camera = {
      x: innerWidth / 2,
      y: mobileViewport() ? 270 : 300,
      z: mobileViewport() ? 0.65 : 1,
    };
    function mobileViewport() {
      return innerWidth < 700;
    }
    notebookDebug.select();
    notebookDebug.message = "";
    notebookDebug.publish();
  });
  await page.waitForFunction(
    () =>
      document
        .querySelector('.graph-group[data-object="inner"] .graph-group-hit')
        ?.getAttribute("d")?.length > 30,
  );
  await frames(page, 6);
  return page;
}
async function sheetProbe(page, mobile) {
  await page.evaluate(() => notebookDebug.show({ kind: "physics" }));
  await page.waitForSelector(".sheet-panel");
  await page.waitForFunction(
    () =>
      document.querySelector(".ds-sheet")?.dataset.progressiveBlur === "true",
  );
  await page.evaluate(() => {
    const a = document.querySelector(".sheet-panel").getAnimations()[0];
    a?.pause();
    window.__sheetAnimation = a;
  });
  const records = [];
  for (const time of [0, 80, 160, 320]) {
    await page.evaluate((t) => {
      if (window.__sheetAnimation) window.__sheetAnimation.currentTime = t;
    }, time);
    await frames(page, 3);
    records.push(
      await page.evaluate(() => {
        const panel = document.querySelector(".sheet-panel"),
          canvas = document.querySelector(".modal-shader-background"),
          r = panel.getBoundingClientRect(),
          b = canvas.getBoundingClientRect(),
          s = getComputedStyle(panel),
          c = notebookDebug;
        return {
          viewport: { w: innerWidth, h: innerHeight },
          x: r.x,
          y: r.y,
          bottom: r.bottom,
          opacity: s.opacity,
          canvas: {
            x: b.x,
            y: b.y,
            w: b.width,
            h: b.height,
            position: getComputedStyle(canvas).position,
          },
          camera: { ...c.camera },
          world: document.querySelector(".graph-world").style.transform,
          clip: getComputedStyle(document.querySelector(".sheet-header"))
            .clipPath,
          animation: s.animationName,
        };
      }),
    );
    if (time === 80 || time === 320)
      await shot(page, (mobile ? "phone" : "desktop") + "-slide-" + time);
  }
  check(
    (mobile ? "Phone" : "Desktop") +
      " panel slides from offscreen at full opacity",
    records.every((r) => r.opacity === "1") &&
      (mobile
        ? records[0].y >= records[0].viewport.h - 0.5
        : records[0].x >= records[0].viewport.w) &&
      (mobile ? records[3].y < records[0].y : records[3].x < records[0].x),
    records,
  );
  check(
    (mobile ? "Phone" : "Desktop") +
      " shader keeps a fixed screen origin and covers the visible blur region",
    records.every(
      (r) =>
        r.canvas.position === "fixed" &&
        r.canvas.x === records[0].canvas.x &&
        r.canvas.y === records[0].canvas.y &&
        r.canvas.w === records[0].canvas.w &&
        r.canvas.h <= r.viewport.h + 1 &&
        r.canvas.y + r.canvas.h >=
          (mobile ? Math.min(r.viewport.h, r.y) : r.viewport.h) - 1,
    ),
    records.map((r) => r.canvas),
  );
  check(
    "Canvas geometry and camera remain independent of panel motion",
    records.every(
      (r) =>
        JSON.stringify(r.camera) === JSON.stringify(records[0].camera) &&
        r.world === records[0].world,
    ),
  );
  check(
    "Header does not clip the glass button shadow",
    records.every((r) => r.clip === "none") &&
      (await page
        .locator(".sheet-header")
        .evaluate((p) => getComputedStyle(p).overflow === "visible")),
  );
  await page.evaluate(() => window.__sheetAnimation?.finish());
  await frames(page, 2);
}
try {
  const page = await open();
  const free = await page.evaluate(() =>
    notebookDebug.toScreen(notebookDebug.engine.center("inner")),
  );
  await page.mouse.click(...free);
  check(
    "Clicking free interior selects the deepest transparent nested group",
    await page.evaluate(() => notebookDebug.selected.join() === "inner"),
  );
  await frames(page, 3);
  await shot(page, "nested-group-interior");
  await page.locator('[data-node="a"] .graph-node-face').click();
  check(
    "Nodes retain priority over group hit areas",
    await page.evaluate(() => notebookDebug.selected.join() === "a"),
  );
  await page.evaluate(() => {
    window.__contexts = [];
    document.addEventListener(
      "contextmenu",
      (e) =>
        window.__contexts.push({
          prevented: e.defaultPrevented,
          target: e.target.className,
        }),
      false,
    );
  });
  await page.mouse.click(40, 100, { button: "right" });
  await page.waitForSelector(".notebook-menu");
  const row = page.locator(".notebook-menu [role=menuitem]").first();
  const rect = await row.boundingBox();
  await page.mouse.click(rect.x + 50, rect.y + 20, { button: "right" });
  check(
    "Native context menus are prevented even when the custom menu appears under the pointer",
    await page.evaluate(
      () =>
        window.__contexts.length >= 2 &&
        window.__contexts.every((e) => e.prevented),
    ),
    await page.evaluate(() => window.__contexts),
  );
  await shot(page, "context-menu");
  await page.evaluate(() => {
    notebookDebug.show({ kind: "menu", point: [120, 120], item: "a" });
  });
  await frames(page, 8);
  const rows = page.locator(".notebook-menu [role=menuitem]");
  // Keep shader work from consuming the short native CSS transition before
  // Playwright can observe it on this software-rendered Windows host.
  await page.evaluate(() => window.__pauseCaptureFrame(true));
  await rows.nth(0).hover();
  await page.waitForTimeout(160);
  await page.evaluate(
    () =>
      (window.__firstPill = document.querySelector(
        ".notebook-menu .glass-hover-pill",
      )),
  );
  await rows.nth(1).hover();
  const motion = await page.evaluate(() => {
    const pill = document.querySelector(".notebook-menu .glass-hover-pill"),
      a = pill.getAnimations().find((a) => a.transitionProperty === "top");
    a?.pause();
    if (a) a.currentTime = 50;
    return {
      same: pill === window.__firstPill,
      hasMotion: !!a,
      target: parseFloat(pill.style.top),
    };
  });
  await page.waitForTimeout(16);
  const midway = await page
    .locator(".notebook-menu .glass-hover-pill")
    .evaluate((p) => parseFloat(getComputedStyle(p).top));
  check(
    "Hover pill keeps its DOM identity and interpolates between menu rows",
    motion.same &&
      motion.hasMotion &&
      midway < motion.target - 1 &&
      midway > motion.target - 44,
    { ...motion, midway },
  );
  await shot(page, "hover-mid-slide");
  await page.evaluate(() =>
    document
      .querySelector(".notebook-menu .glass-hover-pill")
      .getAnimations()
      .forEach((a) => a.finish()),
  );
  await page.evaluate(() => notebookDebug.show(null));
  await sheetProbe(page, false);
  await page.getByRole("button", { name: "Close", exact: true }).click();
  await page.waitForSelector(".ds-sheet", { state: "detached" });
  check("Close completes the desktop slide-out", true);
  await page.evaluate(() => notebookDebug.toast("Saved"));
  const toast = await page.locator(".notebook-toast").boundingBox();
  check("Notifications sit near the top", toast.y < 30, toast);
  await shot(page, "notification-top");
  await page.close();
  const phone = await open(true);
  const dimensions = await phone
    .locator(".notebook-toolbar .glass-button__cell")
    .first()
    .evaluate((p) => {
      const r = p.getBoundingClientRect(),
        glass = p
          .closest(".glass-surface")
          .querySelector(".glass-surface__backdrop")
          .getBoundingClientRect(),
        icon = p.querySelector("svg").getBoundingClientRect();
      return {
        hit: { w: r.width, h: r.height },
        glassHeight: glass.height,
        icon: { w: icon.width, h: icon.height },
        viewportScale: visualViewport.scale,
        dpr: devicePixelRatio,
      };
    });
  check(
    "Phone controls retain 44 CSS-pixel touch targets at viewport scale 1",
    dimensions.hit.w === 44 &&
      dimensions.hit.h === 44 &&
      dimensions.viewportScale === 1,
    dimensions,
  );
  await shot(phone, "phone-controls");
  await sheetProbe(phone, true);
  await phone.evaluate(() => {
    const v = visualViewport;
    Object.defineProperty(v, "height", {
      configurable: true,
      get: () => innerHeight - 300,
    });
    Object.defineProperty(v, "offsetTop", { configurable: true, get: () => 0 });
    v.dispatchEvent(new Event("resize"));
  });
  await frames(phone, 4);
  const keyboard = await phone.locator(".ds-sheet").evaluate((p) => ({
    bottom: p.getBoundingClientRect().bottom,
    panelBottom: p.querySelector(".sheet-panel").getBoundingClientRect().bottom,
    outerPadding: getComputedStyle(p).paddingBottom,
    viewport: innerHeight,
    offset: getComputedStyle(p).getPropertyValue("--keyboard-offset"),
    scrollPadding: getComputedStyle(p.querySelector(".sheet-content"))
      .paddingBottom,
    bottomRadii: [
      getComputedStyle(p).borderBottomLeftRadius,
      getComputedStyle(p).borderBottomRightRadius,
    ],
  }));
  check(
    "Keyboard geometry leaves no canvas gap below the sheet and gives content scroll space",
    Math.abs(keyboard.bottom - keyboard.viewport) < 0.5 &&
      Math.abs(keyboard.panelBottom - keyboard.viewport) < 0.5 &&
      keyboard.outerPadding === "0px" &&
      keyboard.offset === "300px" &&
      parseFloat(keyboard.scrollPadding) >= 328 &&
      keyboard.bottomRadii.every((r) => r === "0px"),
    keyboard,
  );
  await shot(phone, "phone-keyboard-coverage");
  await phone.evaluate(() => notebookDebug.show(null));
  await phone.evaluate(() => notebookDebug.show({ kind: "physics" }));
  await frames(phone, 12);
  const header = await phone.locator(".sheet-header").boundingBox();
  let touchSession;
  if (engine === "chromium") {
    touchSession = await phone.context().newCDPSession(phone);
    await touchSession.send("Input.dispatchTouchEvent", {
      type: "touchStart",
      touchPoints: [{ x: header.x + 90, y: header.y + 55 }],
    });
    await touchSession.send("Input.dispatchTouchEvent", {
      type: "touchMove",
      touchPoints: [{ x: header.x + 90, y: header.y + 155 }],
    });
  } else {
    await phone.mouse.move(header.x + 90, header.y + 55);
    await phone.mouse.down();
    await phone.mouse.move(header.x + 90, header.y + 155, { steps: 5 });
  }
  const drag = await phone.locator(".sheet-panel").evaluate((p) => ({
    dy: new DOMMatrix(getComputedStyle(p).transform).m42,
    canvasY: document
      .querySelector(".modal-shader-background")
      .getBoundingClientRect().y,
  }));
  check(
    "Dragging the header below the grabber moves only the sheet",
    drag.dy >= 95 && drag.canvasY === 0,
    drag,
  );
  await shot(phone, "phone-header-drag");
  if (touchSession)
    await touchSession.send("Input.dispatchTouchEvent", {
      type: "touchEnd",
      touchPoints: [],
    });
  else await phone.mouse.up();
  await phone.waitForSelector(".ds-sheet", { state: "detached" });
  check("Dragging the full header down dismisses the sheet", true);
  await phone.evaluate(() => {
    notebookDebug.select(["a"]);
    notebookDebug.show({ kind: "menu", point: [20, 100], item: "a" });
  });
  await frames(phone, 6);
  check(
    "Touch context menus hide keyboard shortcut labels",
    await phone
      .locator(".notebook-menu kbd")
      .evaluateAll(
        (ps) =>
          ps.length > 0 &&
          ps.every((p) => getComputedStyle(p).display === "none"),
      ),
  );
  await shot(phone, "phone-menu-no-shortcuts");
  await phone.evaluate(() => notebookDebug.show({ kind: "help" }));
  await frames(phone, 12);
  check(
    "Touch help omits the desktop shortcut table",
    await phone
      .locator(".shortcut-hint")
      .evaluateAll(
        (ps) =>
          ps.length > 0 &&
          ps.every((p) => getComputedStyle(p).display === "none"),
      ),
  );
  await shot(phone, "phone-help");
  check("No browser exceptions", report.errors.length === 0, report.errors);
} catch (e) {
  report.errors.push(String(e.stack || e));
  check("Interaction run completed", false, String(e));
} finally {
  await browser.close();
  await fs.writeFile(
    path.join(out, engine + "-report.json"),
    JSON.stringify(report, null, 2),
  );
  if (report.errors.length || report.checks.some((c) => !c.pass))
    process.exitCode = 1;
}
