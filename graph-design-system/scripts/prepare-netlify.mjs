import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const output = path.join(root, "dist");
await fs.mkdir(output, { recursive: true });
const html = await fs.readFile(path.join(root, "preview/index.html"), "utf8");
if (
  [...html.matchAll(/<style>([\s\S]*?)<\/style>/g)].some((m) =>
    /@import\s/.test(m[1]),
  )
)
  throw new Error("The publish HTML must inline all CSS imports.");
await fs.writeFile(path.join(output, "index.html"), html);
await fs.writeFile(
  path.join(output, "_headers"),
  "/*\n  X-Content-Type-Options: nosniff\n  Referrer-Policy: strict-origin-when-cross-origin\n  Cache-Control: public, max-age=0, must-revalidate\n",
);
console.log("Prepared Netlify publish folder: dist (editor only).");
