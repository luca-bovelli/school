import assert from "node:assert/strict";
import fs from "node:fs/promises";
import path from "node:path";
import { chromium, webkit } from "playwright";
const root = path.resolve(import.meta.dirname, ".."),
  out = path.join(root, "preview/qa/rich-text");
await fs.mkdir(out, { recursive: true });
const name = process.argv[2] || "chromium",
  browser = await { chromium, webkit }[name].launch({
    headless: true,
    ...(name === "chromium" ? { args: ["--enable-unsafe-swiftshader"] } : {}),
  });
const errors = [],
  records = [];
const check = (label, result = true) => {
  assert.ok(result, label);
  records.push(label);
  console.log("PASS " + name + " " + label);
};
try {
  const context = await browser.newContext({
    viewport: { width: 1280, height: 900 },
  });
  const page = await context.newPage();
  page.on("pageerror", (error) => errors.push(error.message));
  await page.goto("http://127.0.0.1:4178/rich-text/index.html");
  await page.waitForSelector(".rich-text-content");
  await page.waitForFunction(() => !!window.richTextDebug);
  await page.waitForSelector('.glass-surface__backdrop[data-refracted="true"]');
  await page.screenshot({ path: path.join(out, name + "-desktop.png") });
  check(
    "Native rich text, shader glass and one shared state",
    await page.evaluate(() => {
      const c = window.richTextDebug;
      return (
        c.editor.state === c.session.state &&
        document.querySelector(".rich-text-content h1").textContent ===
          "A closer look at cells" &&
        getComputedStyle(document.querySelector(".rich-text-app"))
          .backgroundColor === "rgb(0, 0, 0)"
      );
    }),
  );
  const note = async (content) => {
    await page.evaluate(
      (content) =>
        window.richTextDebug.import(
          JSON.stringify({ type: "doc", content }),
          "json",
        ),
      content,
    );
    await page.waitForTimeout(80);
  };
  const paragraph = (value) => ({
    type: "paragraph",
    content: value ? [{ type: "text", text: value }] : undefined,
  });
  const select = async (from, to = from) =>
    page.evaluate(
      ([from, to]) =>
        window.richTextDebug.editor.commands.setTextSelection({ from, to }),
      [from, to],
    );
  const close = async () => {
    await page.keyboard.press("Escape");
    await page.waitForTimeout(100);
  };
  await note([paragraph("Hello world")]);
  await select(1, 6);
  await page.getByRole("button", { name: "Bold", exact: true }).click();
  check(
    "Toolbar preserves text selection and applies bold",
    await page.evaluate(() => {
      const c = window.richTextDebug;
      return (
        c.state.selection.from === 1 &&
        c.state.selection.to === 6 &&
        c.state.doc.firstChild.firstChild.marks.some(
          (mark) => mark.type.name === "bold",
        )
      );
    }),
  );
  await page.getByRole("button", { name: "Text style", exact: true }).click();
  await page.getByRole("menuitem", { name: "Heading 2", exact: true }).click();
  check(
    "Heading command from glass menu",
    await page.evaluate(
      () => window.richTextDebug.state.doc.firstChild.type.name === "heading",
    ),
  );
  await page.getByRole("button", { name: "Undo", exact: true }).click();
  check(
    "Toolbar and document use the same undo history",
    await page.evaluate(
      () =>
        window.richTextDebug.editor.state ===
          window.richTextDebug.session.state &&
        window.richTextDebug.state.doc.firstChild.type.name === "paragraph",
    ),
  );
  await page.getByRole("button", { name: "Redo", exact: true }).click();
  check(
    "Redo restores heading",
    await page.evaluate(
      () => window.richTextDebug.state.doc.firstChild.type.name === "heading",
    ),
  );
  await page.getByRole("button", { name: "Formatting", exact: true }).click();
  await page
    .getByRole("menuitem", { name: "Text colour", exact: true })
    .click();
  await page.getByRole("menuitem", { name: "Blue", exact: true }).click();
  check(
    "Nested formatting menu preserves selection",
    await page.evaluate(() =>
      window.richTextDebug.state.doc.firstChild.firstChild.marks.some(
        (mark) => mark.type.name === "textStyle" && mark.attrs.color,
      ),
    ),
  );
  await note([paragraph("")]);
  await page.locator(".rich-text-content").click();
  await page.keyboard.type("- First item");
  check(
    "Automatic bullet-list input rule",
    (await page.locator(".rich-text-content ul li").count()) === 1,
  );
  await page.keyboard.press("Enter");
  await page.keyboard.type("Second item");
  await page.keyboard.press("Tab");
  check(
    "List nesting",
    (await page.locator(".rich-text-content ul ul li").count()) === 1,
  );
  await page.keyboard.press("Shift+Tab");
  check(
    "List outdent",
    (await page.locator(".rich-text-content > ul > li").count()) === 2,
  );
  await note([paragraph("Paste: ")]);
  await select(8);
  await page.locator(".rich-text-content").evaluate((element) => {
    const clipboardData = new DataTransfer();
    clipboardData.setData(
      "text/html",
      "<p><strong>Formatted paste</strong></p>",
    );
    clipboardData.setData("text/plain", "Formatted paste");
    element.dispatchEvent(
      new ClipboardEvent("paste", {
        clipboardData,
        bubbles: true,
        cancelable: true,
      }),
    );
  });
  check(
    "Formatted clipboard paste",
    (await page.locator(".rich-text-content strong").count()) > 0,
  );
  await note([paragraph("Tasks")]);
  await select(1);
  await page.getByRole("button", { name: "Lists", exact: true }).click();
  await page.getByRole("menuitem", { name: "Checklist", exact: true }).click();
  await page.locator('.rich-text-content input[type="checkbox"]').check();
  check(
    "Checklist click updates persisted document",
    await page.evaluate(
      () => window.richTextDebug.state.doc.firstChild.firstChild.attrs.checked,
    ),
  );
  await note([paragraph("")]);
  await select(1);
  await page.getByRole("button", { name: "Insert", exact: true }).click();
  await page.getByRole("menuitem", { name: "Table", exact: true }).click();
  check(
    "Table insertion",
    (await page.locator(".rich-text-content tr").count()) === 3,
  );
  await page
    .getByRole("button", { name: "Table options", exact: true })
    .click();
  await page
    .getByRole("menuitem", { name: "Add row below", exact: true })
    .click();
  check(
    "Contextual table commands",
    (await page.locator(".rich-text-content tr").count()) === 4,
  );
  await note([paragraph("alpha alpha"), paragraph("ALPHA")]);
  const findings = await page.evaluate(() => {
    const c = window.richTextDebug,
      before = JSON.stringify(c.session.toJSON());
    c.search("alpha");
    const matches = c.matches.length;
    c.replaceAll("beta");
    const changed = c.state.doc.textContent;
    c.undo();
    return {
      matches,
      changed,
      restored: before === JSON.stringify(c.session.toJSON()),
    };
  });
  check(
    "Find/replace all is one undoable operation",
    findings.matches === 3 &&
      findings.changed === "beta betabeta" &&
      findings.restored,
  );
  const atomic = await page.evaluate(() => {
    const c = window.richTextDebug,
      before = JSON.stringify(c.session.toJSON()),
      depth = c.session.undoDepth;
    try {
      c.import('{"type":"doc","content":[{"type":"unknown"}]}', "json");
    } catch {}
    try {
      c.import(
        '{"type":"doc","content":[{"type":"paragraph","content":[{"type":"text","text":"x","marks":[{"type":"link","attrs":{"href":"javascript:alert(1)"}}]}]}]}',
        "json",
      );
    } catch {}
    return (
      before === JSON.stringify(c.session.toJSON()) &&
      depth === c.session.undoDepth
    );
  });
  check("Invalid imports are atomic", atomic);
  await note([paragraph("Link this")]);
  await select(1, 5);
  await page.keyboard.press("Control+k");
  await page
    .getByPlaceholder("https://example.com")
    .fill("https://example.com");
  await page.getByRole("button", { name: "Apply link", exact: true }).click();
  await page.waitForSelector(".ds-sheet", { state: "detached" });
  check(
    "Link panel edits original selected text",
    (await page
      .locator('.rich-text-content a[href="https://example.com"]')
      .textContent()) === "Link",
  );
  const codecs = await page.evaluate(() => {
    const c = window.richTextDebug;
    const json = c.export("json"),
      html = c.export("html"),
      markdown = c.export("markdown");
    c.import(json, "json");
    const lossless = c.export("json") === json;
    c.import(html, "html");
    const htmlOK =
      c.state.doc.textContent === "Link this" &&
      c.editor.getHTML().includes("https://example.com");
    c.import(markdown, "markdown");
    return lossless && htmlOK && c.state.doc.textContent === "Link this";
  });
  check("JSON, HTML and Markdown import/export", codecs);
  const png = await page.screenshot({
    clip: { x: 0, y: 0, width: 80, height: 80 },
  });
  await page.locator('input[type="file"][accept^="image/"]').setInputFiles({
    name: "Test image.png",
    mimeType: "image/png",
    buffer: png,
  });
  await page.waitForSelector(".rich-text-content img");
  await page.evaluate(() => {
    const c = window.richTextDebug;
    let pos;
    c.state.doc.descendants((node, offset) => {
      if (node.type.name === "image") pos = offset;
    });
    c.editor.commands.setNodeSelection(pos);
  });
  await page
    .getByRole("button", { name: "Image options", exact: true })
    .click();
  await page
    .getByRole("menuitem", { name: "Image description", exact: true })
    .click();
  await page.getByPlaceholder("Describe the image").fill("A test image");
  await page.getByPlaceholder("Optional caption").fill("Test caption");
  await page.getByRole("button", { name: "Apply", exact: true }).click();
  await page.waitForSelector(".ds-sheet", { state: "detached" });
  check(
    "Local image and editable caption",
    (await page.locator(".rich-text-content figcaption").textContent()) ===
      "Test caption",
  );
  check(
    "Image HTML round trip keeps one image and caption",
    await page.evaluate(() => {
      const c = window.richTextDebug;
      c.import(c.export("html"), "html");
      let images = 0;
      c.state.doc.descendants((node) => {
        if (
          node.type.name === "image" &&
          node.attrs.title === "Test caption" &&
          node.attrs.alt === "A test image"
        )
          images++;
      });
      return images === 1 && !c.state.doc.textContent.includes("Test caption");
    }),
  );
  await note([
    {
      type: "heading",
      attrs: { level: 1 },
      content: [{ type: "text", text: "Layout stays put" }],
    },
    paragraph(
      "Native text must keep its original position while an overlay opens.",
    ),
    paragraph("Search for native text here."),
  ]);
  const geometry = () =>
    page.locator(".rich-text-content").evaluate((element) =>
      Array.from(element.children).map((child) => {
        const r = child.getBoundingClientRect();
        return [r.x, r.y, r.width, r.height, getComputedStyle(child).fontSize];
      }),
    );
  const before = await geometry();
  await page.keyboard.press("Control+f");
  await page.waitForSelector('.ds-sheet[data-progressive-blur="true"]');
  await page.waitForTimeout(400);
  assert.deepEqual(await geometry(), before);
  check("Progressive blur leaves native layout unchanged");
  await page.screenshot({ path: path.join(out, name + "-find-panel.png") });
  await page.getByRole("button", { name: "Close", exact: true }).click();
  await page.waitForSelector(".ds-sheet", { state: "detached" });
  await page.waitForFunction(
    () =>
      document.querySelector('[role="status"]').textContent ===
      "Saved on this device",
  );
  await page.reload();
  await page.waitForSelector(".rich-text-content");
  check(
    "Device persistence restores edited note",
    (await page.locator(".rich-text-content h1").textContent()) ===
      "Layout stays put",
  );
  const mobile = await browser.newContext({
    viewport: { width: 390, height: 844 },
    deviceScaleFactor: 3,
    isMobile: true,
    hasTouch: true,
  });
  const phone = await mobile.newPage();
  phone.on("pageerror", (error) => errors.push(error.message));
  await phone.goto("http://127.0.0.1:4178/rich-text/index.html");
  await phone.waitForSelector(".rich-text-content");
  await phone.waitForSelector(
    '.glass-surface__backdrop[data-refracted="true"]',
  );
  await phone.screenshot({ path: path.join(out, name + "-phone.png") });
  check(
    "Phone toolbar has 44px controls and horizontal scrolling",
    await phone.evaluate(() => {
      const scroller = document.querySelector(".rich-text-toolbar__scroll"),
        button = document.querySelector(
          '.rich-text-toolbar button[aria-label="Bold"]',
        );
      return (
        button.getBoundingClientRect().height === 44 &&
        scroller.scrollWidth > scroller.clientWidth &&
        document.documentElement.scrollWidth === innerWidth
      );
    }),
  );
  await phone.evaluate(() => {
    const c = window.richTextDebug;
    c.import(
      JSON.stringify({
        type: "doc",
        content: [
          {
            type: "paragraph",
            content: [{ type: "text", text: "Touch selection" }],
          },
        ],
      }),
      "json",
    );
    c.editor.commands.setTextSelection({ from: 1, to: 6 });
  });
  await phone.getByRole("button", { name: "Bold", exact: true }).tap();
  check(
    "Touch formatting retains selected text",
    await phone.evaluate(() => {
      const c = window.richTextDebug;
      return (
        c.state.selection.from === 1 &&
        c.state.selection.to === 6 &&
        c.state.doc.firstChild.firstChild.marks.some(
          (mark) => mark.type.name === "bold",
        )
      );
    }),
  );
  await phone.evaluate(() => {
    const scroller = document.querySelector(".rich-text-toolbar__scroll");
    scroller.scrollLeft = scroller.scrollWidth;
  });
  await phone.waitForTimeout(150);
  await phone.screenshot({
    path: path.join(out, name + "-phone-scrolled.png"),
  });
  const phoneGeometry = () =>
    phone.evaluate(() => {
      const dock = document
        .querySelector(".rich-text-toolbar-dock")
        .getBoundingClientRect();
      const paragraph = document
        .querySelector(".rich-text-content p")
        .getBoundingClientRect();
      return {
        dockBottom: dock.bottom,
        text: [paragraph.x, paragraph.y, paragraph.width, paragraph.height],
      };
    });
  const beforeKeyboard = await phoneGeometry();
  await phone.evaluate(() => {
    Object.defineProperty(visualViewport, "height", {
      value: innerHeight - 300,
      configurable: true,
    });
    Object.defineProperty(visualViewport, "offsetTop", {
      value: 0,
      configurable: true,
    });
    visualViewport.dispatchEvent(new Event("resize"));
  });
  await phone.waitForFunction(
    (bottom) =>
      Math.abs(
        document
          .querySelector(".rich-text-toolbar-dock")
          .getBoundingClientRect().bottom - bottom,
      ) < 2,
    beforeKeyboard.dockBottom - 300,
  );
  const withKeyboard = await phoneGeometry();
  assert.deepEqual(withKeyboard.text, beforeKeyboard.text);
  check(
    "Formatting toolbar follows keyboard without changing document layout",
    Math.abs(withKeyboard.dockBottom - beforeKeyboard.dockBottom + 300) < 2,
  );
  await phone.evaluate(() => {
    delete visualViewport.height;
    delete visualViewport.offsetTop;
    visualViewport.dispatchEvent(new Event("resize"));
  });
  await phone.waitForFunction(
    (bottom) =>
      Math.abs(
        document
          .querySelector(".rich-text-toolbar-dock")
          .getBoundingClientRect().bottom - bottom,
      ) < 2,
    beforeKeyboard.dockBottom,
  );
  await phone.getByRole("button", { name: "View", exact: true }).tap();
  await phone
    .getByRole("menuitem", { name: "Writing help", exact: true })
    .tap();
  await phone.waitForSelector('.ds-sheet[data-progressive-blur="true"]');
  await phone.waitForFunction(
    () =>
      getComputedStyle(document.querySelector(".rich-text-toolbar-dock"))
        .visibility === "hidden",
  );
  check(
    "Phone sheet reaches bottom; toolbar hidden; shortcuts absent",
    await phone.evaluate(() => {
      return (
        Math.abs(
          document.querySelector(".ds-sheet").getBoundingClientRect().bottom -
            innerHeight,
        ) < 2 &&
        getComputedStyle(document.querySelector(".rich-text-toolbar-dock"))
          .visibility === "hidden" &&
        getComputedStyle(document.querySelector(".rich-text-shortcuts"))
          .display === "none"
      );
    }),
  );
  const hiddenBeforeKeyboard = await phoneGeometry();
  check(
    "Help syntax hints have their own paintable boxes",
    await phone
      .locator(".rich-text-help code")
      .evaluateAll(
        (elements) =>
          elements.length > 0 &&
          elements.every(
            (element) =>
              getComputedStyle(element).display === "inline-block" &&
              element.offsetWidth > 0,
          ),
      ),
  );
  await phone.evaluate(() => {
    Object.defineProperty(visualViewport, "height", {
      value: innerHeight - 300,
      configurable: true,
    });
    Object.defineProperty(visualViewport, "offsetTop", {
      value: 0,
      configurable: true,
    });
    visualViewport.dispatchEvent(new Event("resize"));
  });
  const hiddenWithKeyboard = await phoneGeometry();
  check(
    "Hidden text toolbar stays offscreen when sheet keyboard opens",
    hiddenWithKeyboard.dockBottom > 844 &&
      Math.abs(
        hiddenWithKeyboard.dockBottom - hiddenBeforeKeyboard.dockBottom,
      ) < 2,
  );
  await phone.evaluate(() => {
    delete visualViewport.height;
    delete visualViewport.offsetTop;
    visualViewport.dispatchEvent(new Event("resize"));
  });
  await phone.screenshot({ path: path.join(out, name + "-phone-sheet.png") });
  check("No browser runtime errors", errors.length === 0);
} finally {
  await browser.close();
  await fs.writeFile(
    path.join(out, name + ".json"),
    JSON.stringify({ records, errors }, null, 2),
  );
}
