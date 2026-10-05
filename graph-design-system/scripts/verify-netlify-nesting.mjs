import fs from "node:fs/promises";
import path from "node:path";
import { createRequire } from "node:module";
import { installFrameCapture, captureFrame } from "./browserFrameCapture.mjs";
const root = process.cwd();
const out = path.join(root, "preview/qa/netlify-nesting");
await fs.mkdir(out, { recursive: true });
const { chromium, webkit, devices } = createRequire(
  path.join(process.env.GRAPH_DS_BROWSER_MODULE_ROOT, "../package.json"),
)("playwright");
const engine = process.argv[2] || "chromium";
const deployment = JSON.parse(
  await fs.readFile("qa/netlify-deployment.json", "utf8"),
);
const browser = await (engine === "webkit" ? webkit : chromium).launch({
  headless: true,
  ...(engine === "chromium" ? { args: ["--enable-unsafe-swiftshader"] } : {}),
});
const report = {
  engine,
  url: deployment.url,
  build: deployment.build,
  checks: [],
  screenshots: [],
  errors: [],
};
const check = (name, pass, detail) => {
  report.checks.push({ name, pass: !!pass, detail });
  console.log((pass ? "PASS " : "FAIL ") + name + " " + JSON.stringify(detail));
};
async function shot(page, name) {
  const file = engine + "-" + name + ".png";
  await captureFrame(page, { path: path.join(out, file) });
  report.screenshots.push(file);
}
async function frames(page, n = 4) {
  await page.evaluate(async (n) => {
    for (let i = 0; i < n; i++) await new Promise(requestAnimationFrame);
  }, n);
}
try {
  for (const mobile of [false, true]) {
    const page = await browser.newPage(
      mobile
        ? { ...devices["iPhone 13"], defaultBrowserType: undefined }
        : { viewport: { width: 1100, height: 800 } },
    );
    page.setDefaultTimeout(60000);
    page.on("pageerror", (e) => report.errors.push(String(e)));
    page.on("response", (r) => {
      if (r.status() >= 400)
        report.errors.push("HTTP " + r.status() + " " + r.url());
    });
    await installFrameCapture(page);
    const response = await page.goto(
      deployment.url + "/?revision=netlify-nesting",
    );
    check(
      (mobile ? "Phone" : "Desktop") + " public editor responds",
      response.status() === 200,
      response.status(),
    );
    await page.waitForFunction(() => window.notebookDebug);
    await frames(page, 8);
    const controls = await page
      .locator(".notebook-toolbar .glass-surface--row")
      .evaluateAll((rows) =>
        rows.map((row) => ({
          face: row
            .querySelector(".glass-surface__backdrop")
            .getBoundingClientRect().height,
          hit: row.querySelector(".glass-cell").getBoundingClientRect().height,
          icons: [...row.querySelectorAll(".glass-button__icon svg")].map(
            (i) => ({
              width: i.getBoundingClientRect().width,
              height: i.getBoundingClientRect().height,
            }),
          ),
        })),
      );
    check(
      (mobile ? "Phone" : "Desktop") + " visible glass is 44px",
      controls.length === 3 &&
        controls.every((r) => Math.abs(r.face - 44) < 0.1),
      controls,
    );
    check(
      (mobile ? "Phone" : "Desktop") +
        " icons are 20px and touch targets at least 44px",
      controls.every(
        (r) =>
          r.hit >= 44 &&
          r.icons.every(
            (i) =>
              Math.abs(i.width - 20) < 0.1 && Math.abs(i.height - 20) < 0.1,
          ),
      ),
      controls,
    );
    const material = await page
      .locator(".notebook-toolbar .glass-cell")
      .first()
      .evaluate((cell) => ({
        color: getComputedStyle(cell).color,
        font: getComputedStyle(cell).fontFamily,
        fill: getComputedStyle(cell).getPropertyValue("--glass-fill").trim(),
        refracted: cell
          .closest(".glass-surface")
          .querySelector(".glass-surface__backdrop").dataset.refracted,
      }));
    check(
      (mobile ? "Phone" : "Desktop") +
        " bundled theme and material load online",
      material.color !== "rgb(0, 0, 0)" &&
        material.fill.length > 0 &&
        material.font.includes("apple"),
      material,
    );
    await shot(page, mobile ? "phone-controls" : "desktop-controls");
    if (mobile) {
      await page.close();
      continue;
    }
    const fixture = (empty) => ({
      schemaVersion: 1,
      objects: {
        outer: { type: "group", parent: null, label: "Parent" },
        inner: {
          type: "group",
          parent: "outer",
          label: empty ? "Empty child" : "Child",
        },
        ...(empty
          ? {}
          : {
              a: { type: "node", parent: "inner", label: "First note" },
              b: { type: "node", parent: "inner", label: "Second note" },
            }),
        c: { type: "node", parent: "outer", label: "Sibling" },
      },
      edges: {},
      layout: {
        positions: {
          outer: [0, 0],
          inner: [0, 0],
          ...(empty ? {} : { a: [-80, 0], b: [80, 0] }),
          c: [0, 160],
        },
      },
      settings: {},
    });
    for (const empty of [false, true]) {
      await page.evaluate((doc) => {
        const c = notebookDebug;
        c.engine.step = () => {};
        c.importJSON(JSON.stringify(doc));
        c.camera = { x: 180, y: 330, z: 0.8 };
        c.select(["inner"]);
        c.publish();
        window.__now = performance.now();
        window.__realNow = performance.now.bind(performance);
        performance.now = () => window.__now;
      }, fixture(empty));
      await frames(page, 4);
      await shot(page, (empty ? "empty" : "child") + "-before");
      const preview = await page.evaluate(() => {
        const c = notebookDebug;
        window.__shape = JSON.stringify(c.engine.shapes.get("inner").points);
        const origin = c.engine.center("inner");
        window.__start = c.toScreen(origin);
        window.__pointer = {
          pointerId: 1,
          pointerType: "mouse",
          button: 0,
          shiftKey: false,
          altKey: false,
          ctrlKey: false,
          metaKey: false,
        };
        c.down(__pointer, __start, { object: "inner" });
        c.move(1, [__start[0] + 560, __start[1]]);
        return {
          departing: c.gesture.drop?.departing,
          unchanged:
            JSON.stringify(c.engine.shapes.get("inner").points) === __shape,
          parent: c.document.objects.inner.parent,
          hidden: !!c.engine.returnPolygon("outer"),
        };
      });
      check(
        (empty ? "Empty" : "Populated") +
          " child departure preserves geometry and return preview",
        preview.departing &&
          preview.unchanged &&
          preview.hidden &&
          preview.parent === "outer",
        preview,
      );
      await frames(page, 4);
      await shot(page, (empty ? "empty" : "child") + "-preview");
      const done = await page.evaluate(() => {
        __now += 500;
        const c = notebookDebug;
        c.frame(1 / 120);
        c.up(1, [__start[0] + 560, __start[1]]);
        performance.now = __realNow;
        return {
          parent: c.document.objects.inner.parent,
          hidden: c.engine.returnHulls.size,
          shape:
            JSON.stringify(c.engine.shapes.get("inner").points) === __shape,
        };
      });
      check(
        (empty ? "Empty" : "Populated") +
          " child exits after 500ms without collapse",
        done.parent === null && done.hidden === 0 && done.shape,
        done,
      );
      await frames(page, 4);
      await shot(page, (empty ? "empty" : "child") + "-after");
    }
    await page.close();
  }
  check("No browser runtime errors", report.errors.length === 0, report.errors);
} finally {
  await browser.close();
  await fs.writeFile(
    path.join(out, engine + "-report.json"),
    JSON.stringify(report, null, 2),
  );
}
if (report.checks.some((c) => !c.pass) || report.errors.length)
  process.exitCode = 1;
