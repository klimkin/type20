import { expect, test } from "bun:test";
import { compile, companion } from "type20/herolab";
import * as pf from "type20/pf1";
import { creatureForm } from "type20/custom-forms";
import { program as p } from "type20/core";

// docs/commands.md: direct builds run without TypeScript. Check that
// author mistakes are caught at the public boundary, before emission.
function rejects(build: () => unknown, problem: RegExp) {
  let error: unknown;
  try { build(); } catch (e) { error = e; }
  expect(error).toBeInstanceOf(Error);
  expect(error).not.toBeInstanceOf(TypeError);
  expect(String(error)).toMatch(problem);
}

test("missing builder inputs produce authored diagnostics", () => {
  const builders: ((input: never) => unknown)[] = [
    pf.adjustment, pf.spellAdjustment, pf.feat, pf.gear, pf.wondrousItem, pf.customMagicItem,
    pf.classAbility, pf.racialAbility, pf.ragePower, pf.barbarianStance, pf.conferredChecks,
    pf.ability, pf.activation, pf.activations, pf.resource, pf.monster, pf.creatureSubtype,
    pf.deity, pf.animalTrick, pf.inheritedTemplate, pf.equipmentOccupancy, pf.casterLevelManeuvers,
    pf.animalCompanion, creatureForm, pf.selectionList, pf.uniqueSelections,
    pf.armorProperty, pf.weaponProperty, pf.thrownAttack, pf.catalog, pf.catalogRef, compile, companion,
  ];
  for (const build of builders) {
    for (const value of [undefined, null])
      rejects(() => build(value as never), /options object|definition|identity|record/i);
  }
  for (const build of [compile, companion])
    rejects(() => build([undefined as never]), /definition/);
  rejects(() => pf.catalog({ name: "Trial", records: [undefined as never] }), /Catalog record/);
  rejects(() => pf.adjustment({ id: "pTest", name: "Test", profiles: [undefined as never] }), /profile/);
});

test("missing operands are diagnosed before an operation uses them", () => {
  const missing = undefined as never;
  rejects(() => pf.forEach(missing, () => []), /forEach/);
  rejects(() => pf.forEach(pf.hero.weapons, missing), /callback/);
  rejects(() => pf.against("traps", missing), /only add/);
  rejects(() => pf.against(missing, pf.add(pf.checks.reflex, 2)), /situation/);
  for (const build of [pf.maneuverBonus, pf.maneuverDefense])
    rejects(() => build(missing), /maneuver/);
  rejects(() => pf.switchedOff({} as never), /ability ID.*switchedOff/);
});

test("native skill lookups require a definition even when the string is a valid ID", () => {
  // @ts-expect-error docs/adjustments.md uses a skill definition for ranks.
  rejects(() => pf.skillRanks("will"), /skill/);
  rejects(() => pf.skillRanks("skFly" as never), /skill/);
  expect(() => pf.skillRanks(pf.skills.fly)).not.toThrow();
  expect(() => pf.hasRace("rHuman")).not.toThrow();
});

test("a timed rage power reports the invalid class or bonus in game terms", () => {
  const power = { id: "cPower", name: "Power", class: pf.classes.barbarian, duration: 3,
    toggle: "Act", display: ["Gain ", " AC"] as const, bonus: pf.add(pf.dodgeBonus, 1) };
  rejects(() => pf.ragePower({ ...power, class: {} as never }), /barbarian class.*object \{\}/);
  expect(() => pf.ragePower({ ...power, bonus: pf.add(pf.checks.will, 1) }))
    .toThrow(/Power .*Expected a dodge bonus to AC$/);
});

test("invalid catalog, adjustment and form inputs cannot become ordinary rules", () => {
  const base = { id: "pTest", name: "Test" };
  const effect = pf.add(pf.checks.will, 1);
  rejects(() => pf.catalog({ name: "Trial", records: [] }), /Empty catalog/);
  for (const empty of [pf.all(), pf.any()])
    rejects(() => compile(pf.adjustment({ ...base, effects: [pf.when(empty, effect)] })), /Empty predicate/);
  rejects(() => pf.damageType(pf.choose(pf.hero.weapons), "slash" as never, "replace"), /damage type/);
  // @ts-expect-error A thrown attack requires its critical range.
  rejects(() => pf.thrownAttack({ ...base, damage: "1d6", damageType: "piercing" }), /critical/);
  for (const rank of [0, 1.5, 5]) rejects(() => pf.beastShape(rank as never), /Beast Shape rank/);
  rejects(() => compile(pf.adjustment({ ...base, exclusive: "tTest", effects: [effect] })), /require profiles/);
});

