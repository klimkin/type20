import { posix, relative } from "node:path";

type Report = {
  filePath: string;
  source?: string;
  messages: { ruleId: string | null; message: string; line: number; column: number; endColumn: number }[];
};

const ts = new Bun.Transpiler({ loader: "ts" });

// The transpiler drops type-only dependencies, and scanning source text also
// matches comments and strings. Ask Bun's TypeScript parser for the locations
// of module specifiers. Leave ordinary lint diagnostics to bun run check.
export function* imports(path: string, source?: string) {
  const selectors = [
    "ImportDeclaration", "ExportNamedDeclaration", "ExportAllDeclaration", "TSImportType",
    "ImportExpression", "TSExternalModuleReference", "CallExpression[callee.name=require]",
  ].map(node => node + " > Literal");
  selectors.push(":matches(ImportExpression, CallExpression[callee.name=require]) > TemplateLiteral[expressions.length=0]");
  const args = source === undefined ? [path] : ["--stdin", "--stdin-filename=" + path];
  const result = Bun.spawnSync([process.execPath, "lint", "--format=json", "--no-inline-config",
    "--rule", "no-restricted-syntax: " + JSON.stringify(["warn", ...selectors]), ...args],
    source === undefined ? {} : { stdin: Buffer.from(source) });
  if (result.exitCode === null || result.exitCode > 1 || !result.stdout.length) throw Error(result.stderr.toString());
  const reports: Report[] = JSON.parse(result.stdout.toString());
  for (const report of reports) {
    const file = relative(".", report.filePath).replaceAll("\\", "/");
    const lines = report.source?.split("\n");
    for (const { ruleId, message, line, column, endColumn } of report.messages) {
      if (!ruleId) throw Error(`${file}:${line} ${message}`);
      if (ruleId !== "no-restricted-syntax") continue;
      // Decode the literal as JavaScript, including escape sequences.
      const literal = lines?.[line - 1]?.slice(column - 1, endColumn - 1);
      const specifier = ts.scanImports(`import(${literal})`)[0]?.path;
      if (!specifier) throw Error(`${file}:${line} missing import specifier`);
      const target = specifier.startsWith(".") ? posix.join(posix.dirname(file), specifier.replaceAll("\\", "/")) : undefined;
      yield { file, specifier, target };
    }
  }
}
