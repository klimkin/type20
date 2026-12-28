import { rejects } from "./rejects";
import { expect, test } from "bun:test";
import { compile } from "type20/herolab";
import { program as p } from "type20/core";
import * as pf from "type20/pf1";

const identity = { id: "xInputPlay", name: "Play input" };
const effects = [pf.add(pf.checks.will, 1)];
const generate = (record: Parameters<typeof pf.catalog>[0]["records"][number]) =>
  compile(pf.catalog({ name: "Play inputs", records: [record] }));
const caption = { kind: "caption", id: "note", text: "Input" } as const;
const editor = { id: "InputEdit", title: "Input", template: "Input", panel: "Input", width: 140, height: 80,
  rows: [{ controls: [caption], left: 0, top: 0, width: 140 }] };

test.each([
  ["armor property", (options: object) => pf.armorProperty({ ...identity, price: { gold: 1 }, effects: () => effects, ...options })],
  ["weapon property", (options: object) => pf.weaponProperty({ ...identity, price: { gold: 1 }, effects: () => effects, ...options })],
  ["gear", (options: object) => pf.gear({ ...identity, cost: 1, weight: 1, effects, ...options })],
  ["wondrous item", (options: object) => pf.wondrousItem({ ...identity, slot: "head", effects, ...options })],
  ["custom magic item", (options: object) => pf.customMagicItem({ identity, editor, effects, ...options })],
  ["feat", (options: object) => pf.feat({ ...identity, effects, ...options })],
  ["racial ability", (options: object) => pf.racialAbility({ ...identity, effects, ...options })],
  ["class ability", (options: object) => pf.classAbility({ ...identity, effects, ...options })],
] as const)("%s validates shared play options in direct builds (docs/commands.md)", (name, builder) => {
  const build = (options: object) => generate(builder(options));
  const property = name.endsWith("property");
  const missing = [pf.add(pf.skillBonus(pf.choose(pf.hero.skills)), 1)];
  rejects(() => build({ effects: property ? () => missing : missing }), /Play input.*Undeclared input/);
  for (const toggle of [true, "Charging"]) expect(() => build({ toggle })).not.toThrow();
  for (const toggle of [false, "", "   ", 0, null, {}, []])
    rejects(() => build({ toggle }), /Play input.*toggle/);
  for (const [option, value, message] of [
    ["requirements", false, /requirements/], ["effects", "Will", /effects/], ["grants", "Scent", /grants/],
    ["uses", {}, /count/],
    ["uses", { count: 1 }, /per/], ["uses", { per: "day" }, /count/],
    ["uses", { count: 0, per: "day" }, /use count/], ["uses", { count: -1, per: "day" }, /use count/],
    ["uses", { count: 0.5, per: "day" }, /use count/],
    ["uses", { count: Number.MAX_SAFE_INTEGER + 1, per: "day" }, /use count/],
    ["uses", { count: 1, per: "week" }, /usage period/],
    ["requirements", [{ masterHas: pf.skills.fly, message: "Requires Fly" }], /feat reference/],
    ["requirements", [{ raceGroup: pf.skills.fly, message: "Requires Fly" }], /race group reference/],
    ["requirements", [{ companion: pf.skills.fly, message: "Requires Fly" }], /class ability reference/],
  ] as const) rejects(() => build({ [option]: value }), message);
});

test("gear validates cost, weight and supplement options (docs/commands.md)", () => {
  const build = (changes: object) => generate(pf.gear({ ...identity, cost: 1, weight: 1, effects, ...changes }));
  expect(() => build({ cost: 0, weight: 0 })).not.toThrow();
  expect(() => build({ cost: 0.5, weight: 0.5 })).not.toThrow();
  for (const option of ["cost", "weight"])
    for (const value of [undefined, null, "one", -1, NaN, Infinity])
      rejects(() => build({ [option]: value }), new RegExp("Play input.*" + option));
  for (const option of ["clothing", "merge"])
    for (const value of [null, "yes", 1, []]) rejects(() => build({ [option]: value }), new RegExp(option));
  rejects(() => build({ supplements: pf.skills.fly }), /supplements/);
});

