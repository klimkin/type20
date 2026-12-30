import { existsSync } from "node:fs";
import { mkdir, mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { coreProgression, coreSpells } from "type20/simulator/core";
import { buildRulesPackage } from "type20/simulator/build";
import effects from "../diagnostics/companion-effects";
import foretell from "../rules/foretell";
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
  const rules = buildRulesPackage({ revision: "offline", progression: coreProgression, spells: coreSpells }, trials, effects, foretell);
  await Bun.write(file("case.ts"), `
    import { createSimulator, damage, elapse, guidance } from "type20/simulator";
    const rules = ${JSON.stringify(rules)};
    const { evaluate, spells } = createSimulator(rules);
    const request = { build: { scores: { aSTR: 10, aDEX: 10, aCON: 10, aINT: 16, aWIS: 10, aCHA: 10 },
      levels: Array.from({ length: 8 }, () => ({ class: "Wizard", roll: 3 })), speed: 30 }, entries: [] };
    const mage = spells(request, { id: "mage", actor: "pc", class: "Wizard", bond: "object", preparations: [],
      books: [{ id: "book", pages: 100, accessible: true, spells: ["arcaneEye"] }] });
    const start = mage.cast({ instance: "eye", via: { kind: "bond", spell: "arcaneEye" }, targets: ["pc"] });
    const mid = elapse(start,40);
    if (mid.costs.length || mid.pending.remaining !== 60 || guidance(mid,"pc").some(a => a.available))
      throw Error("Pending cast replay failed");
    const done = elapse(JSON.parse(JSON.stringify(mid)),90);
    if (done.effects[0].remaining !== 50 || done.costs.length !== 1) throw Error("Duration replay failed");
    const wound = damage({ hp: 40, maximum: 40, constitution: 12 },
      [{ instance: "ward", kind: "protection", energy: "fire", remaining: 12 }], { amount: 17, energy: "fire" });
    if (wound.health.hp !== 35 || wound.effects.length) throw Error("Ward replay failed");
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
    // docs/simulator-calibration.md, A3. The final column is the Druid tab's resistance check.
    const columns = ["ac","touch","flatFooted","speed","Attack","svRef","Initiative","concentration","resistance:Druid"];
    const live = [
      [10,10,10,30,0,0,0,1,1], [14,10,14,30,0,0,0,1,1],
      [9,9,9,15,-1,-1,0,1,1], [13,9,13,15,-1,-1,0,1,1],
      [10,10,10,30,2,2,2,1,3], [14,10,14,30,2,2,2,1,3],
      [9,9,9,15,1,1,2,1,3], [13,9,13,15,1,1,2,1,3],
    ];
    const druid = { ...character, scores: { ...request.build.scores, aINT: 10 }, classes: { Druid: 1 }, concentration: 1 };
    for (const mask of [0,1,2,3,4,5,6,7,0]) {
      const entries = ["pT20Mage","pT20Slow","pT20FtlA"].flatMap((id,i) => mask & (1 << i) ? [{id}] : []);
      const sample = { character: druid, entries };
      const native = evaluate(sample);
      const imported = Object.fromEntries(columns.map((field,i) => {
        const { value, sources } = native.totals[field];
        if (value !== live[mask][i]) throw Error("A3 row " + mask + " " + field + " got " + value);
        return [field,{ value, includes: [...new Set(sources.map(s => s.instance))] }];
      }));
      const same = evaluate({ ...sample, imported });
      const cleared = evaluate({ ...sample, entries: [], imported });
      for (const field of columns) {
        if (same.totals[field].status !== "imported" || same.totals[field].value !== imported[field].value ||
          cleared.totals[field].status !== (imported[field].includes.length ? "unresolved" : "imported"))
          throw Error("A3 import mismatch " + mask + " " + field);
      }
    }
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
  console.log("A1, A3, advancement, C4 and D7 offline packaged browser replay passed", body);
} finally {
  await rm(dir, { recursive: true, force: true, maxRetries: 5 });
}
