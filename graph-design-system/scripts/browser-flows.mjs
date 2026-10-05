import { installFrameCapture, captureFrame } from "./browserFrameCapture.mjs";
import fs from "node:fs/promises";
import path from "node:path";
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
export async function runBrowser(name) {
  const records = [],
    errors = [];
  const check = (label, pass, detail) => {
    records.push({ browser: name, name: label, pass: !!pass, detail });
    console.log(
      (pass ? "PASS " : "FAIL ") +
        name +
        " " +
        label +
        (detail ? " " + JSON.stringify(detail) : ""),
    );
  };
  const browser = await (name === "Chromium" ? chromium : webkit).launch({
    headless: true,
    ...(name === "Chromium" ? { args: ["--enable-unsafe-swiftshader"] } : {}),
  });
  const qa = path.join(root, "preview/qa");
  await fs.mkdir(qa, { recursive: true });
  const fixture = async (page) => {
    await page.evaluate(() => {
      const c = window.notebookDebug;
      c.cancelGesture();
      c.show(null);
      const small = innerWidth < 500;
      c.importJSON(
        JSON.stringify({
          schemaVersion: 1,
          objects: {
            a: { type: "node", parent: null, label: "Alpha", content: "Body" },
            b: { type: "node", parent: null, label: "Beta" },
            d: { type: "node", parent: null, label: "Delta" },
          },
          edges: {},
          layout: {
            positions: small
              ? { a: [-80, 0], b: [80, 0], d: [0, 160] }
              : { a: [-170, 0], b: [170, 0], d: [0, 170] },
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
      // Engine replacement during commands must not unfreeze this deterministic interaction fixture.
      if (!c.__interactionFrame) {
        c.__interactionFrame = c.frame.bind(c);
        c.frame = (dt) => {
          c.engine.step = () => {};
          c.__interactionFrame(dt);
        };
      }
      c.engine.step = () => {};
      c.resetHistory();
      c.message = "";
      c.select();
      c.publish();
    });
    await page.waitForTimeout(160);
  };
  const point = async (page, id) =>
    page.evaluate(
      (id) =>
        window.notebookDebug.toScreen(window.notebookDebug.engine.center(id)),
      id,
    );
  const drag = async (page, a, b, button = "left") => {
    await page.mouse.move(...a);
    await page.mouse.down({ button });
    await page.mouse.move(...b, { steps: 10 });
    await page.mouse.up({ button });
    await page.waitForTimeout(100);
  };
  const rows = (page) =>
    page
      .locator(".notebook-menu [role=menuitem]")
      .evaluateAll((es) => es.map((e) => e.getAttribute("aria-label")));
  const edges = (page) =>
    page.evaluate(
      () => Object.keys(window.notebookDebug.document.edges).length,
    );
  const shot = (page, file) =>
    captureFrame(page, {
      path: path.join(qa, file + "-" + name.toLowerCase() + ".png"),
    });
  try {
    const context = await browser.newContext({
        viewport: { width: 1440, height: 1000 },
      }),
      page = await context.newPage();
    await installFrameCapture(page);
    await page.emulateMedia({ reducedMotion: "reduce" });
    page.on("pageerror", (e) => errors.push(String(e)));
    await page.goto("http://127.0.0.1:4178/");
    await page.waitForFunction(
      () =>
        window.notebookDebug &&
        document.querySelectorAll(".graph-node").length > 0,
    );
    await page.evaluate(() => document.fonts.ready);
    await page.waitForFunction(
      () =>
        document.querySelectorAll(".notebook-toolbar [data-refracted=true]")
          .length === 3,
    );
    await shot(page, "revised-desktop");
    check(
      "Pure black canvas and no header",
      await page.evaluate(
        () =>
          getComputedStyle(document.querySelector(".graph-canvas"))
            .backgroundColor === "rgb(0, 0, 0)" &&
          !document.querySelector("header,.notebook-header"),
      ),
    );
    check(
      "Three toolbar segments; no Link, More, zoom readout or connection dots",
      await page.evaluate(
        () =>
          document.querySelectorAll(".notebook-toolbar>div").length === 3 &&
          !document.querySelector(
            '.notebook-toolbar [aria-label="Link"],.notebook-toolbar [aria-label="More"],.zoom-indicator,.graph-connector,[data-connect-handle]',
          ),
      ),
    );
    check(
      "Glass renders by default without forcing media preferences",
      await page.evaluate(
        () =>
          document.querySelector(".notebook-app").dataset.transparency ===
            "normal" &&
          document.querySelectorAll(".notebook-toolbar [data-refracted=true]")
            .length === 3,
      ),
    );
    check(
      "Nine controls have 44-pixel targets in one row",
      await page.locator(".notebook-toolbar button").evaluateAll(
        (es) =>
          es.length === 9 &&
          es.every((e) => {
            const r = e.getBoundingClientRect();
            return (
              r.width >= 44 &&
              r.height >= 44 &&
              Math.abs(r.y - es[0].getBoundingClientRect().y) < 1
            );
          }),
      ),
    );
    check(
      "Visible glass is 44 pixels with a full touch target",
      await page.evaluate(() => {
        const s = document.querySelector(".toolbar-graph .glass-surface"),
          b = s.querySelector(".glass-surface__backdrop");
        return (
          Math.abs(s.getBoundingClientRect().height - 48) < 1 &&
          Math.abs(b.getBoundingClientRect().height - 44) < 1
        );
      }),
    );
    await fixture(page);
    check(
      "Undo and redo are initially disabled",
      (await page
        .getByRole("button", { name: "Undo", exact: true })
        .isDisabled()) &&
        (await page
          .getByRole("button", { name: "Redo", exact: true })
          .isDisabled()),
    );
    await page.mouse.click(90, 160, { button: "right" });
    await page.waitForTimeout(200);
    check(
      "Canvas context contains only New note here",
      JSON.stringify(await rows(page)) === JSON.stringify(["New note here"]),
    );
    await page.keyboard.press("Escape");
    await page
      .getByRole("button", { name: "Alpha", exact: true })
      .click({ button: "right" });
    await page.waitForTimeout(250);
    const labels = await rows(page);
    check(
      "Node context is flat: edit, duplicate, group, delete",
      JSON.stringify(labels) ===
        JSON.stringify(["Edit note", "Duplicate", "Group", "Delete"]),
      labels,
    );
    check(
      "Node context has no submenus or separator rectangles",
      await page.evaluate(
        () =>
          !document.querySelector(".notebook-menu [aria-haspopup]") &&
          [...document.querySelectorAll(".notebook-menu .glass-divider")].every(
            (e) => getComputedStyle(e).display === "none",
          ),
      ),
    );
    check(
      "Menu rows and toolbar targets share height and corner geometry",
      await page.evaluate(() => {
        const a = document.querySelector(".toolbar-graph .glass-button__cell"),
          b = document.querySelector(".context-menu__row"),
          s = document.querySelector(".toolbar-graph .glass-surface__backdrop"),
          m = document.querySelector(".context-menu .glass-surface__backdrop");
        return (
          Math.abs(
            a.getBoundingClientRect().height - b.getBoundingClientRect().height,
          ) < 0.1 &&
          getComputedStyle(a).height === getComputedStyle(b).height &&
          getComputedStyle(a).borderRadius ===
            getComputedStyle(b).borderRadius &&
          getComputedStyle(s).borderRadius === getComputedStyle(m).borderRadius
        );
      }),
    );
    await page.waitForFunction(
      () =>
        document.querySelector(".toolbar-graph [data-refracted=true]") &&
        document.querySelector(
          ".context-menu .glass-surface__backdrop[data-refracted=true]",
        ),
    );
    await page.waitForFunction(() =>
      [
        ".toolbar-graph .glass-surface__backdrop",
        ".context-menu .glass-surface__backdrop",
      ].every((selector) => {
        const el = document.querySelector(selector);
        if (!el || el.dataset.refracted !== "true") return false;
        const style = getComputedStyle(el);
        return (
          style.backgroundColor === "rgba(0, 0, 0, 0)" &&
          style.backdropFilter === "none"
        );
      }),
    );
    check(
      "Context and toolbar share the same active glass material",
      await page.evaluate(() => {
        const a = document.querySelector(
            ".toolbar-graph .glass-surface__backdrop[data-refracted=true]",
          ),
          b = document.querySelector(".context-menu [data-refracted=true]");
        return (
          !!a &&
          !!b &&
          getComputedStyle(a).backgroundColor ===
            getComputedStyle(b).backgroundColor &&
          getComputedStyle(a).backdropFilter ===
            getComputedStyle(b).backdropFilter
        );
      }),
    );
    await shot(page, "revised-node-menu");
    await page
      .getByRole("menuitem", { name: "Duplicate", exact: true })
      .click();
    await page.waitForTimeout(200);
    check(
      "Duplicate creates a selected copy in one undo command",
      await page.evaluate(() => {
        const c = window.notebookDebug;
        return (
          Object.keys(c.document.objects).length === 4 &&
          c.selected[0] !== "a" &&
          c.document.objects[c.selected[0]].label === "Alpha" &&
          c.history.undoDepth === 1
        );
      }),
    );
    await page.getByRole("button", { name: "Undo", exact: true }).click();
    await page.waitForTimeout(100);
    check(
      "Permanent undo removes the duplicate and enables redo",
      (await page.evaluate(
        () => Object.keys(window.notebookDebug.document.objects).length === 3,
      )) &&
        !(await page
          .getByRole("button", { name: "Redo", exact: true })
          .isDisabled()),
    );
    await page.getByRole("button", { name: "Redo", exact: true }).click();
    check(
      "Permanent redo restores the duplicate",
      await page.evaluate(
        () => Object.keys(window.notebookDebug.document.objects).length === 4,
      ),
    );
    await fixture(page);
    await page
      .getByRole("button", { name: "Alpha", exact: true })
      .click({ button: "right" });
    await page.getByRole("menuitem", { name: "Group", exact: true }).click();
    await page.waitForTimeout(180);
    const group = await page.evaluate(() => window.notebookDebug.selected[0]);
    await page.evaluate((group) => {
      const c = window.notebookDebug;
      c.show({ kind: "menu", point: [600, 500], item: group });
    }, group);
    await page.waitForTimeout(180);
    check(
      "Single selected group offers Ungroup directly",
      JSON.stringify(await rows(page)) ===
        JSON.stringify(["Rename group", "Duplicate", "Ungroup", "Delete"]),
    );
    await page.getByRole("menuitem", { name: "Ungroup", exact: true }).click();
    check(
      "Ungroup preserves its member",
      await page.evaluate(
        (group) =>
          !window.notebookDebug.document.objects[group] &&
          window.notebookDebug.document.objects.a.parent === null,
        group,
      ),
    );
    await fixture(page);
    await page.evaluate(() => {
      const c = window.notebookDebug;
      c.select(["a", "b"]);
      c.show({ kind: "menu", point: [600, 500], item: "selection" });
    });
    await page.waitForTimeout(180);
    check(
      "Multiple objects offer Group directly",
      JSON.stringify(await rows(page)) ===
        JSON.stringify(["Duplicate", "Group", "Delete selection"]),
    );
    await page.keyboard.press("Escape");
    await fixture(page);
    await drag(page, await point(page, "a"), await point(page, "b"), "right");
    check(
      "Right-drag creates a connection with no picker",
      (await edges(page)) === 1 && (await page.locator("dialog").count()) === 0,
    );
    await fixture(page);
    await page
      .getByRole("button", { name: "Alpha", exact: true })
      .click({ button: "right" });
    check(
      "Stationary right-click still opens the node menu",
      (await rows(page))[0] === "Edit note",
    );
    await page.keyboard.press("Escape");
    await fixture(page);
    await page.keyboard.down("Control");
    await drag(page, await point(page, "a"), await point(page, "b"));
    await page.keyboard.up("Control");
    check("Control-drag still connects", (await edges(page)) === 1);
    await fixture(page);
    await page.getByRole("button", { name: "Alpha", exact: true }).click();
    await page.keyboard.press("Control+Enter");
    check(
      "Connection hotkey arms the canvas without a sheet",
      await page.evaluate(
        () =>
          window.notebookDebug.connectionSource === "a" &&
          !window.notebookDebug.request,
      ),
    );
    await page.getByRole("button", { name: "Beta", exact: true }).click();
    check(
      "Clicking the hotkey destination completes the connection",
      (await edges(page)) === 1,
    );
    await fixture(page);
    await drag(page, await point(page, "a"), [1000, 700], "right");
    check(
      "Connection dragged to empty canvas opens connected-note editor",
      await page
        .getByRole("dialog", { name: "Connected note", exact: true })
        .isVisible(),
    );
    await page
      .getByRole("textbox", { name: "Note title", exact: true })
      .fill("Connected idea");
    await page.getByRole("button", { name: "Done", exact: true }).click();
    check(
      "Connected creation saves a node and edge together",
      (await edges(page)) === 1 &&
        (await page.evaluate(() =>
          Object.values(window.notebookDebug.document.objects).some(
            (o) => o.label === "Connected idea",
          ),
        )),
    );
    await fixture(page);
    await page.mouse.move(710, 400);
    const beforeWheel = await page.evaluate(() => ({
      cam: { ...window.notebookDebug.camera },
      anchor: window.notebookDebug.toWorld([710, 400]),
    }));
    await page.mouse.wheel(0, -100);
    await page.waitForTimeout(150);
    check(
      "Plain mouse wheel zooms around its pointer",
      await page.evaluate((before) => {
        const c = window.notebookDebug,
          p = c.toWorld([710, 400]);
        return (
          c.camera.z > before.cam.z &&
          Math.hypot(p[0] - before.anchor[0], p[1] - before.anchor[1]) < 0.01
        );
      }, beforeWheel),
    );
    await page.keyboard.down("Shift");
    const z = await page.evaluate(() => window.notebookDebug.camera.z);
    await page.mouse.wheel(0, 100);
    await page.keyboard.up("Shift");
    await page.waitForTimeout(150);
    check(
      "Shift-wheel pans without changing scale",
      await page.evaluate((z) => window.notebookDebug.camera.z === z, z),
    );
    await fixture(page);
    await page
      .getByRole("button", { name: "Preferences", exact: true })
      .click();
    await page.waitForTimeout(200);
    check(
      "Preferences opens View settings; Physics is collapsed",
      (await page
        .getByRole("dialog", { name: "View settings", exact: true })
        .isVisible()) &&
        !(await page.locator(".physics-disclosure").getAttribute("open")),
    );
    await page.getByText("Physics", { exact: true }).click();
    check(
      "Physics controls remain available inside View settings",
      (await page.locator(".physics-disclosure select").count()) === 3 &&
        (await page
          .locator(".physics-disclosure input[type=range]")
          .count()) === 3,
    );
    await shot(page, "revised-view-settings");
    await page
      .getByRole("checkbox", { name: "Reduce transparency", exact: true })
      .check();
    await page.waitForFunction(
      () => document.querySelectorAll("[data-refracted=true]").length === 0,
    );
    check(
      "Reduce transparency disables refraction",
      (await page.locator("[data-refracted=true]").count()) === 0,
    );
    await page
      .getByRole("checkbox", { name: "Reduce transparency", exact: true })
      .uncheck();
    await page.waitForFunction(
      () => document.querySelectorAll("[data-refracted=true]").length > 0,
    );
    check(
      "Restoring transparency reactivates the same glass renderer",
      (await page.locator("[data-refracted=true]").count()) > 0,
    );
    await page.getByRole("button", { name: "Help", exact: true }).click();
    await page.getByRole("button", { name: "Touch", exact: true }).click();
    check(
      "Help describes hold-drag connections and half-second membership",
      await page
        .locator(".help-list")
        .innerText()
        .then(
          (t) =>
            t.includes("until it lifts") &&
            t.includes("half a second") &&
            !t.includes("tap Link"),
        ),
    );
    await page.keyboard.press("Escape");
    await page.getByRole("button", { name: "File", exact: true }).click();
    check(
      "File exposes import and export",
      (await page
        .getByRole("button", { name: "Import graph", exact: true })
        .isVisible()) &&
        (await page.getByRole("button", { name: /Export graph/ }).isVisible()),
    );
    await page.keyboard.press("Escape");
    await fixture(page);
    await page.getByRole("button", { name: "Alpha", exact: true }).click();
    await page
      .getByRole("button", { name: "Edit selection", exact: true })
      .click();
    await page
      .getByRole("textbox", { name: "Note content", exact: true })
      .fill("Changed note content");
    await page.getByRole("button", { name: "Done", exact: true }).click();
    check(
      "Editing note content commits as one history step",
      await page.evaluate(
        () =>
          window.notebookDebug.document.objects.a.content ===
            "Changed note content" &&
          window.notebookDebug.history.undoDepth === 1,
      ),
    );
    await fixture(page);
    await page.keyboard.press("Control+f");
    await page
      .getByRole("textbox", { name: "Search", exact: true })
      .fill("Alpha");
    check(
      "Find filters notes",
      (await page.locator(".search-list button").count()) === 1,
    );
    await page.keyboard.press("Escape");
    await page.keyboard.press("Control+k");
    check(
      "Quick actions contain no clipboard UI",
      await page
        .locator(".search-list")
        .innerText()
        .then((t) => !/^Copy|^Cut|^Paste/m.test(t)),
    );
    await page.keyboard.press("Escape");
    await fixture(page);
    await page.evaluate(() => {
      let text = "";
      Object.defineProperty(navigator, "clipboard", {
        configurable: true,
        value: {
          writeText: async (value) => {
            text = value;
          },
          readText: async () => text,
        },
      });
    });
    await page.getByRole("button", { name: "Alpha", exact: true }).click();
    await page.keyboard.press("Control+c");
    await page.waitForTimeout(50);
    check(
      "Desktop copy hotkey retains structured selection data",
      await page.evaluate(async () => {
        const d = JSON.parse(await navigator.clipboard.readText());
        return (
          d.type === "doc" &&
          d.content.some(
            (block) =>
              block.type === "graph" &&
              block.content?.some(
                (node) =>
                  node.type === "graphNode" &&
                  node.attrs.id === "a" &&
                  node.attrs.label === "Alpha",
              ),
          )
        );
      }),
    );
    await page.keyboard.press("Control+v");
    await page.waitForTimeout(100);
    check(
      "Desktop paste hotkey creates a remapped copy",
      await page.evaluate(() => {
        const c = window.notebookDebug;
        return (
          Object.keys(c.document.objects).length === 4 &&
          c.selected[0] !== "a" &&
          c.document.objects[c.selected[0]].label === "Alpha"
        );
      }),
    );
    await fixture(page);
    check(
      "Graph nodes use no glass or solid CSS border",
      await page.evaluate(() => {
        const s = getComputedStyle(document.querySelector(".graph-node-face"));
        return (
          s.borderTopWidth === "0px" &&
          (!s.backdropFilter || s.backdropFilter === "none") &&
          s.borderRadius === "18px"
        );
      }),
    );
    // Position a real graph node beneath the toolbar, then sample the same glass pixel.
    const pixel = () =>
      page.evaluate(() => {
        const e = document.querySelector(".toolbar-graph canvas"),
          p = e
            .getContext("2d")
            .getImageData(
              Math.floor(e.width / 2),
              Math.floor(e.height / 2),
              1,
              1,
            ).data;
        return [...p];
      });
    const pre = await pixel();
    await page.evaluate(() => {
      const c = window.notebookDebug,
        r = document
          .querySelector(".toolbar-graph .glass-surface__backdrop")
          .getBoundingClientRect();
      c.document.layout.positions.a = c.toWorld([
        r.x + r.width / 2,
        r.y + r.height / 2,
      ]);
      c.document.objects.a.label = "Refracted text";
      c.engine.rebuild();
      c.publish();
    });
    await page.waitForFunction(
      (pre) => {
        const e = document.querySelector(".toolbar-graph canvas"),
          p = e
            .getContext("2d")
            .getImageData(e.width / 2, e.height / 2, 1, 1).data;
        return p[0] + p[1] + p[2] > pre[0] + pre[1] + pre[2] + 12;
      },
      pre,
      { timeout: 5000 },
    );
    const post = await pixel();
    check(
      "Glass responds to actual graph pixels underneath",
      post[0] + post[1] + post[2] > pre[0] + pre[1] + pre[2] + 12,
      { before: pre, after: post },
    );
    check(
      "Glass has a transparent rounded boundary",
      await page.evaluate(() => {
        const e = document.querySelector(".toolbar-graph canvas"),
          c = e.getContext("2d");
        return (
          c.getImageData(0, 0, 1, 1).data[3] === 0 &&
          c.getImageData(e.width / 2, e.height / 2, 1, 1).data[3] === 255
        );
      }),
    );
    await page.evaluate(() => {
      const c = window.notebookDebug;
      c.select(["a"]);
      c.show({ kind: "menu", point: [650, 690], item: "a" });
    });
    await page.waitForTimeout(250);
    await shot(page, "revised-glass");
    await context.close();
    const mobile = await browser.newContext({
        viewport: { width: 390, height: 844 },
        isMobile: true,
        hasTouch: true,
      }),
      phone = await mobile.newPage();
    await installFrameCapture(phone);
    await phone.emulateMedia({ reducedMotion: "reduce" });
    phone.on("pageerror", (e) => errors.push(String(e)));
    await phone.goto("http://127.0.0.1:4178/");
    await phone.waitForFunction(
      () => window.notebookDebug && document.querySelector(".graph-node"),
    );
    await phone.waitForTimeout(600);
    await shot(phone, "revised-mobile");
    await fixture(phone);
    check(
      "Phone toolbar is one horizontally scrolling row without page overflow",
      await phone.evaluate(() => {
        const b = document.querySelector(".notebook-toolbar"),
          r = b.getBoundingClientRect(),
          es = [...b.querySelectorAll("button")];
        return (
          b.scrollWidth > b.clientWidth &&
          getComputedStyle(b).overflowX === "auto" &&
          document.documentElement.scrollWidth === innerWidth &&
          r.x >= 0 &&
          r.right <= innerWidth &&
          es.every(
            (e) =>
              Math.abs(
                e.getBoundingClientRect().y - es[0].getBoundingClientRect().y,
              ) < 1,
          )
        );
      }),
    );
    check(
      "Phone retains all nine 44-pixel touch targets",
      await phone
        .locator(".notebook-toolbar button")
        .evaluateAll(
          (es) =>
            es.length === 9 &&
            es.every(
              (e) =>
                e.getBoundingClientRect().width >= 44 &&
                e.getBoundingClientRect().height >= 44,
            ),
        ),
    );
    await phone
      .locator(".notebook-toolbar")
      .evaluate((e) => (e.scrollLeft = e.scrollWidth));
    check(
      "Horizontal scroll reveals undo and redo in the same row",
      await phone
        .getByRole("button", { name: "Redo", exact: true })
        .boundingBox()
        .then((r) => r.x >= 0 && r.x + r.width <= 390),
    );
    await shot(phone, "revised-mobile-scrolled");
    await phone
      .locator(".notebook-toolbar")
      .evaluate((e) => (e.scrollLeft = 0));
    const touchSession =
      name === "Chromium" ? await mobile.newCDPSession(phone) : null;
    const touch = async (type, xy) => {
      if (touchSession)
        await touchSession.send("Input.dispatchTouchEvent", {
          type,
          touchPoints:
            type === "touchEnd" ? [] : [{ x: xy[0], y: xy[1], id: 1 }],
        });
      else
        await phone.evaluate(
          ({ type, xy }) => {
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
                  pointerId: 77,
                  pointerType: "touch",
                  isPrimary: true,
                  button: 0,
                  buttons: type === "touchEnd" ? 0 : 1,
                  clientX: xy[0],
                  clientY: xy[1],
                  bubbles: true,
                },
              ),
            );
          },
          { type, xy },
        );
    };
    const a = await point(phone, "a"),
      b = await point(phone, "b");
    await touch("touchStart", a);
    await phone.waitForTimeout(520);
    // This is a functional gesture check, not a hardware timer-latency benchmark.
    // Synthetic WebKit input can overtake throttled timer callbacks.
    await phone.waitForFunction(
      () => window.notebookDebug.gesture?.held,
      undefined,
      { timeout: 3000 },
    );
    check(
      "Long press lifts the node and arms a connection",
      await phone.evaluate(
        () =>
          window.notebookDebug.gesture?.kind === "connect" &&
          window.notebookDebug.gesture?.held &&
          !!document.querySelector(".graph-node.held"),
      ),
    );
    await shot(phone, "revised-touch-hold");
    await touch("touchMove", b);
    await touch("touchEnd", b);
    await phone.waitForTimeout(100);
    check(
      "Hold then drag connects without a destination sheet",
      (await edges(phone)) === 1 &&
        (await phone.locator("dialog").count()) === 0,
    );
    await fixture(phone);
    const ap = await point(phone, "a");
    await touch("touchStart", ap);
    await phone.waitForTimeout(520);
    // This is a functional gesture check, not a hardware timer-latency benchmark.
    // Synthetic WebKit input can overtake throttled timer callbacks.
    await phone.waitForFunction(
      () => window.notebookDebug.gesture?.held,
      undefined,
      { timeout: 3000 },
    );
    await touch("touchEnd", ap);
    await phone.waitForTimeout(180);
    check(
      "Hold then release exposes the same flat node context",
      (await rows(phone)).join(",") === "Edit note,Duplicate,Group,Delete",
    );
    await shot(phone, "revised-mobile-menu");
    await phone.keyboard.press("Escape");
    await phone.evaluate(() =>
      window.notebookDebug.show({ kind: "menu", point: [80, 420], item: "a" }),
    );
    await phone.waitForTimeout(250);
    // Measure resting geometry after Motion's scale presentation finishes.
    await phone.waitForFunction(
      () => {
        const rows = [...document.querySelectorAll(".context-menu__row")];
        return (
          rows.length > 0 &&
          rows.every(
            (e) =>
              getComputedStyle(e).height === "44px" &&
              Math.abs(e.getBoundingClientRect().height - 44) < 0.1,
          )
        );
      },
      undefined,
      { timeout: 5000 },
    );
    check(
      "Phone menu uses the same 44-pixel rows",
      await phone
        .locator(".context-menu__row")
        .evaluateAll((es) =>
          es.every(
            (e) => Math.abs(e.getBoundingClientRect().height - 44) < 0.1,
          ),
        ),
    );
    await phone.keyboard.press("Escape");
    await mobile.close();
    check("No uncaught browser exceptions", errors.length === 0, errors);
  } catch (error) {
    check("Browser flows finish", false, error.stack || String(error));
  } finally {
    await browser.close();
  }
  return records;
}
