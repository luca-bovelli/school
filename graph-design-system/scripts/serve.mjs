import http from "node:http";
import fs from "node:fs/promises";
import path from "node:path";
import os from "node:os";
import { fileURLToPath } from "node:url";
const root = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "../preview",
);
const port = Number(process.env.PORT || 4178);
const mime = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "application/javascript",
  ".mjs": "application/javascript",
  ".json": "application/json",
  ".png": "image/png",
  ".svg": "image/svg+xml",
  ".woff2": "font/woff2",
};
const handler = async (req, res) => {
  try {
    const pathname = decodeURIComponent(
      new URL(req.url, "http://localhost").pathname,
    );
    const file = path.resolve(
      root,
      "." + (pathname === "/" ? "/index.html" : pathname),
    );
    if (!file.startsWith(root + path.sep)) {
      res.writeHead(403).end();
      return;
    }
    const content = await fs.readFile(file);
    res.writeHead(200, {
      "Content-Type": mime[path.extname(file)] || "application/octet-stream",
      "Cache-Control": "no-store",
    });
    res.end(content);
  } catch {
    res.writeHead(404).end("Not found");
  }
};
const addresses = Object.values(os.networkInterfaces()).flatMap(
  (list) => list || [],
);
// Bind only loopback and private LAN IPv4 addresses; other interfaces stay unbound.
const privateLAN = (ip) =>
  /^(10\.|192\.168\.|172\.(1[6-9]|2[0-9]|3[01])\.)/.test(ip);
const hosts = process.env.HOST
  ? [process.env.HOST]
  : [
      "127.0.0.1",
      ...addresses
        .filter(
          (a) => a.family === "IPv4" && !a.internal && privateLAN(a.address),
        )
        .map((a) => a.address),
    ];
for (const host of new Set(hosts)) {
  http
    .createServer(handler)
    .on("error", (error) =>
      console.error("Preview " + host + ": " + error.message),
    )
    .listen(port, host, () => {
      console.log(
        (host === "127.0.0.1" ? "Graph Notes: " : "Phone / LAN: ") +
          "http://" +
          host +
          ":" +
          port,
      );
    });
}
