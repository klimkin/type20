import { expect, test } from "bun:test";
import { compile } from "type20/herolab";
import * as pf from "type20/pf1";

const base = { id: "xTrial", name: "Trial" };
const effects = [pf.add(pf.checks.will, 1)];
const form = { ...base, speed: 30, size: "medium" } as const;
const creature = { ...base, size: "medium", type: pf.creatureTypes.animal, alignment: "N", grants: [] } as const;
const monster = { ...creature, role: "combat", pickName: "Fox", environment: "Wood", organization: "Pair",
  treasure: "None", hitDice: 1, hp: 5, challenge: 1, modifiers: {} } as const;

test("unknown options in variables and spreads cannot silently remove a rule", () => {
  const options = { ...base, grant: [pf.languages.auran] };
  expect(() => pf.feat(options)).toThrow(/Trial.*grant/);
  expect(() => pf.adjustment({ ...options, effects })).toThrow(/Trial.*grant/);
  expect(() => pf.creatureForm({ ...form, ...options })).toThrow(/Trial.*grant/);
  const typo = { ...base, requirments: [] };
  for (const build of [pf.feat, pf.classAbility, pf.racialAbility])
    expect(() => build(typo)).toThrow(/requirments/);
  expect(() => pf.gear({ ...typo, cost: 1, weight: 1 })).toThrow(/requirments/);
  expect(() => pf.wondrousItem({ ...typo, slot: "eyes" })).toThrow(/requirments/);
  for (const build of [pf.weaponProperty, pf.armorProperty]) {
    // @ts-expect-error A direct build can bypass excess property checks.
    expect(() => build({ ...base, price: { bonuss: 1 }, grants: [pf.senses.scent] })).toThrow(/bonuss/);
    expect(() => build({ ...base, price: { bonus: 1, gold: 3 }, grants: [pf.senses.scent] })).toThrow(/exactly one/);
  }
});

test("class levels need a Pathfinder class tag, never a class helper ID", () => {
  // @ts-expect-error A class helper is not a Classes tag.
  expect(() => pf.classLevels(pf.classes.ranger)).toThrow(/class tag/);
  expect(() => pf.classLevels(pf.classes.ranger.id)).toThrow(/Ranger/);
  const rule = pf.adjustment({ ...base, effects: [pf.add(pf.checks.will, pf.classLevels("Ranger"))] });
  expect(compile(rule)).toContain("#levelcount[Ranger]");
});

test("invalid placements never fall back to a default on regular, row or pool adjustments", () => {
  const rows = { id: base.id, source: { name: base.name }, endWhen: "manual",
    onAdd: [{ target: pf.checks.will, effect: pf.morale(1).persistent() }] } as const;
  // @ts-expect-error Wrong capitalization in a direct build.
  expect(() => compile(pf.adjustment({ ...base, effects, placement: "Spell" }))).toThrow(/placement.*Spell/);
  for (const spec of [rows, { ...rows, layout: pf.effectPools("tPool") }]) {
    // @ts-expect-error A row placement must be a known name.
    expect(() => compile(pf.spellAdjustment({ ...spec, placement: "Spell" }))).toThrow(/placement.*Spell/);
    expect(compile(pf.spellAdjustment({ ...spec, placement: "conferred" }))).toContain("AdjConfer");
  }
});

test("bad creature options name the rejected input before Hero Lab sees it", () => {
  const cases = [
    [{ movement: { flying: 30 } }, "flying"], [{ maneuver: "terrible" }, "terrible"],
    [{ resistance: { electric: 5 } }, "electric"], [{ vulnerable: ["frost"] }, "frost"],
    [{ ranges: { darkvison: 30 } }, "darkvison"], [{ senses: ["sents"] }, "sents"],
    [{ size: undefined }, "creature size"],
  ] as const;
  for (const [input, name] of cases) {
    // @ts-expect-error Direct builds do not type-check their input.
    expect(() => pf.creatureForm({ ...form, ...input })).toThrow(name);
  }
  // @ts-expect-error Misspelled ability in a monster.
  expect(() => pf.monster({ ...monster, modifiers: { DEXX: 2 } })).toThrow("DEXX");
  expect(() => pf.animalCompanion({ ...creature, hands: 2, classes: [pf.classes.druid],
    // @ts-expect-error The companion table must use the same ability names.
    byLevel: { 1: { DEXX: 2 } } })).toThrow("DEXX");
  // @ts-expect-error Natural weapon queries use game terms.
  expect(() => pf.raceDefinition("rEagle").hasNaturalAttack("tallons")).toThrow("tallons");
});

test("invalid alignments cannot turn every outcome into the fallback", () => {
  const outcomes = { identical: pf.morale(2).persistent(), opposite: pf.penalty(1).consumable(),
    otherwise: pf.morale(1).persistent() };
  // @ts-expect-error The alignment key is N.
  expect(() => pf.byAlignment(outcomes)("Neutral")).toThrow(/alignment.*Neutral/);
  // @ts-expect-error Neutral cannot oppose itself.
  expect(() => pf.byAlignment({ ...outcomes, neutralOpposition: ["N"] })).toThrow(/opposing alignment/);
});