test.each([
  ["weapon property", pf.weaponProperty], ["armor property", pf.armorProperty],
] as const)("%s validates price and projected effects (docs/commands.md)", (_name, builder) => {
  const build = (options: object) => generate(builder({ ...identity, price: { bonus: 1 }, effects: () => effects, ...options }));
  expect(() => build({})).not.toThrow();
  expect(() => build({ price: { gold: 0 } })).not.toThrow();
  for (const price of [undefined, null, false, [], {}, { bonus: 1, gold: 1 }, { bonus: 0 }, { bonus: -1 },
    { bonus: 0.5 }, { bonus: Number.MAX_SAFE_INTEGER + 1 }, { gold: -1 }, { gold: "one" }, { coins: 1 }])
    rejects(() => build({ price }), /(price|gold|bonus)/);
  for (const projected of [undefined, null, false, 1, {}])
    rejects(() => build({ effects: () => projected }), /array from effects/);
  rejects(() => build({ effects: () => [] }), /Property without effects/);
  rejects(() => build({ effects: [] }), /function.*effects/);
});

test("wondrous and custom item options reject malformed appearance and slots (docs/commands.md)", () => {
  expect(() => generate(pf.wondrousItem({ ...identity, slot: "head", effects }))).not.toThrow();
  for (const slot of [undefined, null, false, "Head", "unknown"])
    rejects(() => generate(pf.wondrousItem({ ...identity, slot: slot as never, effects })), /slot/);
  const build = (appearance: unknown) => generate(pf.customMagicItem({ identity, editor, effects, appearance: appearance as never }));
  expect(() => build({ component: "Wondrous", type: "Wonder", school: "Enchant" })).not.toThrow();
  for (const appearance of [{}, { component: 1, type: "Wonder", school: "Enchant" },
    { component: "Wondrous", type: false, school: "Enchant" }, { component: "Wondrous", type: "Wonder", school: [] }])
    rejects(() => build(appearance), /appearance/);
});

test("feat input options reject nonmenus, duplicates and overflowing selections (docs/commands.md)", () => {
  const first = pf.choose(pf.hero.skills);
  const build = (inputs: unknown) => generate(pf.feat({ ...identity, effects, inputs: inputs as never }));
  expect(() => build([first])).not.toThrow();
  for (const input of [pf.counter(), pf.text(), pf.chooseDefinition(pf.components.races)])
    rejects(() => build([input]), /choose.*menus/);
  rejects(() => build([first, first]), /Duplicate feat input/);
  rejects(() => build(Array.from({ length: 3 }, () => pf.choose(pf.hero.skills))), /two selections/);
});

test.each([["racial ability", pf.racialAbility], ["class ability", pf.classAbility]] as const)(
  "%s validates display, type, kind and DC options (docs/commands.md)", (_name, builder) => {
    const build = (options: object) => generate(builder({ ...identity, effects, value: 1, ...options }));
    expect(() => build({ dc: "CHA", type: "supernatural", kind: "defense", showValue: "signed" })).not.toThrow();
    for (const [option, value, error] of [
      ["dc", "Charisma", /ability score/], ["type", "Super", /ability type/], ["kind", "Defense", /ability kind/],
      ["kind", ["defense", "unknown"], /ability kind/], ["showValue", "plus", /display format/],
      ["value", 0.5, /integer/], ["value", "one", /numeric expression/],
    ] as const) rejects(() => build({ [option]: value }), error);
    rejects(() => build({ showValue: "signed", value: undefined }), /No value to show/);
  },
);

test("class ability menus validate list contents (docs/commands.md)", () => {
  const build = (optionFor: unknown) => generate(pf.classAbility({ ...identity, effects, optionFor: optionFor as never }));
  expect(() => build([pf.classes.rogue])).not.toThrow();
  for (const optionFor of [undefined, null, [], "rogue"]) rejects(() => build(optionFor), /class menu/);
  rejects(() => build([pf.skills.fly]), /class or archetype reference/);
});

test("equipment spell grants validate both spell references (docs/commands.md)", () => {
  const spell = pf.record(pf.components.spells, "spLight0");
  const build = (target: unknown, ...info: [] | [unknown]) => generate(pf.gear({ ...identity, cost: 1, weight: 1,
    uses: { count: 1, per: "day" }, grants: [pf.itemSpell(target as never, ...(info as [] | [never]))] }));
  expect(() => build(spell)).not.toThrow();
  for (const invalid of [undefined, null, "spLight0", pf.skills.fly, {}]) {
    rejects(() => build(invalid), /spell reference/);
    rejects(() => build(spell, invalid), /spell reference/);
  }
});

