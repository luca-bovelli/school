import fs from "node:fs/promises";
import path from "node:path";
import crypto from "node:crypto";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const require = createRequire(
  path.join(
    process.env.GRAPH_DS_BROWSER_MODULE_ROOT || path.join(root, "node_modules"),
    "../package.json",
  ),
);
const { chromium, webkit } = require("playwright");
const directory = path.join(root, "preview/qa/visual-audit");
await fs.mkdir(directory, { recursive: true });
const engineName = process.argv[2] || "Chromium",
  engine = engineName === "Chromium" ? chromium : webkit;
const manifest = {
  engine: engineName,
  capturePolicy:
    "UI catalogue uses reduced motion for stable photographs; normal-motion selection and moving-panel checks are in refinements.",
  date: new Date().toISOString(),
  buildSHA256: crypto
    .createHash("sha256")
    .update(await fs.readFile(path.join(root, "preview/index.html")))
    .digest("hex"),
  frames: [],
  checks: [],
  errors: [],
};
const browser = await engine.launch({
  headless: true,
  ...(engineName === "Chromium"
    ? { args: ["--enable-unsafe-swiftshader"] }
    : {}),
});
function check(name, pass, detail) {
  manifest.checks.push({ name, pass: !!pass, detail });
  console.log(
    (pass ? "PASS " : "FAIL ") +
      engineName +
      " " +
      name +
      (detail ? " " + JSON.stringify(detail) : ""),
  );
}
const pointer = {
  pointerId: 99,
  pointerType: "mouse",
  button: 0,
  shiftKey: false,
  ctrlKey: false,
  metaKey: false,
  altKey: false,
};
async function record(page, state, caption, options = {}) {
  await page.waitForTimeout(options.delay ?? 220);
  // Record the settled top-layer panel; WebKit may start its opening animation late.
  await page.waitForFunction(
    () => {
      const sheet = document.querySelector(".ds-sheet[open]");
      const menu = document.querySelector(".notebook-menu");
      const menuReady =
        !menu ||
        (menu.getAnimations().every((a) => a.playState === "finished") &&
          parseFloat(getComputedStyle(menu).opacity) > 0.999 &&
          Math.abs(menu.getBoundingClientRect().width - menu.offsetWidth) <
            0.5);
      return (
        menuReady &&
        (!sheet ||
          (sheet.getAnimations().every((a) => a.playState === "finished") &&
            (document.documentElement.dataset.transparency === "reduce" ||
              sheet.dataset.progressiveBlur === "true" ||
              !!sheet.dataset.glassFallback)))
      );
    },
    undefined,
    { timeout: 15000 },
  );
  const viewport = page.viewportSize(),
    file =
      engineName.toLowerCase() +
      "-" +
      viewport.width +
      "x" +
      viewport.height +
      "-" +
      state +
      ".png";
  const metadata = await page.evaluate(() => {
    const c = window.notebookDebug,
      rect = (e) => {
        const r = e.getBoundingClientRect();
        return {
          x: r.x,
          y: r.y,
          width: r.width,
          height: r.height,
          right: r.right,
          bottom: r.bottom,
        };
      };
    const bar = document.querySelector(".notebook-toolbar"),
      menu = document.querySelector(".notebook-menu"),
      sheet = document.querySelector(".ds-sheet[open]");
    return {
      viewport: { width: innerWidth, height: innerHeight },
      pageOverflow: document.documentElement.scrollWidth > innerWidth,
      transparency: document.documentElement.dataset.transparency,
      bar: bar
        ? {
            ...rect(bar),
            scrollLeft: bar.scrollLeft,
            scrollWidth: bar.scrollWidth,
            buttons: [...bar.querySelectorAll("button")].map((e) => ({
              label: e.getAttribute("aria-label"),
              disabled: e.disabled,
              ...rect(e),
            })),
          }
        : null,
      menu: menu
        ? {
            ...rect(menu),
            rows: [...menu.querySelectorAll("[role=menuitem]")].map((e) => ({
              label: e.getAttribute("aria-label"),
              ...rect(e),
            })),
          }
        : null,
      sheet: sheet
        ? {
            name: sheet.getAttribute("aria-label"),
            ...rect(sheet),
            focused: sheet.contains(document.activeElement),
          }
        : null,
      controller: c
        ? {
            selected: c.selected,
            parents: Object.fromEntries(
              Object.entries(c.document.objects).map(([id, o]) => [
                id,
                o.parent,
              ]),
            ),
            positions: c.document.layout.positions,
            gesture: c.gesture
              ? {
                  kind: c.gesture.kind,
                  drop: c.gesture.drop,
                  held: c.gesture.held,
                }
              : null,
            now: performance.now(),
            returnHulls: [...c.engine.returnHulls.keys()],
            hullBudgets: [...c.engine.hullBudgets],
            pinned: [...c.engine.pinned],
            undo: c.undoStack.length,
            redo: c.redoStack.length,
            camera: c.camera,
            liveSimulation: window.auditLiveTrace,
            liveInitial: window.auditLiveInitial,
          }
        : null,
      glassSurfaces: document.querySelectorAll("[data-refracted=true]").length,
    };
  });
  const clip = options.selector
    ? await page.locator(options.selector).boundingBox()
    : null;
  if (options.selector)
    await page
      .locator(options.selector)
      .screenshot({ path: path.join(directory, file), animations: "disabled" });
  else
    await page.screenshot({
      path: path.join(directory, file),
      animations: options.freezeAnimations ? "disabled" : "allow",
    });
  const entry = { file, state, caption, viewport, metadata, clip };
  manifest.frames.push(entry);
  console.log("FRAME " + file);
  return entry;
}
async function fixture(page, grouped = false, live = false) {
  await page.evaluate(
    ({ grouped, live }) => {
      const c = window.notebookDebug;
      window.auditLiveTrace = [];
      if (window.auditRestoreClock) {
        window.auditRestoreClock();
        window.auditRestoreClock = null;
      }
      c.cancelGesture();
      c.show(null);
      c.importJSON(
        JSON.stringify({
          schemaVersion: 1,
          objects: {
            ...(grouped
              ? { g: { type: "group", parent: null, label: "Ideas" } }
              : {}),
            a: {
              type: "node",
              parent: grouped ? "g" : null,
              label: "Alpha",
              content: "A note to edit",
            },
            b: { type: "node", parent: grouped ? "g" : null, label: "Beta" },
            d: { type: "node", parent: null, label: "Delta" },
          },
          edges: {},
          layout: {
            positions: grouped
              ? { g: [0, -110], a: [-85, 0], b: [85, 0], d: [0, 170] }
              : { a: [-85, -90], b: [85, -90], d: [0, 120] },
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
      c.camera = { x: innerWidth / 2, y: innerHeight / 2, z: 1 };
      c.selected = [];
      c.undoStack = [];
      c.redoStack = [];
      c.message = "";
      window.auditStepOriginal ||= Object.getPrototypeOf(c.engine).step;
      c.engine.step = live ? window.auditStepOriginal : () => {};
      c.engine.rebuild();
      c.publish();
    },
    { grouped, live },
  );
  await page.waitForTimeout(200);
}
const point = (page, id) =>
  page.evaluate(
    (id) =>
      window.notebookDebug.toScreen(window.notebookDebug.engine.center(id)),
    id,
  );
async function close(page) {
  await page.keyboard.press("Escape");
  await page.waitForTimeout(180);
}
async function openMenu(page, id, at) {
  await page.evaluate(
    ({ id, at }) => {
      const c = window.notebookDebug;
      c.select(id ? [id] : []);
      c.show({ kind: "menu", item: id || undefined, point: at });
    },
    { id, at },
  );
  await page.waitForTimeout(250);
}
async function clock(page) {
  await page.evaluate(() => {
    const original = performance.now.bind(performance);
    window.auditTick = 10000;
    Object.defineProperty(performance, "now", {
      configurable: true,
      value: () => window.auditTick,
    });
    window.auditRestoreClock = () =>
      Object.defineProperty(performance, "now", {
        configurable: true,
        value: original,
      });
  });
}
async function timedGroup(page) {
  await fixture(page, true);
  await clock(page);
  const start = await point(page, "a");
  await page.evaluate(
    ({ start, pointer }) => {
      const c = window.notebookDebug;
      c.down(pointer, start, { object: "a" });
      c.move(pointer.pointerId, [start[0], start[1] + 420]);
    },
    { start, pointer },
  );
  let f = await record(
    page,
    "group-exit-000",
    "Departure begins: the real node is outside, visible hull excludes it; hidden return exists only during preview",
  );
  check(
    "Exit begins with one full half-second and unchanged membership",
    f.metadata.controller.parents.a === "g" &&
      f.metadata.controller.gesture.drop.until === 10500 &&
      f.metadata.controller.returnHulls.includes("g"),
  );
  await page.evaluate(() => {
    window.auditTick = 10250;
    window.notebookDebug.frame(1 / 120);
  });
  f = await record(
    page,
    "group-exit-250",
    "250ms: still a member, departure preview and hidden return remain",
  );
  check(
    "Exit at 250ms retains membership and hidden return",
    f.metadata.controller.parents.a === "g" &&
      f.metadata.controller.returnHulls.includes("g"),
  );
  await page.evaluate(() => {
    window.auditTick = 10499;
    window.notebookDebug.frame(1 / 120);
  });
  f = await record(
    page,
    "group-exit-499",
    "499ms: membership is still provisional",
  );
  check(
    "Exit at 499ms remains provisional",
    f.metadata.controller.parents.a === "g" &&
      f.metadata.controller.gesture.drop?.departing,
  );
  await page.evaluate(() => {
    window.auditTick = 10501;
    window.notebookDebug.frame(1 / 120);
  });
  f = await record(
    page,
    "group-exit-501",
    "501ms: departure commits; hidden return hull has expired",
  );
  check(
    "Exit at 501ms commits and ends the return hull",
    f.metadata.controller.parents.a === null &&
      !f.metadata.controller.returnHulls.length,
  );
  await page.evaluate(() =>
    window.notebookDebug.up(99, window.notebookDebug.gesture.point),
  );
  await page.getByRole("button", { name: "Undo", exact: true }).click();
  f = await record(
    page,
    "group-exit-undo",
    "Undo restores the complete group and layout",
  );
  check(
    "Exit is reversible as one command",
    f.metadata.controller.parents.a === "g",
  );
  await fixture(page, true);
  await clock(page);
  const returnStart = await point(page, "a");
  await page.evaluate(
    ({ start, pointer }) => {
      const c = window.notebookDebug;
      c.down(pointer, start, { object: "a" });
      c.move(99, [start[0], start[1] + 420]);
      window.auditTick = 10250;
      c.move(99, start);
    },
    { start: returnStart, pointer },
  );
  f = await record(
    page,
    "group-return-250",
    "Returning during the preview restores visible membership",
  );
  check(
    "Returning at 250ms cancels departure",
    f.metadata.controller.parents.a === "g" &&
      !f.metadata.controller.gesture.drop &&
      !f.metadata.controller.returnHulls.length,
  );
  await fixture(page, true);
  await page.evaluate(() => {
    const c = window.notebookDebug;
    c.select(["a"]);
    c.reparent(null);
    c.show(null);
    c.undoStack = [];
    c.engine.rebuild();
    c.publish();
  });
  await clock(page);
  const entryStart = await point(page, "a"),
    entryEnd = await point(page, "g");
  await page.evaluate(
    ({ start, end, pointer }) => {
      const c = window.notebookDebug;
      c.down(pointer, start, { object: "a" });
      c.move(99, end);
    },
    { start: entryStart, end: entryEnd, pointer },
  );
  f = await record(
    page,
    "group-entry-000",
    "Entry begins at the perimeter; membership remains outside",
  );
  check(
    "Entry starts a half-second dwell",
    f.metadata.controller.parents.a === null &&
      f.metadata.controller.gesture.drop?.parent === "g",
  );
  await page.evaluate(() => {
    window.auditTick = 10250;
    window.notebookDebug.frame(1 / 120);
  });
  f = await record(page, "group-entry-250", "250ms: entry remains provisional");
  check(
    "Entry at 250ms remains outside",
    f.metadata.controller.parents.a === null,
  );
  await page.evaluate(() => {
    window.auditTick = 10499;
    window.notebookDebug.frame(1 / 120);
  });
  f = await record(
    page,
    "group-entry-499",
    "499ms: still outside, awaiting a complete half-second",
  );
  check(
    "Entry at 499ms remains outside",
    f.metadata.controller.parents.a === null,
  );
  await page.evaluate(() => {
    window.auditTick = 10501;
    window.notebookDebug.frame(1 / 120);
  });
  f = await record(
    page,
    "group-entry-501",
    "501ms: continuous intersection joins the group",
  );
  check(
    "Entry at 501ms joins the group",
    f.metadata.controller.parents.a === "g",
  );
  await fixture(page, true, true);
  // Use a clear geometric departure: a 420px drag at this zoom exceeds the live hull budget.
  await page.evaluate(() => {
    const c = window.notebookDebug;
    c.document.objects.c = { type: "node", parent: "g", label: "Gamma" };
    c.document.layout.positions.c = [85, 30];
    c.engine.rebuild();
    c.camera.z = 0.65;
    const step = c.engine.step;
    c.engine.step = function (dt) {
      const before = c.document.layout.positions.b.slice();
      const preview =
        c.gesture?.drop?.departing && c.document.objects.a.parent === "g";
      step.call(this, dt);
      if (preview && window.auditLiveTrace.length < 500) {
        const after = c.document.layout.positions.b;
        window.auditLiveTrace.push({
          now: performance.now(),
          movement: Math.hypot(after[0] - before[0], after[1] - before[1]),
          pinned: [...c.engine.pinned],
        });
      }
    };
    c.publish();
  });
  const liveStart = await point(page, "a");
  await page.evaluate(
    ({ start, pointer }) => {
      const c = window.notebookDebug;
      c.down(pointer, start, { object: "a" });
      c.move(99, [start[0], start[1] + 420]);
      window.auditLiveBefore = { ...c.document.layout.positions };
      window.auditLiveParent = c.document.objects.a.parent;
      window.auditLiveInitial = {
        now: performance.now(),
        parent: c.document.objects.a.parent,
        drop: c.gesture?.drop ? { ...c.gesture.drop } : null,
        returnHulls: [...c.engine.returnHulls.keys()],
        pinned: [...c.engine.pinned],
      };
    },
    { start: liveStart, pointer },
  );
  f = await record(
    page,
    "group-live-before",
    "Real-time drag after its initial event; recorded initial state proves departure began",
    { delay: 0 },
  );
  check(
    "Live drag clears the bounded hull and starts preview",
    f.metadata.controller.liveInitial?.drop?.departing &&
      f.metadata.controller.liveInitial.returnHulls.includes("g") &&
      f.metadata.controller.liveInitial.parent === "g",
  );
  const liveBefore = f.metadata.controller.positions.b;
  await page.waitForTimeout(200);
  f = await record(
    page,
    "group-live-during",
    "Real-clock sibling motion; recorded engine steps verify movement during the half-second preview",
    { delay: 0 },
  );
  check(
    "Live siblings move during the preview",
    await page.evaluate(() =>
      window.auditLiveTrace.some(
        (t) =>
          t.movement > 0.01 && t.pinned.length === 1 && t.pinned[0] === "a",
      ),
    ),
  );
  await page.waitForTimeout(650);
  f = await record(
    page,
    "group-live-after",
    "Real-time departure commits after the full half-second",
    {
      delay: 0,
    },
  );
  check(
    "Real-time departure commits after half a second",
    f.metadata.controller.parents.a === null &&
      !f.metadata.controller.returnHulls.length,
  );
  await fixture(page);
}
async function notebook(page, width, height, mobile) {
  await page.goto("http://127.0.0.1:4178/");
  await page.waitForFunction(
    () => window.notebookDebug && document.querySelector(".graph-node"),
  );
  await page.evaluate(() => document.fonts.ready);
  await record(
    page,
    "default",
    "Default notebook; pure black workspace and one toolbar row",
  );
  await fixture(page);
  let f = await record(
    page,
    "toolbar-idle",
    "Disabled states before selection",
  );
  check(
    width + "px toolbar targets and row geometry",
    f.metadata.bar.buttons.length === 9 &&
      f.metadata.bar.buttons.every(
        (b) =>
          b.width >= 44 &&
          b.height >= 44 &&
          Math.abs(b.y - f.metadata.bar.buttons[0].y) < 1,
      ) &&
      !f.metadata.pageOverflow,
  );
  if (mobile) {
    const bar = page.locator(".notebook-toolbar"),
      r = await bar.boundingBox();
    if (engineName === "Chromium") {
      const cdp = await page.context().newCDPSession(page);
      await cdp.send("Input.dispatchTouchEvent", {
        type: "touchStart",
        touchPoints: [{ x: width - 50, y: r.y + r.height / 2, id: 1 }],
      });
      for (let x = width - 75; x >= 50; x -= 25) {
        await cdp.send("Input.dispatchTouchEvent", {
          type: "touchMove",
          touchPoints: [{ x, y: r.y + r.height / 2, id: 1 }],
        });
        await page.waitForTimeout(12);
      }
      await cdp.send("Input.dispatchTouchEvent", {
        type: "touchEnd",
        touchPoints: [],
      });
      await page.waitForTimeout(150);
    } else {
      await page.mouse.move(width - 50, r.y + r.height / 2);
      await bar.dispatchEvent("wheel", {
        deltaY: 280,
        bubbles: true,
        cancelable: true,
      });
      await page.waitForTimeout(150);
    }
    f = await record(
      page,
      "toolbar-scroll",
      "Input scrolls the single row to reveal history",
    );
    check(
      width + "px horizontal toolbar accepts scrolling input",
      f.metadata.bar.scrollLeft > 0,
    );
    await bar.evaluate((e) => (e.scrollLeft = 0));
  }
  await page.getByRole("button", { name: "Alpha", exact: true }).click();
  await record(
    page,
    "toolbar-selected",
    "Graph actions enabled for one selected note",
  );
  if (!mobile) {
    await page
      .getByRole("button", { name: "Duplicate selection", exact: true })
      .hover();
    f = await record(
      page,
      "toolbar-hover",
      "Visible hover pill is inset within the smaller shell",
    );
    check(
      "Toolbar hover pill remains distinctly inset",
      await page
        .locator(".toolbar-graph .glass-hover-pill")
        .evaluate((e) => Math.abs(e.getBoundingClientRect().height - 32) < 0.1),
    );
    await page.mouse.down();
    await record(
      page,
      "toolbar-pressed",
      "Pressed surface and retained touch target",
      {
        delay: 50,
      },
    );
    await page.mouse.up();
    await fixture(page);
    await page.getByRole("button", { name: "Alpha", exact: true }).click();
    await page
      .getByRole("button", { name: "Duplicate selection", exact: true })
      .hover();
    await page.evaluate(() => window.notebookDebug.select());
    await record(
      page,
      "toolbar-disabled-hover",
      "Disabling a hovered action clears its highlight",
    );
    check(
      "Disabled action clears the stationary hover pill",
      (await page.locator(".toolbar-graph .glass-hover-pill").count()) === 0,
    );
    await page.mouse.move(0, 0);
    await page.evaluate(() => {
      document.activeElement?.blur();
      document.body.focus();
    });
    await page.getByRole("button", { name: "File", exact: true }).focus();
    await page.keyboard.press("Shift+Tab");
    await page.keyboard.press("Tab");
    await record(
      page,
      "toolbar-keyboard-focus",
      "Keyboard focus uses the same inset size as hover",
    );
    check(
      "Keyboard focus has a 32px inset pill in a 44px target",
      await page.evaluate(() => {
        const e = document.activeElement;
        return (
          e?.getAttribute("aria-label") === "File" &&
          getComputedStyle(e, "::before").top === "6px"
        );
      }),
    );
    await fixture(page);
  }
  const menuPoint = [
    Math.min(width - 280, Math.max(12, width / 2 - 30)),
    Math.max(40, height / 2 - 100),
  ];
  await openMenu(page, "a", menuPoint);
  await record(
    page,
    "node-menu",
    "Flat node context: edit, duplicate, group, delete",
  );
  await close(page);
  await openMenu(page, null, [width - 5, height - 5]);
  f = await record(
    page,
    "canvas-menu-edge",
    "Canvas menu clamped inside the bottom-right viewport edge",
  );
  check(
    "Canvas menu remains within viewport",
    f.metadata.menu.right <= width - 10 &&
      f.metadata.menu.bottom <= height - 10,
  );
  await close(page);
  await page.evaluate(() => {
    const c = window.notebookDebug;
    c.select(["a", "b"]);
    c.group();
    c.show(null);
    window.auditGroup = c.selected[0];
    c.engine.step = () => {};
  });
  await openMenu(page, await page.evaluate(() => window.auditGroup), menuPoint);
  f = await record(page, "group-menu", "Single selected group offers Ungroup");
  check(
    "Group menu exposes Ungroup without submenus",
    f.metadata.menu.rows.map((r) => r.label).join(",") ===
      "Rename group,Duplicate,Ungroup,Delete",
  );
  await page
    .getByRole("menuitem", { name: "Rename group", exact: true })
    .click();
  await record(page, "rename", "Rename group panel");
  await close(page);
  await fixture(page);
  await page.evaluate((at) => {
    const c = window.notebookDebug;
    c.select(["a", "b"]);
    c.show({ kind: "menu", point: at, item: "selection" });
  }, menuPoint);
  await record(
    page,
    "multiple-menu",
    "Multiple selected objects offer Group directly",
  );
  await close(page);
  await fixture(page);
  const a = await point(page, "a"),
    b = await point(page, "b");
  if (!mobile) {
    await page.mouse.move(...a);
    await page.mouse.down({ button: "right" });
    await page.mouse.move(...b, { steps: 8 });
    f = await record(page, "connection-drag", "Right-drag connection preview");
    check(
      "Connection preview is visible during right-drag",
      await page
        .locator(".graph-connect-preview")
        .evaluate((e) => getComputedStyle(e).visibility === "visible"),
    );
    await page.mouse.up({ button: "right" });
    await record(
      page,
      "connection-complete",
      "Connection created without Link control or picker",
    );
  } else {
    const cdp =
      engineName === "Chromium"
        ? await page.context().newCDPSession(page)
        : null;
    const touch = async (type, p) => {
      if (cdp)
        await cdp.send("Input.dispatchTouchEvent", {
          type,
          touchPoints: type === "touchEnd" ? [] : [{ x: p[0], y: p[1], id: 1 }],
        });
      else
        await page.evaluate(
          ({ type, p }) => {
            const e = document.querySelector(".graph-canvas");
            e.setPointerCapture = () => {};
            e.dispatchEvent(
              new PointerEvent(
                {
                  touchStart: "pointerdown",
                  touchMove: "pointermove",
                  touchEnd: "pointerup",
                }[type],
                {
                  pointerId: 88,
                  pointerType: "touch",
                  button: 0,
                  buttons: type === "touchEnd" ? 0 : 1,
                  clientX: p[0],
                  clientY: p[1],
                  isPrimary: true,
                  bubbles: true,
                },
              ),
            );
          },
          { type, p },
        );
    };
    await touch("touchStart", a);
    await page.waitForTimeout(520);
    await record(
      page,
      "touch-hold",
      "Long press lifts a note before connection dragging",
    );
    await touch("touchMove", b);
    await record(page, "touch-connect", "Hold-then-drag connection preview");
    await touch("touchEnd", b);
    await record(
      page,
      "connection-complete",
      "Touch connection created without a destination sheet",
    );
  }
  check(
    "Gesture creates one connection",
    await page.evaluate(
      () => Object.keys(window.notebookDebug.document.edges).length === 1,
    ),
  );
  const edge = await page.evaluate(
    () => Object.keys(window.notebookDebug.document.edges)[0],
  );
  await page.evaluate(
    ({ id, at }) => {
      const c = window.notebookDebug;
      c.select([], [id]);
      c.show({ kind: "menu", item: id, point: at });
    },
    { id: edge, at: menuPoint },
  );
  await record(page, "edge-menu", "Connection context: label, reverse, delete");
  await close(page);
  await fixture(page);
  await page.getByRole("button", { name: "Alpha", exact: true }).dblclick();
  await page
    .getByRole("textbox", { name: "Note content", exact: true })
    .fill(
      "A readable note.\n\nThe graph remains visible behind the editor.\n\nText saves while typing, with one undo step.",
    );
  f = await record(
    page,
    "editor",
    "Note title, body, save status and Done control",
  );
  check(
    "Editor retains focus and fits the viewport",
    f.metadata.sheet.focused &&
      f.metadata.sheet.x >= 0 &&
      f.metadata.sheet.right <= width + 0.1 &&
      f.metadata.sheet.bottom <= height + 0.1,
  );
  await page.getByRole("button", { name: "Done", exact: true }).click();
  await record(page, "history-enabled", "Completed edit enables Undo");
  await page.getByRole("button", { name: "Preferences", exact: true }).click();
  await record(
    page,
    "view",
    "Preferences opens View settings with Physics collapsed",
  );
  await page.getByText("Physics", { exact: true }).click();
  await record(page, "physics", "Expanded physics settings");
  await page
    .locator(".sheet-content")
    .evaluate((e) => (e.scrollTop = e.scrollHeight));
  await record(page, "physics-end", "Final physics settings and sliders");
  check(
    width + "px final physics controls can scroll into view",
    await page.locator(".sheet-content").evaluate((e) => {
      const row = e.querySelector(".physics-disclosure"),
        r = e.getBoundingClientRect(),
        last = row?.lastElementChild?.getBoundingClientRect();
      return (
        e.scrollHeight <= e.clientHeight + 1 ||
        (e.scrollTop > 0 && !!last && last.bottom <= r.bottom + 1)
      );
    }),
  );
  await close(page);
  await page.getByRole("button", { name: "File", exact: true }).click();
  await record(page, "file", "Import, export, JSON and clear in File");
  await page
    .getByRole("button", { name: "View or paste JSON", exact: true })
    .click();
  await page
    .getByRole("textbox", { name: "Graph JSON", exact: true })
    .fill("{invalid");
  await page
    .getByRole("button", { name: "Load graph", exact: true })
    .click({ noWaitAfter: true });
  f = await record(
    page,
    "json-error",
    "Invalid import shows an error and preserves the graph",
  );
  check(
    "Invalid JSON has a visible error and preserves notes",
    (await page.getByRole("alert").isVisible()) &&
      Object.keys(f.metadata.controller.parents).length === 3,
  );
  await close(page);
  for (const section of ["Touch", "Mouse", "Keyboard"]) {
    await page.evaluate(() => window.notebookDebug.show({ kind: "help" }));
    await page.getByRole("button", { name: section, exact: true }).click();
    await record(
      page,
      "help-" + section.toLowerCase(),
      "Help: " + section + " instructions",
    );
    await page
      .locator(".sheet-content")
      .evaluate((e) => (e.scrollTop = e.scrollHeight));
    await record(
      page,
      "help-" + section.toLowerCase() + "-end",
      "Help: " + section + " final rows",
    );
    await close(page);
  }
  await page.keyboard.press("Control+f");
  await page
    .getByRole("textbox", { name: "Search", exact: true })
    .fill("Alpha");
  await record(page, "search", "Filtered note search");
  await page
    .getByRole("textbox", { name: "Search", exact: true })
    .fill("No such note");
  await record(page, "search-empty", "Empty search result");
  await close(page);
  await page.keyboard.press("Control+k");
  await record(page, "commands", "Quick actions and keyboard hints");
  await page
    .locator(".sheet-content")
    .evaluate((e) => (e.scrollTop = e.scrollHeight));
  await record(page, "commands-end", "Final quick actions and keyboard hints");
  check(
    width + "px final quick actions can scroll into view",
    await page.locator(".sheet-content").evaluate((e) => {
      const r = e.getBoundingClientRect(),
        last = e
          .querySelector(".search-list")
          ?.lastElementChild?.getBoundingClientRect();
      return (
        e.scrollHeight <= e.clientHeight + 1 ||
        (e.scrollTop > 0 && !!last && last.bottom <= r.bottom + 1)
      );
    }),
  );
  await close(page);
  await page.evaluate(() => {
    const c = window.notebookDebug;
    c.clear();
    c.message = "";
    c.publish();
  });
  await record(page, "empty", "Empty notebook with New note and undo history");
  await page.getByRole("button", { name: "Undo", exact: true }).click();
  await fixture(page);
  await page.evaluate(() => window.notebookDebug.toast("Changes saved"));
  await record(page, "toast", "Transient saved feedback");
  await timedGroup(page);
  // Same actual graph content behind toolbar and context menu exposes the optical material.
  await fixture(page);
  await page.evaluate(() => {
    const c = window.notebookDebug,
      r = document
        .querySelector(".toolbar-graph .glass-surface__backdrop")
        .getBoundingClientRect();
    c.document.layout.positions.a = c.toWorld([
      r.x + r.width / 2,
      r.y + r.height / 2,
    ]);
    c.document.layout.positions.b = c.toWorld([
      innerWidth / 2,
      innerHeight - 195,
    ]);
    c.document.objects.a.label = "GLASS";
    c.document.objects.b.label = "Refraction";
    c.select(["b"]);
    c.engine.rebuild();
    c.publish();
    c.show({
      kind: "menu",
      item: "b",
      point: [Math.max(12, innerWidth / 2 - 135), innerHeight - 245],
    });
  });
  f = await record(
    page,
    "glass",
    "Shared glass over actual graph content; no drawn shell borders",
  );
  check(
    "Toolbar and menu glass are active together",
    f.metadata.glassSurfaces === 4,
  );
  await page.mouse.move(0, 0);
  await record(page, "glass-light-left", "Lighting with pointer at upper left");
  await page.mouse.move(width, height - 60);
  await record(
    page,
    "glass-light-right",
    "Lighting with pointer at lower right",
  );
  await page.evaluate(
    () => (document.documentElement.dataset.transparency = "reduce"),
  );
  await record(
    page,
    "opaque",
    "Reduce transparency switches toolbar and menu to opaque material",
  );
  await page.evaluate(
    () => (document.documentElement.dataset.transparency = "normal"),
  );
  await close(page);
}
async function gallery(page) {
  await page.goto("http://127.0.0.1:4178/design-system.html");
  await page.waitForSelector(".showcase-top");
  await page.evaluate(() => document.fonts.ready);
  for (const [i, label] of [
    "actions",
    "buttons",
    "inputs",
    "feedback",
  ].entries()) {
    await record(page, "library-" + label, "Reusable library: " + label, {
      selector: "main>.section:nth-of-type(" + (i + 1) + ")",
    });
  }
  await page
    .getByRole("switch", { name: "Switch specimen", exact: true })
    .click();
  await page.locator(".ds-checkbox").check();
  await record(
    page,
    "library-input-active",
    "Switch, checkbox, invalid input and select/range states",
    { selector: ".panels-grid" },
  );
  await page
    .locator(".overlay-examples")
    .getByRole("button", { name: "Delete selection", exact: true })
    .click();
  await record(
    page,
    "library-confirmation",
    "Confirmation dialog with cancel and delete actions",
  );
  await close(page);
  await page.getByRole("button", { name: "Foundations", exact: true }).click();
  for (const [i, label] of [
    "materials",
    "type",
    "geometry",
    "contract",
  ].entries())
    await record(page, "library-" + label, "Design foundations: " + label, {
      selector: "main>.section:nth-of-type(" + (i + 1) + ")",
    });
}
const groupsOnly = process.argv.includes("--groups-only"),
  menusOnly = process.argv.includes("--menus-only");
try {
  if (menusOnly) {
    for (const [width, height, mobile] of [
      [1440, 1000, false],
      [390, 844, true],
    ]) {
      const context = await browser.newContext({
          viewport: { width, height },
          isMobile: mobile,
          hasTouch: mobile,
          reducedMotion: "reduce",
        }),
        page = await context.newPage();
      page.on("pageerror", (e) => manifest.errors.push(String(e)));
      await page.goto("http://127.0.0.1:4178/");
      await page.waitForFunction(() => window.notebookDebug);
      await fixture(page);
      const menuPoint = [
        Math.min(width - 280, Math.max(12, width / 2 - 30)),
        Math.max(40, height / 2 - 100),
      ];
      await openMenu(page, "a", menuPoint);
      await record(
        page,
        "node-menu",
        "Flat node context: edit, duplicate, group, delete",
      );
      await close(page);
      await page.evaluate(() => {
        const c = window.notebookDebug;
        c.select([]);
        c.show({ kind: "menu", point: [innerWidth - 2, innerHeight - 2] });
      });
      const f = await record(
        page,
        "canvas-menu-edge",
        "Canvas menu clamped inside the bottom-right viewport edge",
      );
      check(
        "Canvas menu remains within viewport",
        f.metadata.menu.right <= width - 10 &&
          f.metadata.menu.bottom <= height - 10,
        f.metadata.menu,
      );
      await context.close();
    }
  } else if (groupsOnly || menusOnly) {
    for (const [width, height, mobile] of [
      [1440, 1000, false],
      [390, 844, true],
    ]) {
      const context = await browser.newContext({
          viewport: { width, height },
          isMobile: mobile,
          hasTouch: mobile,
          reducedMotion: "reduce",
        }),
        page = await context.newPage();
      page.on("pageerror", (e) => manifest.errors.push(String(e)));
      await page.goto("http://127.0.0.1:4178/");
      await page.waitForFunction(() => window.notebookDebug);
      await timedGroup(page);
      await context.close();
    }
  } else {
    for (const [width, height, mobile] of [
      [1440, 1000, false],
      [390, 844, true],
    ]) {
      const context = await browser.newContext({
          viewport: { width, height },
          isMobile: mobile,
          hasTouch: mobile,
          reducedMotion: "reduce",
        }),
        page = await context.newPage();
      page.on("pageerror", (e) => manifest.errors.push(String(e)));
      await notebook(page, width, height, mobile);
      await gallery(page);
      await context.close();
    }
    for (const [width, height] of [
      [320, 700],
      [844, 390],
      [820, 1180],
    ]) {
      const context = await browser.newContext({
          viewport: { width, height },
          isMobile: true,
          hasTouch: true,
          reducedMotion: "reduce",
        }),
        page = await context.newPage();
      page.on("pageerror", (e) => manifest.errors.push(String(e)));
      await page.goto("http://127.0.0.1:4178/");
      await page.waitForFunction(() => window.notebookDebug);
      await fixture(page);
      let f = await record(
        page,
        "responsive",
        "Responsive layout " + width + " × " + height,
      );
      check(
        width +
          " × " +
          height +
          " layout has one toolbar row and no page overflow",
        !f.metadata.pageOverflow &&
          f.metadata.bar.right <= width + 0.1 &&
          f.metadata.bar.bottom <= height + 0.1 &&
          f.metadata.bar.buttons.every(
            (b) => Math.abs(b.y - f.metadata.bar.buttons[0].y) < 1,
          ),
      );
      await page
        .getByRole("button", { name: "Preferences", exact: true })
        .click();
      f = await record(
        page,
        "responsive-sheet",
        "View settings " + width + " × " + height,
      );
      check(
        width + " × " + height + " sheet fits viewport",
        f.metadata.sheet.x >= 0 &&
          f.metadata.sheet.right <= width + 0.1 &&
          f.metadata.sheet.bottom <= height + 0.1,
      );
      await context.close();
    }
    const recovery = await browser.newContext({
        viewport: { width: 390, height: 844 },
        isMobile: true,
        hasTouch: true,
        reducedMotion: "reduce",
      }),
      rp = await recovery.newPage();
    await rp.addInitScript(() =>
      localStorage.setItem("graph-notebook-v1", "{unreadable"),
    );
    await rp.goto("http://127.0.0.1:4178/");
    await rp.waitForFunction(() => window.notebookDebug?.rejectedSave);
    await record(
      rp,
      "recovery",
      "Recovery notice preserves malformed saved data",
    );
    await rp
      .getByRole("button", {
        name: "Saved graph needs attention · Recover",
        exact: true,
      })
      .click();
    await record(
      rp,
      "recovery-json",
      "Malformed saved JSON remains available for recovery",
    );
    await recovery.close();
    check(
      "Screenshot flows have no uncaught page errors",
      !manifest.errors.length,
      manifest.errors,
    );
  }
} catch (e) {
  check("Screenshot audit finishes", false, e.stack || String(e));
} finally {
  await browser.close();
  if (
    (groupsOnly || menusOnly) &&
    !manifest.errors.length &&
    manifest.checks.every((c) => c.pass)
  ) {
    const previous = JSON.parse(
      await fs.readFile(
        path.join(directory, engineName.toLowerCase() + "-manifest.json"),
        "utf8",
      ),
    );
    if (previous.buildSHA256 !== manifest.buildSHA256)
      throw Error("Cannot merge different builds");
    const files = new Set(manifest.frames.map((f) => f.file)),
      normal = (n) =>
        n
          .replaceAll("one second", "half a second")
          .replaceAll("one-second", "half-second")
          .replaceAll("full second", "full half-second"),
      names = new Set(manifest.checks.map((c) => normal(c.name)));
    const combined = {
      ...previous,
      date: manifest.date,
      frames: previous.frames
        .map((f) => manifest.frames.find((n) => n.file === f.file) || f)
        .concat(
          manifest.frames.filter(
            (f) => !previous.frames.some((o) => o.file === f.file),
          ),
        ),
      checks: [
        ...previous.checks.filter((c) => !names.has(normal(c.name))),
        ...manifest.checks,
      ],
      errors: [...previous.errors, ...manifest.errors],
    };
    if (combined.checks.some((c) => !c.pass))
      throw Error("Baseline contains another unresolved failure");
    await fs.writeFile(
      path.join(directory, engineName.toLowerCase() + "-manifest.json"),
      JSON.stringify(combined, null, 2),
    );
  } else if (groupsOnly || menusOnly) {
    await fs.writeFile(
      path.join(directory, engineName.toLowerCase() + "-groups-failure.json"),
      JSON.stringify(manifest, null, 2),
    );
  } else {
    await fs.writeFile(
      path.join(directory, engineName.toLowerCase() + "-manifest.json"),
      JSON.stringify(manifest, null, 2),
    );
  }
}
console.log(
  JSON.stringify({
    engine: engineName,
    frames: manifest.frames.length,
    checks: manifest.checks.length,
    failed: manifest.checks.filter((c) => !c.pass).length,
  }),
);
if (manifest.checks.some((c) => !c.pass)) process.exitCode = 1;
