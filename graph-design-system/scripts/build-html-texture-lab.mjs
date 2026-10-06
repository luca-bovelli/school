import fs from "node:fs/promises";
import path from "node:path";
import crypto from "node:crypto";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const output = path.join(root, "preview/qa/html-texture-lab");
const moduleRoot =
  process.env.GRAPH_DS_MODULE_ROOT || path.join(root, "node_modules");
const { build } = createRequire(path.join(moduleRoot, "../package.json"))(
  "esbuild",
);
await fs.mkdir(output, { recursive: true });
// Experiment-only dependency, pinned and excluded from the application/library bundle.
const version = "3.3.0",
  url = "https://unpkg.com/@zumer/snapdom@" + version + "/dist/snapdom.mjs";
const vendor = path.join(output, "snapdom.mjs");
let bytes;
try {
  bytes = await fs.readFile(vendor);
} catch {
  const response = await fetch(url);
  if (!response.ok)
    throw new Error("SnapDOM download: HTTP " + response.status);
  bytes = Buffer.from(await response.arrayBuffer());
  await fs.writeFile(vendor, bytes);
}
const hash = crypto.createHash("sha256").update(bytes).digest("hex");
if (hash !== "0932f35f12bc0137f9857cc965949d69afb986333fd5884c0ffeaf922bc932e9")
  throw new Error("Unexpected SnapDOM module hash");
const license = path.join(output, "LICENSE.snapdom.txt");
try {
  await fs.access(license);
} catch {
  const response = await fetch(
    "https://unpkg.com/@zumer/snapdom@" + version + "/LICENSE",
  );
  if (!response.ok)
    throw new Error("SnapDOM license download: " + response.status);
  await fs.writeFile(license, await response.text());
}
await build({
  entryPoints: [path.join(root, "dev/html-texture-lab/main.js")],
  outfile: path.join(output, "main.mjs"),
  bundle: true,
  format: "esm",
  target: "es2022",
  external: ["./snapdom.mjs"],
  loader: { ".glsl": "text" },
  nodePaths: [moduleRoot],
});
await fs.copyFile(
  path.join(root, "dev/html-texture-lab/index.html"),
  path.join(output, "index.html"),
);
await fs.copyFile(
  path.join(root, "src/rendering/glass/material.css"),
  path.join(output, "material.css"),
);
await fs.copyFile(
  path.join(root, "assets/montserrat-latin.woff2"),
  path.join(output, "montserrat.woff2"),
);
await fs.writeFile(
  path.join(output, "dependency.json"),
  JSON.stringify({ version, url, sha256: hash }, null, 2),
);
console.log(
  "HTML texture lab: http://127.0.0.1:4178/qa/html-texture-lab/index.html",
);
