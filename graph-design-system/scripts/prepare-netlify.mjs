import fs from "node:fs/promises";
import path from "node:path";
import { createHash } from "node:crypto";
import { fileURLToPath } from "node:url";
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), ".."),
  out = path.join(root, "dist");
await fs.mkdir(path.join(out, "assets"), { recursive: true });
for (const name of await fs.readdir(path.join(out, "assets"))) {
  if (/^(app|text)-[a-f0-9]{16}\.(js|css)$/.test(name))
    await fs.unlink(path.join(out, "assets", name));
}
let html = await fs.readFile(path.join(root, "preview/index.html"), "utf8");
const script = html.match(/<script>([\s\S]*?)<\/script>/),
  style = html.match(/<style>([\s\S]*?)<\/style>/);
if (!script || !style || /@import\s/.test(style[1]))
  throw Error("Publish input must contain a complete bundled app.");
const asset = async (extension, source, prefix = "app") => {
  const digest = createHash("sha256").update(source).digest("hex").slice(0, 16),
    name = prefix + "-" + digest + "." + extension;
  await fs.writeFile(path.join(out, "assets", name), source);
  return "/assets/" + name;
};
const js = await asset("js", script[1]),
  css = await asset("css", style[1]);
html = html
  .replace(script[0], '<script src="' + js + '" defer></script>')
  .replace(
    style[0],
    '<style>html,body{margin:0;background:#000}</style><link rel="stylesheet" href="' +
      css +
      '">',
  );
await fs.writeFile(path.join(out, "index.html"), html);
let textHTML = await fs.readFile(
  path.join(root, "preview/rich-text/index.html"),
  "utf8",
);
const textScript = textHTML.match(/<script>([\s\S]*?)<\/script>/),
  textStyle = textHTML.match(/<style>([\s\S]*?)<\/style>/);
if (!textScript || !textStyle)
  throw Error("Rich text publish input is missing.");
const textJS = await asset("js", textScript[1], "text"),
  textCSS = await asset("css", textStyle[1], "text");
textHTML = textHTML
  .replace(textScript[0], '<script src="' + textJS + '" defer></script>')
  .replace(
    textStyle[0],
    '<style>html,body{margin:0;background:#000}</style><link rel="stylesheet" href="' +
      textCSS +
      '">',
  );
await fs.mkdir(path.join(out, "rich-text"), { recursive: true });
await fs.writeFile(path.join(out, "rich-text/index.html"), textHTML);
await fs.writeFile(
  path.join(out, "_headers"),
  "/*\n  X-Content-Type-Options: nosniff\n  Referrer-Policy: strict-origin-when-cross-origin\n  Cache-Control: public, max-age=0, must-revalidate\n/assets/*\n  Cache-Control: public, max-age=31536000, immutable\n",
);
console.log(
  "Prepared editor with content-hashed, cacheable assets: " + js + " " + css,
);
