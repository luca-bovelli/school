import fs from "node:fs/promises";
import path from "node:path";
import crypto from "node:crypto";
import { fileURLToPath } from "node:url";
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const statePath = path.join(root, ".netlify/state.json");
let token = process.env.NETLIFY_AUTH_TOKEN;
if (!token && process.env.APPDATA) {
  const config = JSON.parse(
    await fs.readFile(
      path.join(process.env.APPDATA, "netlify/Config/config.json"),
      "utf8",
    ),
  );
  token = config.users?.[config.userId]?.auth?.token;
}
if (!token)
  throw new Error("Sign in with Netlify CLI or set NETLIFY_AUTH_TOKEN.");
async function api(route, options = {}) {
  const response = await fetch("https://api.netlify.com/api/v1/" + route, {
    ...options,
    headers: { Authorization: "Bearer " + token, ...options.headers },
    signal: AbortSignal.timeout(45000),
  });
  if (!response.ok)
    throw new Error(
      "Netlify " +
        route +
        ": HTTP " +
        response.status +
        " " +
        (await response.text()),
    );
  return response.json();
}
let state;
try {
  state = JSON.parse(await fs.readFile(statePath, "utf8"));
} catch (error) {
  if (error.code !== "ENOENT") throw error;
}
let site;
if (state?.siteId) site = await api("sites/" + state.siteId);
else {
  const teams = await api("accounts");
  const team =
    process.env.NETLIFY_TEAM_SLUG ||
    (teams.length === 1 ? teams[0].slug : null);
  if (!team)
    throw new Error("Set NETLIFY_TEAM_SLUG to choose the deployment team.");
  site = await api(team + "/sites", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      name: "luca-graph-notebook",
      built_with_badge_enabled: false,
    }),
  });
  await fs.mkdir(path.dirname(statePath), { recursive: true });
  await fs.writeFile(
    statePath,
    JSON.stringify({ siteId: site.id }, null, 2) + "\n",
  );
  console.log("Created Netlify project: " + site.name);
}
async function files(dir, prefix = "") {
  const names = [];
  for (const entry of await fs.readdir(dir, { withFileTypes: true })) {
    const relative = prefix + entry.name;
    if (entry.isDirectory())
      names.push(...(await files(path.join(dir, entry.name), relative + "/")));
    else names.push(relative);
  }
  return names;
}
const names = await files(path.join(root, "dist"));
const contents = new Map(
  await Promise.all(
    names.map(async (name) => [
      name,
      await fs.readFile(path.join(root, "dist", name)),
    ]),
  ),
);
const digests = Object.fromEntries(
  [...contents].map(([name, bytes]) => [
    "/" + name,
    crypto.createHash("sha1").update(bytes).digest("hex"),
  ]),
);
let deploy = await api("sites/" + site.id + "/deploys", {
  method: "POST",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify({
    files: digests,
    draft: false,
    title:
      "Shared native rendering, true progressive blur and performance improvements",
  }),
});
for (const [name, bytes] of contents) {
  if (deploy.required?.includes(digests["/" + name]))
    await api("deploys/" + deploy.id + "/files/" + name, {
      method: "PUT",
      headers: { "Content-Type": "application/octet-stream" },
      body: bytes,
    });
}
for (let attempt = 0; attempt < 24 && deploy.state !== "ready"; attempt++) {
  if (deploy.state === "error")
    throw new Error(deploy.error_message || "Netlify deploy failed.");
  await new Promise((resolve) => setTimeout(resolve, 2500));
  deploy = await api("deploys/" + deploy.id);
}
if (deploy.state !== "ready")
  throw new Error("Netlify is still processing deploy " + deploy.id);
const url = site.ssl_url || deploy.ssl_url || site.url;
const result = {
  siteId: site.id,
  siteName: site.name,
  deployId: deploy.id,
  url,
  adminUrl: site.admin_url,
  build: crypto
    .createHash("sha256")
    .update(contents.get("index.html"))
    .digest("hex"),
  assets: Object.fromEntries(
    [...contents]
      .filter(([name]) => name.startsWith("assets/"))
      .map(([name, bytes]) => [
        name,
        crypto.createHash("sha256").update(bytes).digest("hex"),
      ]),
  ),
  deployedAt: new Date().toISOString(),
};
await fs.writeFile(
  path.join(root, "qa/netlify-deployment.json"),
  JSON.stringify(result, null, 2) + "\n",
);
console.log(JSON.stringify(result, null, 2));
