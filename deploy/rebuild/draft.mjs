// Only the disposable compiler sees this source. Nothing from the caller decides a path, a build
// option, the client, the manifest or the dependencies. Never import or execute a submitted module.
import { cp, writeFile } from "node:fs/promises";
import ts from "typescript";

const files = ["App.tsx", "es.ts", "logic.ts", "data.ts"];
const imports = ["react", "@oiksys/ui", "@oiksys/client", "lucide-react", "./es", "./logic", "./data", "./page"];
const why = message => { throw new Error(message); };

function inspect(file, text) {
  if (typeof text !== "string" || Buffer.byteLength(text) > 32768 || text.includes("\0")) why("Send source text up to 32768 bytes per file.");
  if (/(@jsx|@ts-|<reference\s|(?:url|image-set)\s*\(|sourceMappingURL|@plugin|@config|@import)/i.test(text))
    why(file + ": no compiler directives, external assets or CSS imports.");
  const source = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true);
  function visit(node) {
    const reject = detail => why(file + ":" + (1 + source.getLineAndCharacterOfPosition(node.getStart()).line) + " " + detail);
    if ((ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) && node.moduleSpecifier
      && (!imports.includes(node.moduleSpecifier.text) || node.attributes)) reject("Import only " + imports.join(", "));
    if (ts.isImportEqualsDeclaration(node) || ts.isImportTypeNode(node) || ts.isMetaProperty(node) ||
      node.kind === ts.SyntaxKind.ImportKeyword || ts.isIdentifier(node) &&
      ["require", "process", "Worker", "SharedWorker", "eval", "Function", "fetch", "XMLHttpRequest", "WebSocket", "localStorage", "indexedDB"].includes(node.text))
      reject("Use only static imports and the documented hooks. No network or storage.");
    // Check before optimisation. A compiler can erase even an empty endless loop.
    if (ts.isIterationStatement(node, false)) reject("Use array methods over bounded data instead of loops.");
    ts.forEachChild(node, visit);
  }
  visit(source);
}

// One fixed light tool prepared with this release of the kit. The portal gives it only invented reads.
export async function stage() {
  let input = "";
  process.stdin.setEncoding("utf8");
  for await (const chunk of process.stdin) {
    input += chunk;
    if (input.length > 200000) why("Source too large.");
  }
  const sources = JSON.parse(input);
  if (!sources["App.tsx"] || !sources["es.ts"] || Object.keys(sources).some(file => !files.includes(file)))
    why("Send App.tsx and es.ts. Optional files are logic.ts and data.ts.");
  await cp("/app/draft", ".", { recursive: true });
  for (const [file, text] of Object.entries(sources)) {
    inspect(file, text);
    await writeFile("src/" + file, text, { flag: "wx" });
  }
}

export function check() {
  const { config } = ts.readConfigFile("tsconfig.json", ts.sys.readFile);
  const { fileNames, options } = ts.parseJsonConfigFileContent(config, ts.sys, process.cwd());
  const program = ts.createProgram(fileNames, options);
  // Check every submitted file and main.tsx against the release's types. Rechecking the
  // internals of all the unchanged kit components on every request tripled this step.
  const errors = program.getSourceFiles().filter(file => file.fileName.startsWith("/work/tool/src/"))
    .flatMap(file => [...program.getSyntacticDiagnostics(file), ...program.getSemanticDiagnostics(file)]);
  if (errors.length) why(errors.slice(0, 4).map(({ file, start, messageText }) =>
    (file ? file.fileName.split("/").pop() + ":" + (1 + file.getLineAndCharacterOfPosition(start ?? 0).line) + " " : "") +
    ts.flattenDiagnosticMessageText(messageText, " ")).join("\n"));
}
