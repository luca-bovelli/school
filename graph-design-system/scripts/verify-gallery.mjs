import fs from "node:fs/promises";
import path from "node:path";
import os from "node:os";
import { spawn } from "node:child_process";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import crypto from "node:crypto";
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const modules =
  process.env.GRAPH_DS_MODULE_ROOT || path.join(root, "node_modules");
const require = createRequire(path.join(modules, "..", "package.json"));
const ts = require("typescript");
await fs.mkdir(path.join(root, "preview", "qa"), { recursive: true });
const records = [];
function check(name, ok, detail) {
  records.push({ name, pass: !!ok, detail });
  console.log(
    (ok ? "PASS " : "FAIL ") +
      name +
      (detail ? " " + JSON.stringify(detail) : ""),
  );
}
async function walk(dir) {
  let result = [];
  for (const entry of await fs.readdir(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) result.push(...(await walk(full)));
    else if (/\.tsx?$/.test(entry.name)) result.push(full);
  }
  return result;
}
const program = ts.createProgram(await walk(path.join(root, "src")), {
  noEmit: true,
  strict: true,
  skipLibCheck: true,
  target: ts.ScriptTarget.ES2022,
  module: ts.ModuleKind.ESNext,
  moduleResolution: ts.ModuleResolutionKind.Bundler,
  jsx: ts.JsxEmit.ReactJSX,
  allowSyntheticDefaultImports: true,
  baseUrl: root,
  typeRoots: [path.join(modules, "@types")],
  types: ["react", "react-dom"],
  paths: {
    react: [path.join(modules, "@types/react/index.d.ts")],
    "react/*": [path.join(modules, "@types/react/*")],
    "react-dom": [path.join(modules, "@types/react-dom/index.d.ts")],
    "react-dom/*": [path.join(modules, "@types/react-dom/*")],
    "motion/*": [path.join(modules, "motion/*")],
    "lucide-react": [path.join(modules, "lucide-react")],
  },
});
const diagnostics = ts.getPreEmitDiagnostics(program);
check(
  "TypeScript strict check",
  diagnostics.length === 0,
  diagnostics.map((d) => ts.flattenDiagnosticMessageText(d.messageText, " ")),
);
const original = await fs.readFile(
  path.join(root, "reference/graph-original.html"),
  "utf8",
);
const dark = await fs.readFile(
  path.join(root, "graph-notebook-legacy.html"),
  "utf8",
);
const script = (s) =>
  [...s.matchAll(/<script[^>]*>([\s\S]*?)<\/script>/g)]
    .map((x) => x[1])
    .join("\n");
check(
  "Graph JavaScript preserved byte for byte",
  script(original) === script(dark),
  crypto.createHash("sha256").update(script(dark)).digest("hex"),
);
const profile = await fs.mkdtemp(path.join(os.tmpdir(), "graph-ds-chromium-"));
const browser = spawn(
  "C:/Program Files/Google/Chrome/Application/chrome.exe",
  [
    "--headless=new",
    "--disable-gpu",
    "--no-first-run",
    "--no-default-browser-check",
    "--remote-debugging-port=0",
    "--user-data-dir=" + profile,
    "about:blank",
  ],
  { windowsHide: true, stdio: "ignore" },
);
const delay = (ms) => new Promise((r) => setTimeout(r, ms));
let port;
for (let i = 0; i < 100; i++) {
  try {
    port = Number(
      (
        await fs.readFile(path.join(profile, "DevToolsActivePort"), "utf8")
      ).split("\n")[0],
    );
    break;
  } catch {
    await delay(100);
  }
}
if (!port) throw new Error("Chromium did not start");
const target = await (
  await fetch("http://127.0.0.1:" + port + "/json/new?about:blank", {
    method: "PUT",
  })
).json();
const ws = new WebSocket(target.webSocketDebuggerUrl);
await new Promise((res, rej) => {
  ws.addEventListener("open", res, { once: true });
  ws.addEventListener("error", rej, { once: true });
});
let next = 0;
const pending = new Map();
const errors = [];
ws.addEventListener("message", (event) => {
  const value = JSON.parse(event.data);
  if (value.method === "Runtime.exceptionThrown")
    errors.push(
      value.params.exceptionDetails.text +
        " " +
        (value.params.exceptionDetails.exception?.description || ""),
    );
  if (value.id) {
    const entry = pending.get(value.id);
    if (entry) {
      pending.delete(value.id);
      value.error ? entry.reject(value.error) : entry.resolve(value.result);
    }
  }
});
const send = (method, params = {}) =>
  new Promise((resolve, reject) => {
    const id = ++next;
    pending.set(id, { resolve, reject });
    ws.send(JSON.stringify({ id, method, params }));
  });