test("item rank grants require both arguments (docs/commands.md)", () => {
  const build = (skill: p.Target, amount: p.Numeric) => generate(pf.feat({ ...identity,
    programs: [p.on("prepare", [pf.grantSkillRanks(skill, amount)])] }));
  expect(() => build(p.child("skFly"), 1)).not.toThrow();
  // @ts-expect-error Direct builds also require the amount.
  rejects(() => pf.grantSkillRanks(p.child("skFly")), /skill and an amount/);
});

test("conferred checks validate modifier kinds, amounts and targets (docs/commands.md)", () => {
  const build = (options: object) => generate(pf.conferredChecks({ ...identity, duration: "1 round",
    bonus: pf.luck(1), targets: [pf.checks.will], ...options }));
  expect(() => build({})).not.toThrow();
  for (const [options, message] of [
    [{ bonus: {} }, /amount/], [{ bonus: { amount: 1, type: "competence" } }, /luck and morale/],
    [{ bonus: { amount: 0, type: "luck" } }, /modifier/], [{ bonus: { amount: 0.5, type: "luck" } }, /modifier/],
    [{ targets: [] }, /target/], [{ targets: [null] }, /target/], [{ targets: [{ kind: "unknown" }] }, /target/],
    [{ targets: [{ kind: "ability", score: "Charisma" }] }, /ability score/],
  ] as const) rejects(() => build(options), message);
});

test("class scaling validates integer base and positive interval options (docs/commands.md)", () => {
  const build = (options: unknown) => pf.scaling(options as never);
  expect(() => build({ base: -1, everyLevels: 2 })).not.toThrow();
  for (const base of [undefined, null, "one", 0.5, Number.MAX_SAFE_INTEGER + 1])
    rejects(() => build({ base, everyLevels: 2 }), /base/);
  for (const everyLevels of [undefined, null, "two", 0, -1, 0.5, Number.MAX_SAFE_INTEGER + 1])
    rejects(() => build({ base: 1, everyLevels }), /(everyLevels|interval)/);
});

test("caster-level maneuver builders validate their attack, menus and projectile limit (docs/commands.md)", () => {
  const attack = pf.thrownAttack({ id: "wInputShot", name: "Input shot", damage: "d4", damageType: "bludgeoning",
    critical: { minimum: 20, multiplier: 2 } });
  const build = (changes: object) => compile(pf.catalog({ name: "Maneuver input", records: [attack,
    pf.casterLevelManeuvers({ ...identity, attack, maneuvers: ["trip"], prefix: "Trial ", ...changes })] }));
  expect(() => build({ maxProjectiles: 1 })).not.toThrow();
  for (const maxProjectiles of [null, "one", 0, -1, 0.5, Number.MAX_SAFE_INTEGER + 1])
    rejects(() => build({ maxProjectiles }), /maxProjectiles|projectile limit/);
  for (const attack of [undefined, null, pf.feat({ ...identity, effects }), {}])
    rejects(() => build({ attack }), /attack/);
  rejects(() => build({ maneuvers: ["unknown"] }), /maneuver.*unknown/);
  rejects(() => build({ calculate: false }), /calculate/);
});

test.each([
  ["feat", pf.hasFeat, pf.feats.improvedFamiliar, pf.skills.fly],
  ["ability", pf.hasAbility, pf.abilities.scent, pf.skills.fly],
  ["race", pf.hasRace, pf.record(pf.components.races, "rOwl"), pf.feats.improvedFamiliar],
  ["creature type", pf.hasType, pf.creatureTypes.animal, pf.skills.fly],
  ["skill ranks", pf.skillRanks, pf.skills.fly, pf.feats.improvedFamiliar],
] as const)("%s references reject wrong kinds in direct builds (docs/commands.md)", (_name, helper, valid, invalid) => {
  const use = (value: unknown) => helper(value as never);
  expect(() => use(valid)).not.toThrow();
  for (const value of [undefined, null, false, {}, invalid]) rejects(() => use(value), /reference/);
});
