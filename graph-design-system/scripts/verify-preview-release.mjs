import fs from "node:fs/promises";
import path from "node:path";
import crypto from "node:crypto";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";
import { installFrameCapture, captureFrame } from "./browserFrameCapture.mjs";
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), ".."),
  out = path.join(root, "preview/qa/preview-release");
await fs.mkdir(out, { recursive: true });
const { chromium, webkit } = createRequire(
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
const check = (name, pass, detail) => {
  report.checks.push({ name, pass: !!pass, detail });
  console.log((pass ? "PASS " : "FAIL ") + name + " " + JSON.stringify(detail));
};
const page = await browser.newPage({ viewport: { width: 1024, height: 700 } });
page.setDefaultTimeout(60000);
page.on("pageerror", (e) => report.errors.push(String(e)));
await installFrameCapture(page);
const frames = () =>
  page.evaluate(async () => {
    for (let i = 0; i < 4; i++) await new Promise(requestAnimationFrame);
  });
const shot = async (name) => {
  const file = engine + "-" + name + ".png";
  await captureFrame(page, { path: path.join(out, file) });
  report.screenshots.push(file);
};
try {
  await page.goto("http://127.0.0.1:4178/?revision=preview-release");
  await page.waitForFunction(() => window.notebookDebug);
  for (const entering of [true, false]) {
    await page.evaluate((entering) => {
      const c = notebookDebug;
      c.engine.step = () => {};
      c.importJSON(
        JSON.stringify({
          schemaVersion: 1,
          objects: {
            g: { type: "group", parent: null, label: "Target group" },
            a: {
              type: "node",
              parent: entering ? null : "g",
              label: "Dragged note",
            },
            b: { type: "node", parent: "g", label: "Group member" },
          },
          edges: {},
          layout: {
            positions: {
              g: [0, 0],
              a: entering ? [-260, 0] : [-90, 0],
              b: entering ? [0, 0] : [90, 0],
            },
          },
          settings: {},
        }),
      );
      c.camera = { x: 420, y: 320, z: 0.7 };
      c.undoStack = [];
      c.redoStack = [];
      c.publish();
    }, entering);
    await frames();
    const preview = await page.evaluate((entering) => {
      const c = notebookDebug;
      window.__originalNow = performance.now.bind(performance);
      window.__time = __originalNow();
      performance.now = () => __time;
      window.__before = c.exportJSON();
      const from = c.toScreen(c.engine.center("a"));
      window.__end = entering
        ? c.toScreen([
            c.engine.center("g")[0] + 110,
            c.engine.center("g")[1] + 40,
          ])
        : [from[0] + 600, from[1]];
      c.down(
        {
          pointerId: 1,
          pointerType: "mouse",
          button: 0,
          shiftKey: false,
          altKey: false,
          ctrlKey: false,
          metaKey: false,
        },
        from,
        { object: "a" },
      );
      c.move(1, __end);
      return {
        active: !!c.gesture.drop,
        until: c.gesture.drop?.until,
        now: __time,
        parent: c.document.objects.a.parent,
      };
    }, entering);
    check(
      (entering ? "Entry" : "Departure") +
        " preview retains original membership while held",
      preview.active &&
        preview.until - preview.now === 500 &&
        preview.parent === (entering ? null : "g"),
      preview,
    );
    await frames();
    await shot((entering ? "entry" : "departure") + "-preview");
    const done = await page.evaluate((entering) => {
      const c = notebookDebug;
      __time += 100;
      const p = c.engine.center("a").slice();
      c.up(1, __end);
      performance.now = __originalNow;
      return {
        parent: c.document.objects.a.parent,
        world: c.engine.center("a"),
        oldWorld: p,
        history: c.undoStack.length,
        budgets: c.engine.hullBudgets.size,
        returns: c.engine.returnHulls.size,
      };
    }, entering);
    check(
      (entering ? "Entry" : "Departure") +
        " release at 100ms commits new membership without movement",
      done.parent === (entering ? "g" : null) &&
        JSON.stringify(done.world) === JSON.stringify(done.oldWorld) &&
        done.history === 1 &&
        done.budgets === 0 &&
        done.returns === 0,
      done,
    );
    await frames();
    await shot((entering ? "entry" : "departure") + "-released");
    const undo = await page.evaluate(() => {
      notebookDebug.undo();
      return notebookDebug.exportJSON() === __before;
    });
    check(
      (entering ? "Entry" : "Departure") + " release undo restores exact graph",
      undo,
    );
  }
  check("No runtime errors", report.errors.length === 0, report.errors);
} finally {
  await browser.close();
  await fs.writeFile(
    path.join(out, engine + "-report.json"),
    JSON.stringify(report, null, 2),
  );
}
if (report.errors.length || report.checks.some((c) => !c.pass))
  process.exitCode = 1;
