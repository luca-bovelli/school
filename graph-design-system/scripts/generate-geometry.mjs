import fs from "node:fs/promises";
import { fileURLToPath } from "node:url";
const root = fileURLToPath(new URL("../", import.meta.url)),
  geometry = JSON.parse(
    await fs.readFile(root + "src/design/geometry.json", "utf8"),
  );
const names = {
  radius: "radius-control",
  cellRadius: "radius-cell",
  nodeRadius: "radius-node",
  cell: "control-cell",
  shellInset: "control-padding",
  hoverInset: "hover-inset",
  icon: "control-icon",
  hullPadding: "hull-padding",
};
const css =
  '/* Generated from geometry.json. Edit the JSON, then build. */\n[data-graph-ui], [data-theme="graph-dark"] {\n' +
  Object.entries(names)
    .map(([key, name]) => "  --" + name + ": " + geometry[key] + "px;")
    .join("\n") +
  "\n}\n";
await fs.writeFile(root + "src/design/geometry.css", css);
