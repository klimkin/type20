import { expect, test } from "bun:test";
import { compile } from "type20/herolab";
import { parseXml } from "../tools/xml";
import { hero as simulatedHero } from "./simulation/expressions";
import { script } from "./simulation/script";
import {
  armor, shield, abilityDC, abilities, add, against, capAt, dodgeBonus, keen, set, sacred, profane, trait, circumstance, morale, resistance, deflection, luck, adjustment, armorClassBonus, checks, choose, damageBonus, hero, pickOf, skills,
  skillBonus, weaponBonus, wondrousItem, catalog, counter, insight, enhancement, type Action, type BonusType,
} from "type20/pf1";

const generate = (...effects: Action[]) => compile(adjustment({ id: "pTest", name: "Test", effects }));

test("calculated luck and morale use separate bonuses and penalties, other bonuses skip negatives", () => {
  const n = counter();
  const xml = compile(adjustment({ id: "pSigned", name: "Signed", inputs: [n], effects: [
    add(checks.will, morale(n)), add(checks.will, luck(n)), add(checks.will, insight(n)),
  ] }));
  const apply = script(parseXml(xml).one("thing").one("eval").text);
  for (const amount of [-99, -2, 0, 2]) {
    const h = simulatedHero();
    apply({ pAdjust: amount, pIsOn: 1 }, { hero: h });
    expect(h.bonuses.svWill ?? {}).toEqual(amount < 0 ? { PenLuck: amount, PenMorale: amount } :
      amount > 0 ? { BonLuck: amount, BonMorale: amount, BonInsight: amount } : {});
  }
  expect(() => add(checks.will, insight(-1))).toThrow("Unsupported typed penalty");
  expect(() => add(choose(hero.armor), enhancement(-1))).toThrow("Unsupported typed penalty");
});

// docs/semantics.md: dodge is itself a bonus. Neither positive nor
// negative contributions to it can carry another bonus type.
test("signed penalties obey the same target restrictions as bonuses", () => {
  for (const signed of [morale, luck]) {
    for (const amount of [-1, 1]) {
      // @ts-expect-error Dynamic calls must reject a second type on dodge.
      expect(() => add(dodgeBonus, signed(amount))).toThrow("no bonus types");
      expect(() => generate(add(checks.will, signed(amount)))).not.toThrow();
    }
  }
});

test("circumstance bonuses add to their own field, leaving the plain bonus separate", () => {
  const perception = skillBonus(pickOf(skills.perception));
  const xml = generate(add(perception, circumstance(2)));
  expect(xml).toContain("hero.child[skPercep].field[ModCirc].value += 2");
  expect(xml).not.toContain("#applybonus");
  expect(() => generate(add(checks.will, circumstance(3)), capAt(checks.will, 2)))
    .toThrow("separately stored circumstance bonus");
});

test("non-stacking typed bonuses go through the native stacking macro", () => {
  const cases: [BonusType, Action, string][] = [
    ["sacred", add(checks.saves, sacred(2)), "#applybonus[BonSacred,hero.child[svAll],2]"],
    ["profane", add(checks.attack, profane(1)), "#applybonus[BonProfane,hero.child[Attack],1]"],
    ["trait", add(checks.initiative, trait(2)), "#applybonus[BonTrait,hero.child[Initiative],2]"],
    ["morale", add(damageBonus, morale(1)), "#applybonus[BonMorale,hero.child[Damage],1]"],
    ["resistance", add(checks.will, resistance(3)), "#applybonus[svResist,hero.child[svWill],3]"],
    ["armor", add(armorClassBonus, armor(4)), "#applybonus[tACArmor,hero.child[ArmorClass],4]"],
    ["shield", add(armorClassBonus, shield(2)), "#applybonus[tACShield,hero.child[ArmorClass],2]"],
    ["deflection", add(armorClassBonus, deflection(1)), "#applybonus[tACDeflect,hero.child[ArmorClass],1]"],
  ];
  for (const [, action, macro] of cases) expect(generate(action)).toContain(macro);
});

test("typed bonuses reach a chosen weapon and reject values that have no such type", () => {
  const weapon = choose(hero.weapons);
  const xml = compile(adjustment({ id: "pTest", name: "Test", inputs: [weapon], effects: [add(weaponBonus(weapon), luck(1))] }));
  expect(xml).toContain("#applybonus[BonLuck,field[pChosen].chosen,1]");
  // @ts-expect-error Resistance applies to saves.
  expect(() => add(checks.attack, resistance(1))).toThrow("does not apply to attack");
  // @ts-expect-error Deflection applies to AC.
  expect(() => add(checks.saves, deflection(1))).toThrow("does not apply to save");
  // @ts-expect-error A DC does not store typed bonuses.
  expect(() => add(abilityDC(pickOf(abilities.regeneration)), morale(1))).toThrow("no bonus types");
});

test("against describes only additions and leaves unconditional totals alone", () => {
  const xml = generate(against("giants", add(dodgeBonus, 2)), against("fear", add(checks.will, morale(-1))));
  expect(xml).toContain('#situational[hero.child[ArmorClass],signed(2) & " dodge vs. giants"');
  expect(xml).toContain('#situational[hero.child[svWill],signed(-1) & " morale penalty vs. fear"');
  expect(xml).not.toMatch(/#apply|tACDodge/);
  expect(() => against(" ", add(checks.will, 2))).toThrow("Expected a situation");
  for (const action of [capAt(checks.will, 5), set(checks.attack, 2), keen(choose(hero.weapons))]) {
    // @ts-expect-error Non-additive effects must also fail for untyped callers.
    expect(() => against("fear", action)).toThrow("only add");
  }
});

test("an item can belong to any school of magic", () => {
  const xml = compile(catalog({ name: "Test", records: [
    wondrousItem({ id: "ioTest", name: "Test", slot: "torso", cost: 10, school: "conjuration" }),
  ] }));
  expect(xml).toContain('group="iSchool" tag="Conjur"');
});
