import { existsSync } from "node:fs";
import { mkdir, mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { buildCatalog } from "type20/simulator/build";
import trials from "../diagnostics/bonus-totals";

const browser = [
  process.env.TYPE20_BROWSER, Bun.which("chromium"), Bun.which("google-chrome"),
  "C:/Program Files/Google/Chrome/Application/chrome.exe",
  "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe",
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
].find(path => path && existsSync(path));
if (!browser) throw Error("Set TYPE20_BROWSER to a Chromium executable.");

const dir = await mkdtemp(join(tmpdir(), "type20-offline-"));
const file = (name: string) => join(dir, name);
try {
  const pkg = file("node_modules/type20");
  await mkdir(pkg, { recursive: true });
  const archive = file("type20.tgz");
  await Bun.$`bun pm pack --ignore-scripts --filename ${archive}`.quiet();
  await Bun.$`tar -xf ${archive} -C ${pkg} --strip-components 1`;
  const rules = buildCatalog("offline", trials);
  await Bun.write(file("case.ts"), `
    import { createSimulator } from "type20/simulator";
    const rules = ${JSON.stringify(rules)};
    const { evaluate } = createSimulator(rules);
    const character = { skills: { skStealth: { base: 0 } }, saves: { svWill: 0, svFort: 0, svRef: 0 },
      scores: { aWIS: 10, aCON: 10, aDEX: 10 }, speed: 30, initiative: 0, concentration: 0 };
    const entries = ${JSON.stringify(trials.map(({ id }) => ({ id })))};
    const rows = entries.map((_, index) => {
      const request = { character, entries: entries.slice(0, index + 1) };
      const before = JSON.stringify({ rules, request });
      const result = evaluate(request);
      if (result.diagnostics.length || JSON.stringify(result) !== JSON.stringify(evaluate(request)) ||
          before !== JSON.stringify({ rules, request })) throw Error("Replay failed");
      const { fields, totals } = result;
      return [fields.skStealth, totals.skStealth.value, fields.svWill, totals.svWill.value];
    });
    document.body.textContent = JSON.stringify(rows);
  `);
  const build = await Bun.build({ entrypoints: [file("case.ts")], target: "browser", format: "iife", metafile: true });
  if (!build.success || build.outputs.length !== 1) throw new AggregateError(build.logs, "Browser build failed");
  for (const path of Object.keys(build.metafile!.inputs)) {
    if (!path.endsWith("case.ts") && !path.replaceAll("\\", "/").includes("type20/src/simulator/"))
      throw Error("Unexpected browser dependency: " + path);
  }
  const bundle = await build.outputs[0]!.text();
  await Bun.write(file("test.html"), `<!DOCTYPE html>
    <meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline'">
    <body><script>window.onerror = message => document.body.textContent = message;</script>
    <script>${bundle.replaceAll(/<\/script/gi, "<\\/script")}</script>`);
  const run = Bun.spawnSync([browser, "--headless", "--disable-background-networking", "--no-first-run",
    "--host-resolver-rules=MAP * ~NOTFOUND", "--user-data-dir=" + file("profile"),
    "--dump-dom", pathToFileURL(file("test.html")).href], { timeout: 30000 });
  const body = /<body>([^<]*)<\/body>/.exec(run.stdout.toString())?.[1];
  // docs/bonus-verification.md, Skill and save reads, all four live rows.
  if (run.exitCode !== 0 || body !== "[[2,2,2,2],[9,9,11,11],[9,14,11,15],[9,14,11,13]]")
    throw Error("Offline replay failed: " + body + " " + run.stderr.toString().slice(-500));
  console.log("A1 offline packaged browser replay passed", body);
} finally {
  await rm(dir, { recursive: true, force: true, maxRetries: 5 });
}