const evaluate = async (expression) => {
  const result = await send("Runtime.evaluate", {
    expression,
    returnByValue: true,
    awaitPromise: true,
  });
  if (result.exceptionDetails)
    throw new Error(JSON.stringify(result.exceptionDetails));
  return result.result.value;
};
const click = async (selector) => {
  const r = await evaluate(
    "(()=>{const e=document.querySelector(" +
      JSON.stringify(selector) +
      ');if(!e)throw new Error("Missing: "+' +
      JSON.stringify(selector) +
      ');e.scrollIntoView({block:"center"});const r=e.getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2}})()',
  );
  await send("Input.dispatchMouseEvent", { type: "mouseMoved", ...r });
  await send("Input.dispatchMouseEvent", {
    type: "mousePressed",
    button: "left",
    clickCount: 1,
    ...r,
  });
  await send("Input.dispatchMouseEvent", {
    type: "mouseReleased",
    button: "left",
    clickCount: 1,
    ...r,
  });
  await delay(180);
};
const key = async (key) => {
  await send("Input.dispatchKeyEvent", {
    type: "rawKeyDown",
    key,
    code: key,
    windowsVirtualKeyCode: key === "Escape" ? 27 : 40,
    nativeVirtualKeyCode: key === "Escape" ? 27 : 40,
  });
  await send("Input.dispatchKeyEvent", {
    type: "keyUp",
    key,
    code: key,
    windowsVirtualKeyCode: key === "Escape" ? 27 : 40,
    nativeVirtualKeyCode: key === "Escape" ? 27 : 40,
  });
  await delay(180);
};
const go = async (file) => {
  await send("Page.navigate", { url: "http://127.0.0.1:4178/" + file });
  for (let i = 0; i < 60; i++) {
    if (
      await evaluate(
        'document.readyState==="complete" && !!(document.querySelector("h1") || document.querySelector(".gn-node"))',
      )
    )
      break;
    await delay(100);
  }
  await evaluate("document.fonts.ready");
  await delay(350);
};
const shot = async (name) => {
  const data = await send("Page.captureScreenshot", {
    format: "png",
    captureBeyondViewport: false,
  });
  await fs.writeFile(
    path.join(root, "preview", "qa", name + ".png"),
    Buffer.from(data.data, "base64"),
  );
};
try {
  await send("Runtime.enable");
  await send("Page.enable");
  await send("Emulation.setDeviceMetricsOverride", {
    width: 1440,
    height: 1000,
    deviceScaleFactor: 1,
    mobile: false,
  });
  await go("design-system.html");
  check(
    "Desktop gallery renders",
    await evaluate('document.querySelectorAll(".glass-surface").length > 8'),
  );
  check(
    "Pure black page",
    await evaluate(
      'getComputedStyle(document.documentElement).backgroundColor === "rgb(0, 0, 0)"',
    ),
  );
  check(
    "Desktop has no horizontal overflow",
    await evaluate("document.documentElement.scrollWidth <= innerWidth"),
  );
  await shot("components-desktop");
  await click('button[aria-label="Physics"]');
  check(
    "Physics dialog opens",
    await evaluate(
      'document.querySelector("dialog[open]")?.getAttribute("aria-label")==="Physics"',
    ),
  );
  await key("Escape");
  check(
    "Escape closes dialog",
    await evaluate('!document.querySelector("dialog[open]")'),
  );
  await click(".selection-specimen .ds-segments button:nth-child(2)");
  check(
    "Group toolbar state",
    await evaluate('!!document.querySelector("[aria-label=Ungroup]")'),
  );
  await click(".selection-specimen .ds-segments button:nth-child(3)");
  check(
    "Connection toolbar state",
    await evaluate(
      "Array.from(document.querySelectorAll('button')).some(b=>b.getAttribute('aria-label')==='Reverse direction')",
    ),
  );
  await click(".selection-specimen .ds-segments button:nth-child(4)");
  check(
    "Multiple toolbar state",
    await evaluate(
      "Array.from(document.querySelectorAll('button')).some(b=>b.getAttribute('aria-label')==='Group selection')",
    ),
  );
  await click('button[aria-label="Open context menu"]');
  check(
    "Floating context menu opens",
    await evaluate('document.querySelectorAll("[role=menu]").length===2'),
  );
  await key("Escape");
  check(
    "Escape closes floating menu",
    await evaluate('document.querySelectorAll("[role=menu]").length===1'),
  );
  await click('button[aria-label="Reduce transparency"]');
  check(
    "Opaque fallback",
    await evaluate(
      'getComputedStyle(document.querySelector(".material-glass")).backdropFilter==="none"',
    ),
  );
  await click('button[aria-label="Reduce transparency"]');
  await evaluate(
    'document.querySelector(".panels-grid").scrollIntoView({block:"start"})',
  );
  await shot("panels-desktop");
  await click("nav button:nth-child(2)");
  check(
    "Foundations renders",
    await evaluate('document.querySelectorAll(".material-spec").length===4'),
  );
  await evaluate("scrollTo(0,0)");
  await shot("foundations-desktop");
  await click("nav button:nth-child(1)");
  await send("Emulation.setDeviceMetricsOverride", {
    width: 390,
    height: 844,
    deviceScaleFactor: 1,
    mobile: true,
  });
  await send("Emulation.setTouchEmulationEnabled", {
    enabled: true,
    maxTouchPoints: 5,
  });
  await evaluate("scrollTo(0,0)");
  await delay(200);
  check(
    "Mobile has no horizontal overflow",
    await evaluate("document.documentElement.scrollWidth <= innerWidth"),
    await evaluate(
      "({width:innerWidth,scroll:document.documentElement.scrollWidth})",
    ),
  );
  check(
    "Touch targets expand",
    await evaluate(
      'getComputedStyle(document.querySelector(".glass-button__cell")).minHeight==="44px"',
    ),
  );
  await shot("components-mobile");
  await go("graph-notebook-legacy.html");
  check(
    "Notebook opens",
    await evaluate('document.querySelectorAll(".gn-node").length > 0'),
  );
  check(
    "Canvas is pure black",
    await evaluate(
      'getComputedStyle(document.querySelector("#graph-notebook")).backgroundColor==="rgb(0, 0, 0)"',
    ),
  );
  check(
    "Graph has no glass",
    await evaluate(
      '[...document.querySelectorAll(".gn-node")].every(e=>getComputedStyle(e).backdropFilter==="none")',
    ),
  );
  check(
    "Notebook mobile has no horizontal overflow",
    await evaluate("document.documentElement.scrollWidth <= innerWidth"),
  );
  await shot("notebook-mobile");
  await click("[data-action=settings]");
  check(
    "Original Physics panel works",
    await evaluate(
      'document.querySelectorAll(".gn-panel [data-setting]").length===6',
    ),
  );
  await shot("physics-mobile");
  await click("[data-action=close-panel]");
  await send("Emulation.setTouchEmulationEnabled", { enabled: false });
  await send("Emulation.setDeviceMetricsOverride", {
    width: 1440,
    height: 1000,
    deviceScaleFactor: 1,
    mobile: false,
  });
  await go("graph-notebook-legacy.html");
  await shot("notebook-desktop");
  await click(".gn-node");
  check(
    "Node selection works",
    await evaluate('!document.querySelector(".gn-selection").hidden'),
  );
  await click(".gn-selection [data-action=open]");
  check(
    "Original note editor works",
    await evaluate(
      '!!document.querySelector(".gn-panel textarea[name=content]")',
    ),
  );
  check(
    "Editor Done keeps text-button geometry",
    await evaluate(
      'document.querySelector(".gn-editor > button.primary").getBoundingClientRect().width >= 60',
    ),
  );
  await shot("editor-desktop");
  check("No uncaught browser exceptions", errors.length === 0, errors);
} finally {
  await fs.writeFile(
    path.join(root, "preview/qa/results.json"),
    JSON.stringify(records, null, 2),
  );
  ws.close();
  browser.kill();
}
if (records.some((x) => !x.pass)) process.exitCode = 1;
