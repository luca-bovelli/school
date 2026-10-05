import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";
const root = fileURLToPath(new URL("..", import.meta.url));
const tsc = fileURLToPath(
  new URL("../node_modules/typescript/bin/tsc", import.meta.url),
);
const exitCode = await new Promise((resolve, reject) => {
  const child = spawn(
    process.execPath,
    [tsc, "--project", "tsconfig.json", "--noEmit"],
    { cwd: root, stdio: "inherit", windowsHide: true },
  );
  child.on("error", reject);
  child.on("exit", resolve);
});
console.log(
  exitCode ? "FAIL TypeScript strict check" : "PASS TypeScript strict check",
);
process.exitCode = exitCode;
