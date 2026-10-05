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
  process.env.GRAPH_DS_BROWSER_MODULE_ROOT || path.join(root, "node_modules");
const { webkit } = createRequire(path.join(modules, "../package.json"))(
  "playwright",
);
const browser = await webkit.launch({ headless: true }),
  checks = [],
  errors = [],
  screenshots = [];
const out = path.join(root, "preview/qa/interaction-polish");
const check = (name, pass, detail) => {
  checks.push({ name, pass: !!pass, detail });
  console.log(
    (pass ? "PASS " : "FAIL ") + name + " " + JSON.stringify(detail ?? ""),
  );
};
try {
  const page = await browser.newPage({
    viewport: { width: 1024, height: 800 },
  });
  page.setDefaultTimeout(60000);
  page.on("pageerror", (e) => errors.push(String(e)));
  // WebKit on this Windows host loses its hardware context at shader startup.
  // Exercise native pointer/focus behavior explicitly in the accessible CSS fallback.
  await page.emulateMedia({
    colorScheme: "dark",
    contrast: "more",
    reducedMotion: "no-preference",
  });
  await page.goto("http://127.0.0.1:4178/?revision=interaction-polish");
  await page.waitForFunction(() => window.notebookDebug);
  await page.evaluate(() => {
    notebookDebug.engine.step = () => {};
    notebookDebug.select([]);
  });
  for (const item of [
    undefined,
    Object.keys(await page.evaluate(() => notebookDebug.document.objects)).find(
      (id) => id,
    ),
  ]) {
    await page.evaluate((item) => {
      notebookDebug.select(item ? [item] : []);
      notebookDebug.show({ kind: "menu", point: [180, 180], item });
    }, item);
    const row = page
      .locator(".notebook-menu [role=menuitem]:not(:disabled)")
      .first();
    await row.waitFor();
    await page.waitForTimeout(400);
    const base = await row.locator("svg").first().boundingBox(),
      r = await row.boundingBox();
    await page.mouse.move(r.x + r.width / 2, r.y + r.height / 2);
    await page.mouse.down();
    await page.evaluate(async () => {
      for (let i = 0; i < 10; i++) await new Promise(requestAnimationFrame);
    });
    const held = await row.evaluate((p) => {
      const shell = p.closest(".glass-surface"),
        pill = shell.querySelector(".glass-hover-pill"),
        s = getComputedStyle(shell);
      return {
        pressed: shell.dataset.pressed,
        scale: new DOMMatrix(s.transform).a,
        clip: s.clipPath,
        overflow: s.overflow,
        pill: Number(getComputedStyle(pill).opacity),
      };
    });
    const enlarged = await row.locator("svg").first().boundingBox();
    check(
      (item ? "Multi-row" : "Single-row") +
        " native WebKit menu keeps the entire press and pill despite focus blur",
      held.pressed === "true" &&
        held.scale > 1.025 &&
        held.pill > 0.9 &&
        held.clip === "none" &&
        held.overflow === "visible" &&
        enlarged.width / base.width > 1.025,
      held,
    );
    const file =
      "webkit-fallback-" + (item ? "multi" : "single") + "-pressed.png";
    await page.screenshot({ path: path.join(out, file) });
    screenshots.push(file);
    await page.mouse.up();
    await page.evaluate(() => notebookDebug.show(null));
  }
  const b = page.getByRole("button", { name: "New node", exact: true });
  // The toolbar button's actual accessible label may be "Add node".
  const visible = page.locator(".toolbar-graph button:not(:disabled)").first(),
    r = await visible.boundingBox();
  await page.mouse.move(r.x + r.width / 2, r.y + r.height / 2);
  await page.mouse.down();
  await page.evaluate(async () => {
    for (let i = 0; i < 10; i++) await new Promise(requestAnimationFrame);
  });
  check(
    "Native WebKit toolbar scales its glass and contents together",
    await visible.evaluate(
      (p) =>
        new DOMMatrix(getComputedStyle(p.closest(".glass-surface")).transform)
          .a > 1.025,
    ),
  );
  await page.mouse.up();
  await page.evaluate(() => notebookDebug.show(null));
  const node = page.locator(".graph-node-face").first();
  const ordinary = await node.boundingBox();
  await page.mouse.move(
    ordinary.x + ordinary.width / 2,
    ordinary.y + ordinary.height / 2,
  );
  await page.mouse.down();
  await page.waitForTimeout(180);
  const lifted = await node.boundingBox();
  check(
    "Native WebKit node receives whole-object press enlargement",
    lifted.width / ordinary.width > 1.015,
    lifted.width / ordinary.width,
  );
  await page.waitForFunction(() => notebookDebug.gesture?.kind === "connect");
  await page.evaluate(async () => {
    for (let i = 0; i < 10; i++) await new Promise(requestAnimationFrame);
  });
  const held = await node.boundingBox();
  check(
    "Native WebKit desktop long press starts a connection and removes the lift",
    Math.abs(held.width / ordinary.width - 1) < 0.003,
    held.width / ordinary.width,
  );
  await page.mouse.up();
  await page.evaluate(() => notebookDebug.cancelGesture());
  await page.setViewportSize({ width: 390, height: 844 });
  await page.evaluate(() => {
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
  await page.evaluate(async () => {
    for (let i = 0; i < 10; i++) await new Promise(requestAnimationFrame);
  });
  check(
    "WebKit touch press displays the same pill and whole-shell scale",
    await page.evaluate(() => {
      const s = document.querySelector(".notebook-toolbar [data-pressed=true]"),
        p = s?.querySelector(".glass-hover-pill");
      return (
        s &&
        new DOMMatrix(getComputedStyle(s).transform).a > 1.025 &&
        Number(getComputedStyle(p).opacity) > 0.9
      );
    }),
  );
  let file = "webkit-fallback-mobile-pressed.png";
  await page.screenshot({ path: path.join(out, file) });
  screenshots.push(file);
  await page.evaluate(() => {
    document
      .querySelector(".toolbar-graph button:not(:disabled)")
      .dispatchEvent(
        new PointerEvent("pointerup", {
          bubbles: true,
          pointerType: "touch",
          pointerId: 71,
          button: 0,
        }),
      );
    notebookDebug.show({ kind: "physics" });
  });
  await page.waitForTimeout(500);
  const sheet = await page.locator(".notebook-sheet").evaluate((p) => {
    const s = getComputedStyle(p),
      r = p.getBoundingClientRect();
    return {
      bottom: r.bottom,
      viewport: innerHeight,
      radii: [s.borderBottomLeftRadius, s.borderBottomRightRadius],
      animation: getComputedStyle(p.querySelector(".sheet-panel"))
        .animationName,
    };
  });
  check(
    "WebKit mobile sheet is flush to the bottom, square below and animates upward",
    Math.abs(sheet.bottom - sheet.viewport) < 0.5 &&
      sheet.radii.every((v) => v === "0px") &&
      sheet.animation === "sheet-present-mobile",
    sheet,
  );
  file = "webkit-fallback-bottom-sheet.png";
  await page.screenshot({ path: path.join(out, file) });
  screenshots.push(file);
  check("No browser exceptions", errors.length === 0, errors);
} catch (e) {
  errors.push(String(e.stack || e));
  check("Fallback interaction run completed", false, String(e));
} finally {
  await browser.close();
  await fs.writeFile(
    path.join(out, "webkit-fallback-report.json"),
    JSON.stringify(
      {
        engine: "webkit",
        build,
        mode: "prefers-contrast: more; native CSS fallback",
        checks,
        screenshots,
        errors,
      },
      null,
      2,
    ),
  );
}
if (checks.some((c) => !c.pass) || errors.length) process.exitCode = 1;
