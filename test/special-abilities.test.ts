import { expect, test } from "bun:test";
import { adjustments } from "./simulation/adjustments";
import { hero, type Options } from "./simulation/expressions";
import { compile } from "type20/herolab";
import {
  abilityModifier, add, adjustment, against, checks, catalog, classes, classAbility, floorDivide, pickOf, plus, racialAbility, skills, skillBonus,
  forEach, hero as character, scaling, sourceClassLevel, weaponBonus, weaponProperty,
} from "type20/pf1";

const generate = (...entries: Parameters<typeof catalog>[0]["records"]) => compile(catalog({ name: "Test", records: entries }));
const perception = skillBonus(pickOf(skills.perception));
const level = "root.linkage[varies].field[cTotalLev].value + field[xExtraLev].value + field[xEffectLev].value";

test("a racial ability declares its type, section and toggle", () => {
  const xml = generate(racialAbility({ id: "raTide", name: "Tideborn", type: "extraordinary", kind: ["skill", "defense"],
    toggle: "Under water", effects: [add(perception, 4)] }));
  expect(xml).toContain('compset="RaceSpec"');
  for (const mark of ['group="AbilType" tag="Extra"', 'group="SpecType" tag="Skill"', 'group="SpecType" tag="Defense"',
    'group="Helper" tag="ShowSpec"', 'group="User" tag="Activation"', 'field="actName" value="Under water"']) expect(xml).toContain(mark);
  expect(xml).toContain("doneif (tagis[Helper.SpcDisable] <> 0)\ndoneif (field[abilActive].value = 0)");
});

// docs/property-testing.md: class thresholds apply before Hero Lab
// assigns Helper.ShowSpec, even on a multiclass character.
test("an early Will bonus waits for the granting class to reach its threshold", () => {
  const run = adjustments(generate(classAbility({ id: "cWill", name: "Will", effects: [add(checks.will, 1)] })));
  for (const [classLevel, extra, effective, expected] of [
    [2, 0, 0, 0], [3, 0, 0, 1], [4, 0, 0, 1], [2, 1, 0, 1], [2, 0, 1, 1],
  ] as const) {
    const h = hero();
    run("cWill", { xExtraLev: extra, xEffectLev: effective },
      { hero: h, classLevel, level: 10, tags: ["ClSpecWhen.3"] });
    expect(h.sheet.svWill ?? 0).toBe(expected);
  }
});

// docs/property-testing.md, Fixed class abilities: the granting class and
// ClSpecWhen determine eligibility before Helper.ShowSpec exists.
// docs/adjustments.md, Apply a rule to several objects. weaponBonus adds to attacks and damage.
test("an early weapon bonus checks the class threshold before the native mark", () => {
  const run = adjustments(generate(classAbility({ id: "cEdge", name: "Edge", effects: [
    forEach(character.weapons, weapon => [add(weaponBonus(weapon), 1)]),
  ] })));
  for (const [classLevel, extra, effective, disabled, expected] of [
    [2, 0, 0, false, 0], [3, 0, 0, false, 1], [4, 0, 0, false, 1],
    [2, 1, 0, false, 1], [2, 0, 1, false, 1], [3, 0, 0, true, 0],
  ] as const) {
    const h = hero();
    h.weapons.push(
      { fields: { id: "wDagger", Bonus: 2 }, tags: [] },
      { fields: { id: "wLongsword", Bonus: 4 }, tags: [] },
    );
    run("cEdge", { xExtraLev: extra, xEffectLev: effective }, {
      hero: h, classLevel, level: 10,
      tags: ["ClSpecWhen.3", ...(disabled ? ["Helper.SpcDisable"] : [])],
    });
    expect(h.weapons.map(weapon => weapon.fields.Bonus)).toEqual([2 + expected, 4 + expected]);
  }
});

test("a class ability waits for its level and scales with the granting class", () => {
  const xml = generate(classAbility({ id: "cEye", name: "Keen Eye", type: "supernatural",
    effects: [add(perception, floorDivide(sourceClassLevel, 2))] }));
  expect(xml).toContain('compset="ClSpecial"');
  expect(xml).toContain('phase="PostLevel" priority="12000"');
  expect(xml).toContain("doneif (tagis[Helper.ShowSpec] = 0)");
  expect(xml).toContain(`round((${level}) / 2,0,-1)`);
  expect(xml).not.toContain("<bootstrap");
});

