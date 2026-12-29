import assert from "node:assert/strict";
import { test } from "bun:test";
import { readFileSync, readdirSync } from "node:fs";
import { compile } from "type20/herolab";
import * as core from "type20/core";
import * as pf1 from "type20/pf1";
import { lower } from "../src/patterns/plan";
import { draw, modifier, select } from "../src/dsl";
import { spellAdjustment } from "type20/pf1";
import training from "../examples/training";
import probe from "../diagnostics/probe";
import harrowing from "../rules/harrowing";
import { exports as entryPoints } from "../package.json";
import { imports, lintOutput } from "./imports";

const base = { id: "pTrial", source: { name: "Trial & test" }, endWhen: "manual" } as const;
const target = { key: "T", label: "Trial", picks: ["Example"] };
const change = modifier({ key: "G", label: "+7", delta: 7, field: "TestBonus", operation: "add" });
const once = { target, effect: change.consumable() };
const always = { target, effect: change.persistent() };
const check = pf1.adjustment({ id: "pT20Check", name: probe.source.name, effects: [pf1.title("Trial")] });

test("a bundle shares one build marker and guards generated IDs and visibility tags", () => {
  assert.throws(() => compile([]), /Empty/);
  assert.equal(compile([probe]), compile(probe));
  const revision = (name: string) =>
    compile([probe, { ...training, source: { name } }]).match(/debug "T20 (\w+) /)?.[1];
  assert.notEqual(revision("A"), revision("B"));
  assert.throws(() => compile([probe, check]), /Duplicate thing/);
  assert.throws(() => compile([probe, { ...check, id: "pT20CheckA" }]), /Duplicate thing/);
  assert.throws(() => compile([training, { ...check, id: "pT20Drill1" }]), /Duplicate thing/);
  const layout = { childPrefix: "pOther", tagPrefix: "pT20Drill", labelPrefix: "#" };
  assert.throws(() => compile([training, { ...training, id: "pOther", layout }]), /Duplicate Custom tag/);
  const reference = { name: 'bad"name', level: 3, school: "Divination" };
  assert.throws(() => compile({ ...training, source: { name: "Test", reference } }), /Unsafe/);
});

test("shared code, including PF1, has no Harrowing data or rule imports", () => {
  const ruleDetails = /harrow|pTsH9Rows|TsHslot|TsHrow|\bcrown\b|\/rules[/"']/i;
  for (const file of readdirSync("src", { recursive: true, encoding: "utf8" })) {
    if (!file.endsWith(".ts")) continue;
    assert.doesNotMatch(file, ruleDetails);
    assert.doesNotMatch(readFileSync(`src/${file}`, "utf8"), ruleDetails, file);
  }
});

// Edges between layers, including references in public type signatures.
// The bonus item preset is a client of the public API even though it ships
// alongside the Pathfinder primitives.
const pf1Dependencies = ["compiler", "patterns", "program", "adjustment", "dsl"];
const dependencies: Record<string, readonly string[]> = {
  compiler: [],
  patterns: ["compiler", "dsl"],
  program: ["compiler", "pf1"],
  adjustment: ["compiler", "program", "pf1"],
  dsl: ["compiler", "patterns"],
  core: ["compiler", "patterns", "program", "dsl"],
  pf1: pf1Dependencies,
  "pf1-entry": ["pf1", ...pf1Dependencies],
  herolab: ["compiler", "patterns", "pf1", "dsl", "adjustment"],
  explain: ["compiler", "pf1", "adjustment", "herolab"],
  cli: ["herolab", "explain"],
  "simulator-build": ["herolab", "simulator"],
};

// Public entry points can use implementation modules, never the reverse.
const pf1Entries = new Set(Object.values(entryPoints).filter(path => path.startsWith("./src/pf1/"))
  .map(path => path.slice(2).replace(/(?:\/index)?\.ts$/, "")));

function layer(file?: string) {
  if (!file?.startsWith("src/")) return;
  if (/^src\/pf1\/bonus-items(?:\/|$)/.test(file)) return "preset";
  const module = file.replace(/\.[jt]s$/, "").replace(/\/index$/, "");
  if (pf1Entries.has(module)) return "pf1-entry";
  return file.split("/")[1]!.replace(/\.[jt]s$/, "");
}

function checkLayers(path: string, source?: string) {
  for (const { file, specifier, target } of imports(path, source)) {
    const from = layer(file)!, to = layer(target);
    if (from === "simulator-build" && specifier === "saxes") continue;
    if (from === "simulator" && to !== "simulator") throw Error(`${file} imports ${specifier}`);
    if (from === "preset") {
      if (to === "preset" || specifier === "type20/core" || specifier === "type20/pf1") continue;
    } else if (specifier.startsWith("node:") || (to && dependencies[from]?.includes(to)) ||
      (to === from && from !== "pf1-entry")) continue;
    throw Error(`${file} imports ${specifier}`);
  }
}

test("source dependencies point toward the compiler and away from entry points and presets", () => {
  checkLayers("src");
  // This set must be closed under dependencies, even when a new
  // intermediate layer gets permission to reach Pathfinder.
  const generic = new Set(["compiler","patterns","dsl"]);
  for (const layer of generic)
    for (const edge of dependencies[layer]!)
      assert(generic.has(edge), layer + " can reach " + edge);
});

test("lint checks fail closed on an interrupted process or missing report", () => {
  const result = { stdout: Buffer.from("[]"), stderr: Buffer.alloc(0) };
  for (const allowDiagnostics of [true, false]) {
    for (const exitCode of [null, 2])
      assert.throws(() => lintOutput({ ...result, exitCode }, allowDiagnostics), /Lint/);
    assert.throws(() => lintOutput({ ...result, exitCode: 0, stdout: Buffer.alloc(0) }, allowDiagnostics), /no report/);
  }
});

// Each fixture runs a separate Bun lint process. Give each its own
// deadline and report the exact syntax that crossed a layer boundary.
for (const path of ["./custom-forms", "./custom-forms.ts", "./index.js", "../pf1"])
  test("PF1 modules cannot import the entry point " + path, () => {
    assert.throws(() => checkLayers("src/pf1/timing.ts", `import type * as T from "${path}"`), /timing.ts imports/);
  });

for (const [file, code, error] of [
  ["src/patterns/plan.ts", 'export * from "../herolab"', /plan.ts imports ..\/herolab/],
  ["src/compiler/queries.ts", 'export type X = import("../pf1").Action', /imports ..\/pf1/],
  ["src/pf1/bonus-items/index.ts", 'export type * from "../index"', /imports ..\/index/],
] as const) test(file + " rejects " + code, () => {
  assert.throws(() => checkLayers(file, code), error);
});

for (const code of [
  'import "../cli"', 'await import("../cli" as const)', 'require(("../cli" satisfies string)!)',
  'await import(\n  `../cli` as\n  const\n)', 'require("../cli")',
]) test("PF1 rejects " + JSON.stringify(code), () => {
  assert.throws(() => checkLayers("src/pf1/timing.ts", code), /timing.ts imports ..\/cli/);
});

test("source boundaries allow ordinary strings and same-layer type exports", () => {
  checkLayers("src/pf1/timing.ts", 'const label = "../cli" as const');
  checkLayers("src/compiler/sub/queries.ts", 'export type * from "../program"');
});

test("core and Pathfinder provide distinct authoring tools", () => {
  assert.deepEqual(Object.keys(core).filter(key => Object.hasOwn(pf1,key)), []);
  assert.equal(typeof pf1.add, "function");
  for (const key of ["records", "societyExcluded", "bodySlots", "tagMax", "definitionValue", "replaceBaseAttack"])
    assert.equal(key in pf1, false, key);
  assert.equal(typeof core.program.on, "function");
});

test("the compiler and generic DSL stay independent of game data and rules", () => {
  const ids = new Set([
    ...Object.values(pf1.checks).flatMap(check => "picks" in check ? check.picks : []),
    ...Object.values(pf1).flatMap(table => typeof table === "object" && table !== null
      ? Object.values(table).flatMap(record => record && typeof record === "object" &&
        "recordType" in record && "id" in record && typeof record.id === "string" ? [record.id] : []) : []),
  ]);
  assert(ids.has("svWill") && ids.has("skDisguise"));
  const files = [
    "src/core.ts",
    "src/dsl.ts",
    "src/cli.ts",
    ...["src/patterns","src/compiler"].flatMap(dir =>
      readdirSync(dir, { recursive: true, encoding: "utf8" })
        .filter(f => f.endsWith(".ts")).map(f => dir + "/" + f.replaceAll("\\","/"))),
  ];
  for (const file of files) {
    const source = readFileSync(file,"utf8");
    for (const token of source.match(/\b\w+\b/g) ?? [])
      assert(!ids.has(token), file + " contains " + token);
    assert.doesNotMatch(source, /alignment|bonluck|AdjSpell|AdjConfer|PolyAllow|pIsOn|pDuration|BaseRace/i, file);
  }
  assert.doesNotMatch(
    compile(training),
    /harrow|alignment|crown|bonluck|random\(|SpInfo|BonMorale,hero.child\[Attack\]/i,
  );
});

test("adjustment names are escaped in XML and validated for scripts", () => {
  const build = (name: string, id = "pTest") => compile(pf1.adjustment({ id, name, effects: [pf1.title("Trial")] }));
  assert.match(build("A & B"), /name="A &amp; B"/);
  assert.throws(() => build("Bad ID", "1"), /Invalid Hero Lab ID/);
  assert.throws(() => build('Bad "name"'), /Unsafe script literal/);
});

test("the probe traces only the selected check and identifies the generated build", () => {
  const xml = compile(probe);
  const traces = xml.match(/debug "T20 [a-f0-9]{8} pT20Check /g);
  assert.equal(traces?.length, 3);
  assert.equal(new Set(traces).size, 1);
  assert.equal(compile(probe), xml);
  assert.equal(xml.match(/<bootstrap /g)?.length, 3);
  assert.equal(xml.match(/compset="InPlay"/g)?.length, 1);
  assert.equal(xml.match(/compset="SelectHelp"/g)?.length, 2);
  assert.doesNotMatch(xml, /hero\.|#applybonus|random\(|Harrowing|<editthing|notify /);
  for (const rule of [check, training, harrowing]) assert.doesNotMatch(compile(rule), /\bdebug "/);
});

test("same calculation supports both lifetimes without a second modifier", () => {
  const plan = lower(spellAdjustment({ ...base, onAdd: [once, always] }));
  assert.equal(plan.mods.length, 1);
  assert.deepEqual(plan.cases, [{ tags: [], input: "DRAW", keys: "TGTG", flags: "NP" }]);
});

test("independent ten-row sample, escaping and positive additive effect", () => {
  const xml = compile(
    spellAdjustment({ ...base, onAdd: draw(Array(12).fill(0), 10, { replacement: false }).map(() => once) }),
  );
  assert.equal(xml.match(/<bootstrap /g)?.length, 10);
  assert.match(xml, /Trial &amp; test/);
  assert.match(xml, /hero.child\[Example\].field\[TestBonus\].value \+= 7/);
});

test("mixed fixed rows and symbolic guards select independent lifetimes", () => {
  const effect = select([
    { tags: ["State.Day"], effect: once.effect },
    { tags: ["State.Night"], effect: always.effect },
  ]);
  const plan = lower(spellAdjustment({ ...base, onAdd: [once, { target, effect }] }));
  assert.deepEqual(
    plan.cases.map((c) => c.flags),
    ["NN", "NP"],
  );
});

test("direct builds refuse missing tracker prompts and incomplete selection hints", () => {
  const branches = [{ tags: ["State.Day"], effect: once.effect }];
  const build = (effect: ReturnType<typeof select>) =>
    compile(spellAdjustment({ ...base, onAdd: [{ target, effect }] }));
  // @ts-expect-error A handcrafted selector has no default prompt.
  assert.throws(() => build({ branches }), /prompt/);
  // @ts-expect-error Both hints are required.
  assert.throws(() => build(select(branches, "Check day", { missing: "Choose" })), /choice/);
  // @ts-expect-error A falsy argument must not silently remove hints.
  assert.throws(() => build(select(branches, "Check day", false)), /hints/);
  assert.doesNotThrow(() => build(select(branches)));
});

test("invalid definitions fail before writing XML", () => {
  const build = (onAdd: Parameters<typeof spellAdjustment>[0]["onAdd"]) =>
    compile(spellAdjustment({ ...base, onAdd }));
  assert.throws(() => build(draw([once], 2, { replacement: false }).map((x) => x)), /count/);
  assert.throws(() => build(Array(11).fill(once)), /budget/);
  assert.throws(
    () => build([once, { ...once, target: { ...target, label: "Another" } }]),
    /Conflicting/,
  );
  assert.throws(() => build([once, { target, effect: { ...once.effect, delta: 2 } }]), /Conflicting/);
  // @ts-expect-error A selector must have a branch.
  assert.throws(() => build([{ target, effect: select([]) }]), /Empty selector/);
  assert.throws(() => build([{ ...once, target: { ...target, label: 'bad"label' } }]), /literal/);
});

test("preserve master ID and draw encoding when adding the pooled layout", () => {
  const plan = lower(harrowing);
  assert.equal(plan.id, "pT20Harrow");
  assert.equal(plan.prefix, "T20Ha");
  assert.equal(plan.n, 9);
  assert.equal(plan.poolSize, 54);
  assert.equal(plan.cases.length, 12);
  assert.equal(plan.cases[0]?.keys.slice(0, 18), "A2A1A1A1A1A1A1A1A-");
});

test("symbolic names cannot collide with reserved legacy codes or ambiguous pairs", () => {
  const pair = (check: string,key: string) => ({
    target: { ...target,key: check },effect: { ...once.effect,key },
  });
  const plan = lower(spellAdjustment({ ...base,onAdd: [pair("fire","wall"),pair("firew","all"),pair("A","A")] }));
  assert.notEqual(plan.pairKey("fire","wall"),plan.pairKey("firew","all"));
  assert.equal(plan.pairKey("A","A"),"AA");
  assert.equal(plan.cases[0]!.keys.length,6);
});

test("unknown modifier options cannot disappear in helpers or hand-written rows", () => {
  const baseModifier = { key: "A", label: "Accuracy", operation: "add", field: "Bonus", delta: 2 } as const;
  const typo = { ...baseModifier, delat: 3 };
  assert.throws(() => core.modifier(typo), /Unknown option: delat/);
  for (const lifetime of ["persistent", "consumable"] as const) {
    const effect = { ...typo, lifetime };
    assert.throws(() => compile(spellAdjustment({ ...base, onAdd: [{ target, effect }] })), /Unknown option: delat/);
  }
});