// docs/semantics.md: an ordered block needs a step, and conditions
// and nested actions must be well formed even on an inactive branch.
test("direct builds validate nested actions before scheduling them", () => {
  const build = (action: pf.Action) => compile(pf.adjustment({ id: "pNested", name: "Nested", effects: [action] }));
  const guard = pf.equal(0, 1);
  rejects(() => pf.sequenceOf(), /sequence step/);
  rejects(() => build(pf.when(guard, undefined as never)), /effect|action/i);
  rejects(() => build({ ...pf.when(guard), effects: false } as never), /array/i);
  rejects(() => build(pf.when({ kind: "all", terms: "bad" } as never, pf.title("Invalid"))), /array/i);
  rejects(() => build(pf.title({ kind: "join", parts: false } as never)), /array/i);
  rejects(() => build(pf.add(pf.checks.attack, 0.5)), /integer/i);
});

test("a selection must have a menu and only one owner", () => {
  const owned = pf.inGizmo(pf.gizmo("Trial"), pf.hero.weapons);
  rejects(() => pf.inGizmo(pf.gizmo("Other"), owned), /already has an owner/);
  rejects(() => p.forEachThing(owned, []), /query scope/);
  rejects(() => pf.feat({ id: "fTest", name: "Test", inputs: [pf.choose(owned)] }), /current hero/);
  rejects(() => pf.chooseDefinition(""), /query component/);
  rejects(() => pf.definitionIs(pf.chooseRace().input, undefined as never), /definition reference/);
  const pick = pf.choose(pf.components.weapons);
  rejects(() => compile(pf.adjustment({ id: "pMenu", name: "Menu", inputs: [pick],
    effects: [pf.title(pf.nameOf(pick))] })), /selection menu/);
});

// docs/adjustments.md: an activation's optional counter has the same
// bounds as an adjustment counter, and its callback must return effects.
test("activation groups reject bad counters and malformed effects", () => {
  const group = { id: "aGift", name: "Gift", instances: [{ label: "Small", value: 1 }],
    effects: () => [pf.add(pf.checks.will, 1)] };
  const amount = pf.counter({ min: 1, max: 3, initial: 1 });
  expect(() => pf.activations({ ...group, amount })).not.toThrow();
  rejects(() => pf.activations({ ...group, amount: { ...amount, kind: "number" } as never }), /counter/);
  rejects(() => pf.activations({ ...group, amount: { ...amount, initial: 4 } }), /counter range/);
  rejects(() => pf.activations({ ...group, effects: () => undefined as never }), /array from effects/);
});

test("empty actions and labels cannot silently disappear during compilation", () => {
  const rule = { id: "pEmpty", name: "Empty" };
  for (const grant of [pf.ability, pf.activation]) {
    const empty = grant({ id: "aGift", name: "Gift", effects: [] });
    rejects(() => compile(pf.adjustment({ ...rule, grants: [empty] })), /Empty (ability|activation)/);
  }
  for (const action of [pf.when(pf.equal(1, 1)), pf.forEach(pf.hero.weapons, () => []), pf.title(pf.join())])
    rejects(() => compile(pf.adjustment({ ...rule, effects: [action] })), /Empty (effect block|label)/);
});

test("record names, class tags and totals retain their distinct meanings", () => {
  for (const name of [" ", 34 as never]) rejects(() => pf.feat({ id: "fTest", name }), /record name/);
  rejects(() => pf.hasRecord("fDodge" as never), /record for hasRecord/);
  rejects(() => pf.classLevels(pf.classes.barbarian as never), /class tag/);
  rejects(() => pf.totalOf(pf.abilityScore("STR") as never), /individual skills and saves/);
  rejects(() => pf.add(pf.dodgeBonus, pf.morale(1)), /no bonus types/);
});

test("program constructors reject empty arguments, aliases and invalid counts", () => {
  rejects(() => p.cases([]), /condition/);
  rejects(() => p.format(), /operands/);
  rejects(() => p.callable("Trial", { count: "number", COUNT: "number" }), /Duplicate procedure parameter/);
  for (const bad of [-1, 1.5, NaN]) {
    rejects(() => p.trimStart("label", bad), /prefix length/);
    rejects(() => p.tagged("Value", bad), /tag number/);
    rejects(() => p.repeat(bad, i => i), /repetition count/);
    rejects(() => p.decimal.segment(1, bad), /initial counter/);
  }
  rejects(() => p.decimal.segment(1, 10), /initial counter/);
  expect(() => p.decimal.segment(1, 9)).not.toThrow();
});
