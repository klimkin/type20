import assert from "node:assert/strict";
import { test } from "bun:test";
import { readFileSync, readdirSync } from "node:fs";
import { compile } from "type20/herolab";
import * as core from "type20/core";
import * as pf1 from "type20/pf1";
import { lower } from "../src/patterns/plan";
import { draw, modifier, select, spellAdjustment } from "../src/dsl";
import training from "../examples/training";
import probe from "../diagnostics/probe";
import harrowing from "../rules/harrowing";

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

function imports(source: string) {
  // Include type-only imports, which the transpiler erases.
  return Array.from(source.matchAll(/\b(?:from\s+|import\s*(?:\(\s*)?|require\s*\(\s*)["']([^"']+)["']/g), m => m[1]!);
}

test("the bonus item preset consumes only public APIs", () => {
  for (const file of readdirSync("src/pf1/bonus-items"))
    for (const path of imports(readFileSync("src/pf1/bonus-items/" + file, "utf8")))
      assert.match(path, /^(?:type20\/(?:core|pf1)|\.\/[\w-]+)$/, file);
});

test("the Pathfinder primitives do not import the bonus item pattern", () => {
  for (const file of readdirSync("src/pf1", { recursive: true, encoding: "utf8" })) {
    if (file.endsWith(".ts"))
      assert.doesNotMatch(readFileSync("src/pf1/" + file,"utf8"), /["'][^"']*\/bonus-items(?:\/|["'])/, file);
  }
});

test("core and Pathfinder provide distinct authoring tools", () => {
  assert.deepEqual(Object.keys(core).filter(key => Object.hasOwn(pf1,key)), []);
  assert.equal(typeof pf1.add, "function");
  assert.equal("records" in pf1, false);
  assert.equal(typeof core.program.on, "function");
});

test("the compiler and generic DSL stay independent of game data and rules", () => {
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
    assert.doesNotMatch(source, /alignment|bonluck|AdjSpell|AdjConfer|PolyAllow|pIsOn|pDuration|BaseRace/i, file);
    assert.doesNotMatch(source, /pf1\/|\/pf1["']/i, file);
    if (file.startsWith("src/compiler/")) {
      for (const specifier of imports(source))
        assert.match(specifier, /^(?:node:|\.\/[\w-]+$)/, file + " imports " + specifier);
    }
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
