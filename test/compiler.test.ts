import assert from "node:assert/strict";
import { hash } from "node:crypto";
import { readFileSync, readdirSync } from "node:fs";
import test from "node:test";
import { compile } from "../src/compiler";
import { lower } from "../src/compiler/plan";
import { drawOnce, modifier, select, spellAdjustment } from "../src/dsl";
import training from "../examples/training";
import harrowing from "../rules/harrowing";

const base = { id: "pTrial", source: { name: "Trial & test" }, endWhen: "manual" } as const;
const target = { key: "T", label: "Trial", picks: ["Example"] };
const change = modifier({ key: "G", label: "+7", delta: 7, field: "TestBonus", operation: "add" });
const once = { target, effect: change.consumable() };
const always = { target, effect: change.persistent() };

test("shared code, including PF1, has no Harrowing data or rule imports", () => {
  const ruleDetails = /harrow|pTsH9Rows|TsHslot|TsHrow|\bcrown\b|\/rules[/"']/i;
  for (const file of readdirSync("src", { recursive: true, encoding: "utf8" })) {
    if (!file.endsWith(".ts")) continue;
    assert.doesNotMatch(file, ruleDetails);
    assert.doesNotMatch(readFileSync(`src/${file}`, "utf8"), ruleDetails, file);
  }
});

test("compiler and DSL have no game data or rule dependencies", () => {
  const files = [
    "src/dsl.ts",
    "src/cli.ts",
    ...readdirSync("src/compiler").map((f) => "src/compiler/" + f),
  ];
  for (const file of files) {
    assert.doesNotMatch(readFileSync(file, "utf8"), /alignment|bonluck|pf1\/|\/pf1["']/i, file);
  }
  assert.doesNotMatch(
    compile(training),
    /harrow|alignment|crown|bonluck|random\(|SpInfo|BonMorale,hero.child\[Attack\]/i,
  );
});

test("same calculation supports both lifetimes without a second modifier", () => {
  const plan = lower(spellAdjustment({ ...base, onAdd: [once, always] }));
  assert.equal(plan.mods.length, 1);
  assert.deepEqual(plan.cases, [{ tags: [], input: "DRAW", keys: "TGTG", flags: "NP" }]);
});

test("independent ten-row sample, escaping and positive additive effect", () => {
  const xml = compile(
    spellAdjustment({ ...base, onAdd: drawOnce(Array(12).fill(0), 10).map(() => once) }),
  );
  assert.equal(xml.match(/<bootstrap /g)?.length, 10);
  assert.match(xml, /Trial &amp; test/);
  assert.match(xml, /for idx = 0 to 11/);
  assert.match(xml, /hero.child\[Example\].field\[TestBonus\].value \+= 7/);
  assert.match(xml, /random\(length\(poolstr\)\)/);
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
  assert.throws(() => build(drawOnce([once], 2).map((x) => x)), /count/);
  assert.throws(() => build(Array(11).fill(once)), /budget/);
  assert.throws(
    () => build([once, { ...once, target: { ...target, label: "Another" } }]),
    /Conflicting/,
  );
  assert.throws(() => build([once, { target, effect: { ...once.effect, delta: 2 } }]), /Conflicting/);
  assert.throws(() => build([{ target, effect: select([]) }]), /Empty selector/);
  assert.throws(() => build([{ ...once, target: { ...target, label: 'bad"label' } }]), /literal/);
});

test("preserve existing master, slot IDs and state encoding", () => {
  const plan = lower(harrowing);
  assert.equal(plan.id, "pTsH9Rows");
  assert.equal(plan.layout.childPrefix, "pTsHslot");
  assert.equal(plan.layout.tagPrefix, "TsHrow");
  assert.equal(plan.n, 9);
  assert.equal(plan.poolSize, 54);
  assert.equal(plan.cases.length, 12);
  assert.equal(plan.cases[0]?.keys.slice(0, 18), "A2A1A1A1A1A1A1A1A-");
  assert.equal(compile(harrowing), readFileSync("output/Harrowing-DSL.user", "ascii"));
});

test("Harrowing output matches the original two-file rule byte for byte", () => {
  const originalSha256 = "d84109826d49d4099e69b222e1010c1e1ee1a8b3625460f0751091736b1e8184";
  const bytes = readFileSync("output/Harrowing-DSL.user");
  assert.equal(hash("sha256", bytes), originalSha256);
});
