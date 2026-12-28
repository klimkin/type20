import { expect, test } from "bun:test";
import { compile } from "type20/herolab";
import { program as p } from "type20/core";
import * as pf from "type20/pf1";

const identity = { id: "xDiagnose", name: "Diagnostic trial" };
const effects = [pf.add(pf.checks.will, 1)];
const record = (entry: Parameters<typeof pf.catalog>[0]["records"][number]) => compile(pf.catalog({ name: "Diagnostics", records: [entry] }));
const defenses = { reduction: { ability: pf.abilities.coldIronDamageReduction, tiers: [{ fromHD: 1, amount: 0 }, { fromHD: 5, amount: 2 }] }, saves: [] } as const;
const template = { ...identity, page: 1, summoning: "Ally", challenge: { fromHD: 1, increase: 1 }, grants: [], defenses };
const subtype = { ...identity, requiresType: pf.creatureTypes.animal, classSkills: [], grants: [] };
const familiar = { minCasterLevel: 3, feat: pf.feats.improvedFamiliar, waiveFor: pf.archetypes.firstWorldCaller,
  resistanceBase: 5, levelMessage: "Requires level", featMessage: "Requires feat" };
const instance = { value: 1, label: "First" };

// Source: docs/commands.md and task 15's direct-build contract. A useful refusal
// identifies the authored record when known, the offending option and its value.
function diagnostic(build: () => unknown, context: string, option: RegExp, value: string) {
  let failure: unknown;
  try { build(); } catch (error) { failure = error; }
  expect(failure).toBeInstanceOf(Error);
  if (!(failure instanceof Error)) return;
  expect(failure.message).toContain(context);
  expect(failure.message).toMatch(option);
  expect(failure.message).toContain(value);
}

test("template challenge increase validates missing, wrong and out-of-range values with context", () => {
  expect(() => record(pf.inheritedTemplate(template))).not.toThrow();
  for (const increase of [undefined, null, "one", [], false, -1, 0.5, Number.MAX_SAFE_INTEGER + 1])
    diagnostic(() => record(pf.inheritedTemplate({ ...template, challenge: { fromHD: 1, increase: increase as never } })),
      identity.name, /increase/, Array.isArray(increase) ? "[]" : String(increase));
  expect(() => record(pf.inheritedTemplate({ ...template, challenge: { fromHD: 1, increase: 0 } }))).not.toThrow();
});

test("hit-dice spellcasting validates its flag while accepting both boolean values", () => {
  for (const spellcasting of [false, true])
    expect(() => record(pf.creatureSubtype({ ...subtype, perHitDie: { spellcasting } }))).not.toThrow();
  for (const spellcasting of [null, "yes", 1, []])
    diagnostic(() => record(pf.creatureSubtype({ ...subtype, perHitDie: { spellcasting: spellcasting as never } })),
      identity.name, /spellcasting/, Array.isArray(spellcasting) ? "[]" : String(spellcasting));
});

test("nested creature reference diagnostics identify their option and rejected record", () => {
  expect(() => record(pf.inheritedTemplate({ ...template, familiar }))).not.toThrow();
  for (const [option, changes, expected] of [
    [/waiveFor/, { waiveFor: pf.feats.improvedFamiliar }, "fImpFamil"],
    [/feat/, { feat: pf.skills.fly }, "skFly"],
  ] as const) diagnostic(() => record(pf.inheritedTemplate({ ...template, familiar: { ...familiar, ...changes } as never })), identity.name, option, expected);
  expect(() => record(pf.creatureSubtype({ ...subtype, perHitDie: { ability: pf.abilities.scent } }))).not.toThrow();
  diagnostic(() => record(pf.creatureSubtype({ ...subtype, perHitDie: { ability: pf.skills.fly as never } })), identity.name, /ability/, "skFly");
  diagnostic(() => record(pf.creatureSubtype({ ...subtype, perHitDie: { innateSkills: [pf.feats.improvedFamiliar as never] } })), identity.name, /innateSkills/, "fImpFamil");
  diagnostic(() => record(pf.inheritedTemplate({ ...template, defenses: { ...defenses, saves: [{ target: pf.checks.initiative as never, amount: 1 }] } })), identity.name, /target/, "Initiative");
});

test("activation instance and adjustment grant diagnostics identify the bad value", () => {
  const build = (instances: unknown) => compile(pf.adjustment({ ...identity, grants: [pf.activations({
    id: "aDiagnose", name: "Diagnostic activation", instances: instances as never, effects: value => [pf.add(pf.checks.will, value)],
  })] }));
  expect(() => build([instance])).not.toThrow();
  diagnostic(() => build([{ value: 1, label: false }]), identity.name, /label/, "false");
  diagnostic(() => build([instance, instance]), identity.name, /value/, "1");
  diagnostic(() => compile(pf.adjustment({ ...identity, grants: [pf.skills.fly as never] })), identity.name, /grants/, "skFly");
  diagnostic(() => compile(pf.adjustment({ ...identity, grants: [{ ...pf.skills.fly, recordType: 17 } as never] })), identity.name, /grants/, "17");
});

