import { posix, relative } from "node:path";

type Report = {
  filePath: string;
  source?: string;
  messages: { ruleId: string | null; message: string; line: number; column: number; endLine: number; endColumn: number }[];
};

export function lintOutput(result: { exitCode: number | null; stdout: Buffer; stderr: Buffer }, allowDiagnostics = false) {
  const { exitCode, stdout, stderr } = result;
  if (exitCode === null) throw Error("Lint process terminated before completion");
  if (exitCode !== 0 && !(allowDiagnostics && exitCode === 1))
    throw Error("Lint failed (" + exitCode + ") " + stdout.toString() + stderr.toString());
  if (!stdout.length) throw Error("Lint produced no report");
  return stdout.toString();
}

const ts = new Bun.Transpiler({ loader: "ts" });

// The transpiler drops type-only dependencies, and scanning source text also
// matches comments and strings. Ask Bun's TypeScript parser for the locations
// of module specifiers. Leave ordinary lint diagnostics to bun run check.
export function* imports(path: string, source?: string) {
  const selectors = [
    "ImportDeclaration", "ExportNamedDeclaration", "ExportAllDeclaration", "TSImportType",
    "TSExternalModuleReference",
  ].map(node => node + " > Literal");
  // Parse the whole argument so TS assertions do not hide a literal.
  selectors.push("ImportExpression", "CallExpression[callee.name=require]");
  const args = source === undefined ? [path] : ["--stdin", "--stdin-filename=" + path];
  const result = Bun.spawnSync([process.execPath, "lint", "--format=json", "--no-inline-config",
    "--rule", "no-restricted-syntax: " + JSON.stringify(["warn", ...selectors]), ...args],
    source === undefined ? {} : { stdin: Buffer.from(source) });
  const reports: Report[] = JSON.parse(lintOutput(result, true));
  if (!reports.length) throw Error("Lint examined no files in " + path);
  for (const report of reports) {
    const file = relative(".", report.filePath).replaceAll("\\", "/");
    const lines = report.source?.split("\n");
    for (const { ruleId, message, line, column, endLine, endColumn } of report.messages) {
      if (!ruleId) throw Error(`${file}:${line} ${message}`);
      if (ruleId !== "no-restricted-syntax") continue;
      // Decode the literal as JavaScript, including escape sequences.
      const chunk = lines?.slice(line - 1, endLine);
      if (!chunk?.length) throw Error(`${file}:${line} missing import specifier`);
      chunk[chunk.length - 1] = chunk.at(-1)!.slice(0, endColumn - 1);
      const expression = chunk.join("\n").slice(column - 1);
      const literal = /^["'`]/.test(expression);
      const specifier = ts.scanImports(literal ? `import(${expression})` : expression)[0]?.path;
      if (literal && !specifier) throw Error(`${file}:${line} missing import specifier`);
      if (!specifier) continue; // A computed path has no static target.
      const target = specifier.startsWith(".") ? posix.join(posix.dirname(file), specifier.replaceAll("\\", "/")) : undefined;
      yield { file, specifier, target };
    }
  }
}
