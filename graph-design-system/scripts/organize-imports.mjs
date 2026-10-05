import fs from "node:fs/promises";
import path from "node:path";
import ts from "typescript";
import { fileURLToPath } from "node:url";
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const configPath = ts.findConfigFile(root, ts.sys.fileExists, "tsconfig.json");
const config = ts.readConfigFile(configPath, ts.sys.readFile);
const parsed = ts.parseJsonConfigFileContent(config.config, ts.sys, root);
const files = parsed.fileNames;
const host = {
  getCompilationSettings: () => parsed.options,
  getScriptFileNames: () => files,
  getScriptVersion: () => "0",
  getScriptSnapshot: (file) => {
    if (!ts.sys.fileExists(file)) return undefined;
    return ts.ScriptSnapshot.fromString(ts.sys.readFile(file));
  },
  getCurrentDirectory: () => root,
  getDefaultLibFileName: (options) => ts.getDefaultLibFilePath(options),
  fileExists: ts.sys.fileExists,
  readFile: ts.sys.readFile,
  readDirectory: ts.sys.readDirectory,
};
const service = ts.createLanguageService(host);
for (const file of files.filter((f) => /\.tsx?$/.test(f))) {
  const changes = service.organizeImports(
    { type: "file", fileName: file },
    {},
    { skipDestructiveCodeActions: false },
  );
  for (const change of changes) {
    let source = await fs.readFile(change.fileName, "utf8");
    for (const edit of [...change.textChanges].sort(
      (a, b) => b.span.start - a.span.start,
    ))
      source =
        source.slice(0, edit.span.start) +
        edit.newText +
        source.slice(edit.span.start + edit.span.length);
    await fs.writeFile(change.fileName, source);
  }
}
service.dispose();
console.log("Organized imports and removed unused imports.");