test("property price and projected-effect diagnostics include the offending value", () => {
  const build = (changes: object) => record(pf.weaponProperty({ ...identity, price: { bonus: 1 }, effects: () => effects, ...changes }));
  expect(() => build({})).not.toThrow();
  diagnostic(() => build({ price: { bonus: 2, gold: 3 } }), identity.name, /price/, "2");
  diagnostic(() => build({ price: {} }), identity.name, /price/, "{}");
  diagnostic(() => build({ effects: () => false }), identity.name, /effects/, "false");
  diagnostic(() => build({ effects: () => [] }), identity.name, /effects/, "[]");
});

test("ability display and menu diagnostics retain the authored rule and option", () => {
  expect(() => record(pf.racialAbility({ ...identity, effects, value: 1, dc: "CHA" }))).not.toThrow();
  diagnostic(() => record(pf.racialAbility({ ...identity, effects, dc: "Charisma" as never })), identity.name, /dc/, "Charisma");
  // @ts-expect-error Displaying a value requires a value.
  diagnostic(() => record(pf.racialAbility({ ...identity, effects, showValue: "signed" })), identity.name, /showValue/, "undefined");
  expect(() => record(pf.classAbility({ ...identity, effects, optionFor: [pf.classes.rogue] }))).not.toThrow();
  // @ts-expect-error A class menu needs a source.
  diagnostic(() => record(pf.classAbility({ ...identity, effects, optionFor: [] })), identity.name, /optionFor/, "[]");
  diagnostic(() => record(pf.classAbility({ ...identity, effects, optionFor: [pf.skills.fly as never] })), identity.name, /optionFor/, "skFly");
});

test("requirement diagnostics identify the rejected reference as well as the expected kind", () => {
  expect(() => record(pf.feat({ ...identity, effects, requirements: [{ message: "Requires feat", masterHas: pf.feats.improvedFamiliar }] }))).not.toThrow();
  diagnostic(() => record(pf.feat({ ...identity, effects, requirements: [{ message: "Requires feat", masterHas: pf.skills.fly as never }] })),
    identity.name, /masterHas/, "skFly");
});

test("raw field and table diagnostics retain the record and offending value", () => {
  const valid = { component: "Feat", identity, fields: { abValue: 1 } };
  const build = (changes: object) => record({ ...valid, ...changes });
  expect(() => build({})).not.toThrow();
  diagnostic(() => build({ fields: { abValue: true } }), identity.name, /abValue/, "true");
  diagnostic(() => build({ tables: { pModeTable: { 0: NaN } } }), identity.name, /pModeTable\[0\]/, "NaN");
  diagnostic(() => build({ identity: { id: "bad id", name: identity.name } }), identity.name, /ID|id/, "bad id");
});

test("numeric-expression diagnostics retain rule, operation and bad nested value", () => {
  expect(() => compile(pf.adjustment({ ...identity, effects: [pf.add(pf.checks.will, pf.plus(1, 2))] }))).not.toThrow();
  diagnostic(() => compile(pf.adjustment({ ...identity, effects: [pf.add(pf.checks.will, pf.plus(1, "typo" as never))] })), identity.name, /number|numeric/, "typo");
  expect(() => compile(pf.adjustment({ ...identity, programs: [p.requireThat("Has a condition", p.eq(1, 1))] }))).not.toThrow();
  diagnostic(() => compile(pf.adjustment({ ...identity, programs: [p.requireThat("Has a condition", false as never)] })), identity.name, /condition/, "false");
});


test("feat input and gear supplement diagnostics identify the offending option", () => {
  expect(() => record(pf.feat({ ...identity, effects, inputs: [pf.choose(pf.hero.skills)] }))).not.toThrow();
  diagnostic(() => record(pf.feat({ ...identity, effects, inputs: [pf.counter() as never] })), identity.name, /inputs/, "counter");
  diagnostic(() => record(pf.feat({ ...identity, effects, inputs: [null as never] })), identity.name, /inputs/, "null");
  expect(() => record(pf.gear({ ...identity, cost: 1, weight: 1 }))).not.toThrow();
  diagnostic(() => record(pf.gear({ ...identity, cost: 1, weight: 1, supplements: pf.skills.fly as never })), identity.name, /supplements/, "skFly");
  diagnostic(() => record(pf.gear({ ...identity, cost: 1, weight: 1, combinedNote: {} as never })), identity.name, /combinedNote/, "{}");
});

test("raw tag diagnostics identify the record, tag option and bad value", () => {
  const build = (tags: unknown) => record({ component: "Feat", identity, tags: tags as never });
  expect(() => build([{ group: "Custom", tag: "Valid" }])).not.toThrow();
  diagnostic(() => build(false), identity.name, /tags/, "false");
  diagnostic(() => build([{ group: false, tag: "Valid" }]), identity.name, /group/, "false");
  diagnostic(() => build([{ group: "Custom", tag: false }]), identity.name, /tag/, "false");
  diagnostic(() => build([{ group: "bad group", tag: "Valid" }]), identity.name, /tags/, "bad group");
});
