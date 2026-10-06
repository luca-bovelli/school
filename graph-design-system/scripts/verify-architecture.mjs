import assert from "node:assert/strict";
import fs from "node:fs/promises";
import path from "node:path";
import ts from "typescript";
const root = path.resolve(import.meta.dirname, ".."),
  source = path.join(root, "src");
async function walk(directory) {
  return (
    await Promise.all(
      (await fs.readdir(directory, { withFileTypes: true })).map((item) =>
        item.isDirectory()
          ? walk(path.join(directory, item.name))
          : path.join(directory, item.name),
      ),
    )
  ).flat();
}
const files = (await walk(source)).filter((file) =>
  /\.(ts|tsx|js)$/.test(file),
);
let imports = 0;
for (const file of files) {
  const name = path.relative(source, file).replaceAll("\\", "/");
  const data = await fs.readFile(file, "utf8");
  const syntax = ts.createSourceFile(file, data, ts.ScriptTarget.Latest, true);
  const visit = (node) => {
    if (
      (ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) &&
      node.moduleSpecifier &&
      ts.isStringLiteral(node.moduleSpecifier)
    ) {
      const spec = node.moduleSpecifier.text;
      const target = spec.startsWith(".")
        ? path
            .relative(source, path.resolve(path.dirname(file), spec))
            .replaceAll("\\", "/")
        : spec;
      imports++;
      if (spec.startsWith(".")) {
        const allowed = name.startsWith("document/")
          ? /^(document|geometry|diagnostics)(\/|$)/
          : name.startsWith("geometry/")
            ? /^geometry(\/|$)/
            : name.startsWith("diagnostics/")
              ? /^diagnostics(\/|$)/
              : name.startsWith("graph/")
                ? /^(graph|document|geometry|diagnostics)(\/|$)/
                : name.startsWith("rendering/graph/")
                  ? /^(rendering|graph|geometry|diagnostics)(\/|$)/
                  : name.startsWith("rendering/")
                    ? /^(rendering|geometry|diagnostics)(\/|$)/
                    : null;
        if (allowed)
          assert.match(
            target,
            allowed,
            name + " imports outside its library boundary: " + target,
          );
      }
      const generic =
        name.startsWith("document/") ||
        name.startsWith("geometry/") ||
        name.startsWith("diagnostics/");
      const graph = name.startsWith("graph/");
      const renderer = name.startsWith("rendering/");
      const genericUI =
        name.startsWith("ui/primitives/") ||
        name.startsWith("ui/design/") ||
        name.startsWith("ui/hooks/");
      if (generic)
        assert.ok(
          !/^(ui|graph|rendering|app|integrations)\//.test(target),
          name + " imports higher layer " + target,
        );
      if (graph)
        assert.ok(
          !/^(ui|rendering|app|integrations)\//.test(target),
          name + " imports presentation/platform " + target,
        );
      if (generic || graph || renderer)
        assert.ok(
          !/^(react|react-dom|motion|lucide-react)(\/|$)/.test(target),
          name + " imports UI framework " + target,
        );
      if (renderer)
        assert.ok(
          !/^(ui|app|integrations)\//.test(target),
          name + " imports a UI/platform implementation " + target,
        );
      if (renderer && !name.startsWith("rendering/graph/"))
        assert.ok(
          !/^(graph|document)\//.test(target),
          name + " couples a reusable renderer to the notebook " + target,
        );
      if (genericUI)
        assert.ok(
          !/^(graph|document|app|integrations|ui\/views|ui\/components)\//.test(
            target,
          ),
          name + " couples a primitive to an app view " + target,
        );
    }
    if (
      (name.startsWith("document/") ||
        name.startsWith("graph/") ||
        name.startsWith("geometry/")) &&
      ts.isIdentifier(node) &&
      ["window", "document", "navigator", "localStorage"].includes(node.text)
    ) {
      // Property names and local document values are fine; direct platform calls are not.
      if (
        ts.isPropertyAccessExpression(node.parent) &&
        node.parent.expression === node &&
        ["window", "navigator", "localStorage"].includes(node.text)
      )
        throw Error(name + " directly accesses " + node.text);
    }
    ts.forEachChild(node, visit);
  };
  visit(syntax);
}
console.log(
  "PASS " +
    files.length +
    " source modules, " +
    imports +
    " imports: document/logic/rendering/UI/platform boundaries",
);
