import fs from "node:fs/promises";
import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const moduleRoot =
  process.env.GRAPH_DS_MODULE_ROOT || path.join(root, "node_modules");
const require = createRequire(path.join(moduleRoot, "..", "package.json"));
const esbuild = require("esbuild");
await fs.mkdir(path.join(root, "preview"), { recursive: true });
const font = await fs.readFile(
  path.join(root, "assets", "montserrat-latin.woff2"),
);
const tokens = await fs.readFile(path.join(root, "src", "tokens.css"), "utf8");
const theme = await fs.readFile(path.join(root, "src", "theme.css"), "utf8");
const materialCSS = await fs.readFile(
  path.join(root, "src/materials/glass/material.css"),
  "utf8",
);
const adapter = await fs.readFile(
  path.join(root, "src", "graph-theme.css"),
  "utf8",
);
const fontCss =
  "@font-face{font-family:'Montserrat Variable';src:url(data:font/woff2;base64," +
  font.toString("base64") +
  ") format('woff2');font-weight:100 900;font-style:normal;font-display:swap}";
const original = await fs.readFile(
  path.join(root, "reference", "graph-original.html"),
  "utf8",
);
const notebook = original
  .replace(
    '<meta name="color-scheme" content="light dark">',
    '<meta name="color-scheme" content="dark">',
  )
  .replace(
    "</body>",
    '<style id="graph-dark-theme">' +
      fontCss +
      "\n" +
      tokens +
      "\n" +
      adapter +
      "</style>\n</body>",
  );
await fs.writeFile(path.join(root, "graph-notebook-legacy.html"), notebook);
await fs.writeFile(
  path.join(root, "preview", "graph-notebook-legacy.html"),
  notebook,
);
const result = await esbuild.build({
  loader: { ".glsl": "text" },
  entryPoints: [path.join(root, "src", "Preview.tsx")],
  bundle: true,
  write: false,
  minify: true,
  format: "iife",
  target: ["es2022"],
  jsx: "automatic",
  nodePaths: [moduleRoot],
  define: { "process.env.NODE_ENV": '"production"' },
});
const galleryCSS = await fs.readFile(
  path.join(root, "src", "preview.css"),
  "utf8",
);
const css =
  theme
    .replace(/@import\s+['"]\.\/tokens\.css['"];?/g, tokens)
    .replace(/@font-face[^}]+}/, fontCss)
    .replace(/@import\s+['"]\.\/materials\/glass\/material\.css['"];?/g, "") +
  "\n" +
  materialCSS;
const bundle = result.outputFiles[0].text.replaceAll("</script", "<\\/script");
const html =
  '<!doctype html><html lang="en" data-theme="graph-dark"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover"><meta name="color-scheme" content="dark"><title>Graph notes — Design system</title><style>' +
  css +
  "\n" +
  galleryCSS +
  '</style></head><body><div id="root"></div><script>' +
  bundle +
  "</script></body></html>";
await fs.writeFile(path.join(root, "preview", "index.html"), html);
await fs.copyFile(
  path.join(root, "preview", "index.html"),
  path.join(root, "design-system.html"),
);
await fs.copyFile(
  path.join(root, "src", "tokens.css"),
  path.join(root, "preview", "tokens.css"),
);
await fs.copyFile(
  path.join(root, "src", "graph-theme.css"),
  path.join(root, "preview", "graph-theme.css"),
);
await fs.writeFile(path.join(root, "preview/design-system.html"), html);

await fs.copyFile(
  path.join(root, "src", "tokens.css"),
  path.join(root, "tokens.css"),
);
const values = Object.fromEntries(
  [...tokens.split("@media")[0].matchAll(/--([\w-]+)\s*:\s*([^;]+);/g)].map(
    (m) => [m[1], m[2].trim()],
  ),
);
await fs.writeFile(
  path.join(root, "tokens.json"),
  JSON.stringify({ theme: "graph-dark", tokens: values }, null, 2),
);

const notebookBuild = await esbuild.build({
  loader: { ".glsl": "text" },
  entryPoints: [path.join(root, "src/notebook/main.tsx")],
  bundle: true,
  write: false,
  minify: true,
  format: "iife",
  target: ["es2022"],
  jsx: "automatic",
  nodePaths: [moduleRoot],
  define: { "process.env.NODE_ENV": '"production"' },
});
const notebookCSS = await fs.readFile(
  path.join(root, "src/notebook/notebook.css"),
  "utf8",
);
const notebookJS = notebookBuild.outputFiles[0].text.replaceAll(
  "</script",
  "<\\/script",
);
const appCSS = css.replace(/@font-face[^}]+}/, "");
const appHTML =
  '<!doctype html><html lang="en" data-theme="graph-dark"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover"><meta name="color-scheme" content="dark"><meta name="theme-color" content="#000000"><meta name="apple-mobile-web-app-capable" content="yes"><title>Graph Notes</title><style>' +
  appCSS +
  "\n" +
  notebookCSS +
  '</style></head><body><div id="root"></div><script>' +
  notebookJS +
  "</script></body></html>";
await fs.writeFile(path.join(root, "graph-notebook-dark.html"), appHTML);
await fs.writeFile(
  path.join(root, "preview/graph-notebook-dark.html"),
  appHTML,
);
await fs.writeFile(path.join(root, "preview/index.html"), appHTML);
console.log("Built React Graph Notes and component library.");
