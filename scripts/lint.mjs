import fs from "node:fs";
import path from "node:path";
import ts from "typescript";
import postcss from "postcss";

const root = process.cwd();
const sourceRoot = path.join(root, "src");
const sourceExtensions = new Set([".ts", ".tsx", ".js", ".jsx", ".mjs"]);
const styleExtensions = new Set([".css"]);
const files = [];

function walk(directory) {
  for (const entry of fs.readdirSync(directory, { withFileTypes: true })) {
    const absolute = path.join(directory, entry.name);
    if (entry.isDirectory()) walk(absolute);
    else if (sourceExtensions.has(path.extname(entry.name)) || styleExtensions.has(path.extname(entry.name))) files.push(absolute);
  }
}

function resolveLocalImport(specifier, importer) {
  let base;
  if (specifier.startsWith("@/")) base = path.join(sourceRoot, specifier.slice(2));
  else if (specifier.startsWith(".")) base = path.resolve(path.dirname(importer), specifier);
  else return true;

  const candidates = [base, ...[...sourceExtensions, ...styleExtensions].map((extension) => `${base}${extension}`), ...[...sourceExtensions].map((extension) => path.join(base, `index${extension}`))];
  return candidates.some((candidate) => fs.existsSync(candidate) && fs.statSync(candidate).isFile());
}

walk(sourceRoot);
const errors = [];

for (const file of files) {
  const relative = path.relative(root, file);
  const source = fs.readFileSync(file, "utf8");

  if (path.extname(file) === ".css") {
    try {
      postcss.parse(source, { from: relative });
    } catch (error) {
      errors.push(`${relative}: ${error.message}`);
    }
    continue;
  }

  const kind = file.endsWith(".tsx") || file.endsWith(".jsx") ? ts.ScriptKind.TSX : ts.ScriptKind.TS;
  const parsed = ts.createSourceFile(file, source, ts.ScriptTarget.Latest, true, kind);
  for (const diagnostic of parsed.parseDiagnostics) {
    const location = diagnostic.start == null ? "" : `:${parsed.getLineAndCharacterOfPosition(diagnostic.start).line + 1}`;
    errors.push(`${relative}${location}: ${ts.flattenDiagnosticMessageText(diagnostic.messageText, " ")}`);
  }

  const visit = (node) => {
    if (ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) {
      const specifier = node.moduleSpecifier;
      if (specifier && ts.isStringLiteral(specifier) && !resolveLocalImport(specifier.text, file)) {
        errors.push(`${relative}: import local não encontrado: ${specifier.text}`);
      }
    }
    ts.forEachChild(node, visit);
  };
  visit(parsed);
}

if (errors.length) {
  console.error("Verificação estática encontrou problemas:\n" + errors.map((error) => `- ${error}`).join("\n"));
  process.exitCode = 1;
} else {
  console.log(`Verificação estática concluída: ${files.length} arquivos TS/JS/CSS examinados; sintaxe e imports locais válidos.`);
}