test("situational class bonuses use the granting class level without changing a total", () => {
  const bonus = against("traps", add(checks.reflex, scaling({ base: 1, everyLevels: 4 })));
  const xml = generate(classAbility({ id: "cWary", name: "Wary", effects: [bonus] }));
  const run = adjustments(xml);
  for (const [classLevel, extra, amount] of [[3, 0, 1], [4, 0, 2], [7, 1, 3]] as const) {
    const notes: NonNullable<Options["notes"]> = [];
    const h = hero();
    run("cWary", { name: "Wary", xExtraLev: extra, xEffectLev: 0 },
      { hero: h, notes, classLevel, level: 12, tags: ["Helper.ShowSpec"] });
    expect(notes).toEqual([{ target: "svRef", text: "+" + amount + " vs. traps", source: "Wary" }]);
    expect(h).toEqual(hero());
  }
  expect(() => racialAbility({ id: "raWary", name: "Wary", effects: [bonus] })).toThrow("outside a class ability");
});

test("a class option appears in the menus of its classes", () => {
  const xml = generate(classAbility({ id: "cEye", name: "Keen Eye", optionFor: [classes.rogue, classes.investigator],
    effects: [add(checks.attack, sourceClassLevel)] }));
  expect(xml).toContain('compset="CustomSpec"');
  expect(xml).toContain('group="SpecSource" tag="cHelpRog"');
  expect(xml).toContain('group="SpecSource" tag="cHelpInv"');
  expect(xml).toContain("root.linkage[table].field[cTotalLev].value");
  expect(xml).not.toContain("ClSpecWhen");
  // @ts-expect-error A class menu needs a source.
  expect(() => classAbility({ id: "cEye", name: "Keen Eye", optionFor: [] })).toThrow("Expected a class menu");
});

test("the source class level needs a class ability", () => {
  const effects = [add(checks.attack, sourceClassLevel)];
  expect(() => compile(adjustment({ id: "pTest", name: "Test", effects }))).toThrow("outside a class ability");
  expect(() => racialAbility({ id: "raTest", name: "Test", effects })).toThrow("outside a class ability");
  expect(() => weaponProperty({ id: "ipTest", name: "Test", price: { bonus: 1 }, effects: () => effects })).toThrow("outside a class ability");
});

test("values, uses and DCs stay with Hero Lab and ignore the toggle", () => {
  const bonus = floorDivide(sourceClassLevel, 2);
  const xml = generate(classAbility({ id: "cCry", name: "Battle Cry", toggle: true, value: bonus, showValue: "signed", dc: "CHA",
    uses: { count: plus(3, abilityModifier("CHA")), per: "day" }, effects: [add(checks.attack, bonus)] }));
  for (const mark of ['group="StandardDC" tag="aCHA"', 'group="LvNameApp" tag="SignAppVal"', 'group="User" tag="Tracker"',
    'group="Usage" tag="Day"']) expect(xml).toContain(mark);
  const numbers = xml.match(/<eval phase="PostAttr" priority="10000"[^]*?<\/eval>/)![0];
  expect(numbers).toContain("doneif (tagis[Helper.ShowSpec] = 0)");
  expect(numbers).toContain("field[abValue].value += round(");
  expect(numbers).toContain("field[trkMax].value += (3 + #attrmod[aCHA])");
  expect(numbers).not.toContain("abilActive");
  const fixed = generate(racialAbility({ id: "raRoar", name: "Roar", uses: { count: 3, per: "roundsPerDay" } }));
  expect(fixed).toContain('field="trkMax" value="3"');
  expect(fixed).toContain('group="Usage" tag="DayRound"');
  expect(fixed).not.toContain("<eval");
  // @ts-expect-error Displaying a value requires a value.
  expect(() => racialAbility({ id: "raRoar", name: "Roar", showValue: "plain" })).toThrow("No value to show");
});
