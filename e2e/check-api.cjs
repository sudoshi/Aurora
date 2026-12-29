/** Compare the SPA's Axios calls to the independently generated Laravel spec.
 * Template substitutions represent one dynamic segment. AI catch-all routes
 * are checked against FastAPI separately by the container contract suite.
 */
const ts = require("typescript");
const fs = require("node:fs");
const path = require("node:path");
const { parse } = require("yaml");

const root = path.resolve(__dirname, "..");
const source = path.join(root, "frontend", "src");
const doc = parse(fs.readFileSync(path.join(root, "backend/public/docs/openapi.yaml"), "utf8"));
const verbs = new Set(["get", "post", "put", "patch", "delete"]);
const normalize = (s) => s.split(/[?#]/)[0].replace(/\{[^/{}]*\}/g, "{}").replace(/\/$/, "");
const namedRoutes = new Set();
for (const [uri, entry] of Object.entries(doc.paths)) {
  for (const verb of Object.keys(entry).filter(v => verbs.has(v))) {
    namedRoutes.add(verb + " " + normalize(uri));
  }
}
const calls = [], failures = [], ai = new Set();
for (const relative of fs.readdirSync(source, {recursive: true}).sort()) {
  if (!/\.tsx?$/.test(relative) || relative.includes("__tests__") || /\.(test|spec)\./.test(relative)) continue;
  const file = path.join(source, relative);
  const code = fs.readFileSync(file, "utf8");
  if (!code.includes("api-client")) continue;
  const ast = ts.createSourceFile(file, code, ts.ScriptTarget.Latest, true);
  const aliases = new Set();
  const constants = new Map();
  for (const line of ast.statements) {
    if (ts.isImportDeclaration(line) && line.moduleSpecifier.text?.endsWith("/api-client") && line.importClause?.name) {
      aliases.add(line.importClause.name.text);
    }
    if (ts.isVariableStatement(line) && line.declarationList.flags & ts.NodeFlags.Const) {
      for (const item of line.declarationList.declarations) {
        if (item.initializer && ts.isStringLiteralLike(item.initializer)) {
          constants.set(item.name.getText(ast), item.initializer.text);
        }
      }
    }
  }
  function resolve(node) {
    if (ts.isStringLiteralLike(node)) return node.text;
    if (ts.isIdentifier(node)) {
      for (let parent = node.parent; parent; parent = parent.parent) {
        if (!ts.isBlock(parent)) continue;
        for (const line of parent.statements) {
          if (line.end >= node.pos) break;
          if (!ts.isVariableStatement(line) || !(line.declarationList.flags & ts.NodeFlags.Const)) continue;
          const item = line.declarationList.declarations.find(d => d.name.getText(ast) === node.text);
          if (item?.initializer) return resolve(item.initializer);
        }
      }
      return constants.get(node.text);
    }
    if (ts.isConditionalExpression(node)) {
      const values = [resolve(node.whenTrue), resolve(node.whenFalse)];
      if (values.every(value => value === "" || value?.startsWith("?"))) return "";
    }
    if (ts.isTemplateExpression(node)) {
      return node.head.text + node.templateSpans.map(span =>
        (resolve(span.expression) ?? "{}") + span.literal.text
      ).join("");
    }
    if (ts.isBinaryExpression(node) && node.operatorToken.kind === ts.SyntaxKind.PlusToken) {
      return (resolve(node.left) ?? "{}") + (resolve(node.right) ?? "{}");
    }
  }
  function visit(node) {
    if (ts.isCallExpression(node) && ts.isPropertyAccessExpression(node.expression) &&
        aliases.has(node.expression.expression.getText(ast)) && verbs.has(node.expression.name.text)) {
      const verb = node.expression.name.text, url = resolve(node.arguments[0]);
      const context = relative + ":" + (ast.getLineAndCharacterOfPosition(node.getStart()).line + 1);
      if (!url?.startsWith("/")) {
        failures.push(context + " unresolved " + node.arguments[0].getText(ast));
      } else {
        const uri = normalize("/api" + url);
        const route = verb + " " + uri;
        calls.push(route);
        if (uri.startsWith("/api/ai/") && namedRoutes.has(verb + " /api/ai/{}")) ai.add(route);
        else if (!namedRoutes.has(route)) failures.push(context + " " + route);
      }
    }
    ts.forEachChild(node, visit);
  }
  visit(ast);
}
if (calls.length === 0 || failures.length) {
  console.error(failures.join("\n") || "No API calls found");
  process.exit(1);
}
if (process.argv.includes("--ai")) console.log(JSON.stringify([...ai].sort()));
else console.log("Matched " + calls.length + " frontend calls, including " + ai.size + " distinct FastAPI paths.");
