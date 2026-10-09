import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { spawn } from "node:child_process";
import { build } from "esbuild";
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
await import("./generate-geometry.mjs");
await build({
  entryPoints: {
    index: "src/index.ts",
    document: "src/entries/document.ts",
    graph: "src/entries/graph.ts",
    notebook: "src/entries/notebook.ts",
    glass: "src/rendering/glass/index.ts",
    tiptap: "src/graph/nodes/schema.ts",
    "rich-text": "src/entries/rich-text.ts",
  },
  absWorkingDir: root,
  bundle: true,
  splitting: true,
  format: "esm",
  platform: "browser",
  target: "es2022",
  outdir: "lib",
  sourcemap: true,
  loader: { ".glsl": "text" },
  external: [
    "react",
    "react/*",
    "react-dom",
    "react-dom/*",
    "motion",
    "motion/*",
    "lucide-react",
    "@tiptap/core",
    "@tiptap/pm/*",
    "@tiptap/starter-kit",
    "@tiptap/extension-*",
    "@tiptap/markdown",
  ],
});
await new Promise((resolve, reject) => {
  const child = spawn(
    process.execPath,
    [
      "node_modules/typescript/bin/tsc",
      "--emitDeclarationOnly",
      "--outDir",
      "lib/types",
    ],
    { cwd: root, stdio: "inherit", windowsHide: true },
  );
  child.on("error", reject);
  child.on("exit", (code) =>
    code ? reject(Error("Declaration build failed")) : resolve(),
  );
});
for (const name of ["graph/runtime/graph-core.d.ts", "geometry/vector.d.ts"]) {
  const target = path.join(root, "lib/types", name);
  await fs.mkdir(path.dirname(target), { recursive: true });
  await fs.copyFile(path.join(root, "src", name), target);
}
for (const [source, target] of [
  ["src/ui/theme.css", "theme.css"],
  ["src/ui/tokens.css", "tokens.css"],
  ["src/ui/design/geometry.css", "design/geometry.css"],
  ["src/ui/graph-theme.css", "graph-theme.css"],
  ["src/ui/components/graph/graph.css", "notebook.css"],
  ["src/ui/primitives/sheet.css", "sheet.css"],
  ["src/ui/components/rich-text/rich-text.css", "rich-text.css"],
  ["src/rendering/glass/material.css", "materials/glass/material.css"],
  ["assets/montserrat-latin.woff2", "assets/montserrat-latin.woff2"],
  ["assets/LICENSE", "assets/LICENSE"],
]) {
  const destination = path.join(root, "lib", target);
  await fs.mkdir(path.dirname(destination), { recursive: true });
  let data = await fs.readFile(path.join(root, source));
  if (source.endsWith("theme.css") && target === "theme.css")
    data = Buffer.from(
      data
        .toString()
        .replace("../../assets/", "./assets/")
        .replace("../rendering/glass/", "./materials/glass/"),
    );
  if (target === "tokens.css")
    data = Buffer.from(
      data.toString().replaceAll(":root,", "[data-graph-ui],"),
    );
  await fs.writeFile(destination, data);
}
console.log(
  "Built ESM controls, graph editor, glass renderer, optional Tiptap extensions and declarations.",
);
