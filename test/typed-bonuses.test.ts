import { expect, test } from "bun:test";
import { compile } from "type20/herolab";
import {
  addTyped, adjustment, armorClassBonus, attackBonus, choose, damageBonus, hero, initiativeBonus, pickOf, records,
  savingThrowBonus, skillBonus, weaponBonus, wondrousItem, catalog, type Action, type BonusType,
} from "type20/pf1";

const generate = (...effects: Action[]) => compile(adjustment({ id: "pTest", name: "Test", effects }));

test("typed bonuses go through the native stacking macro", () => {
  const perception = skillBonus(pickOf(records.perception));
  const cases: [BonusType, Action, string][] = [
    ["sacred", addTyped("sacred", savingThrowBonus("all"), 2), "#applybonus[BonSacred,hero.child[svAll],2]"],
    ["profane", addTyped("profane", attackBonus, 1), "#applybonus[BonProfane,hero.child[Attack],1]"],
    ["trait", addTyped("trait", initiativeBonus, 2), "#applybonus[BonTrait,hero.child[Initiative],2]"],
    ["circumstance", addTyped("circumstance", perception, 2), "#applybonus[ModCirc,hero.child[skPercep],2]"],
    ["morale", addTyped("morale", damageBonus, 1), "#applybonus[BonMorale,hero.child[Damage],1]"],
    ["resistance", addTyped("resistance", savingThrowBonus("will"), 3), "#applybonus[svResist,hero.child[svWill],3]"],
    ["deflection", addTyped("deflection", armorClassBonus, 1), "#applybonus[tACDeflect,hero.child[ArmorClass],1]"],
  ];
  for (const [, action, macro] of cases) expect(generate(action)).toContain(macro);
});

test("typed bonuses reach a chosen weapon and reject values that have no such type", () => {
  const weapon = choose(hero.weapons);
  const xml = compile(adjustment({ id: "pTest", name: "Test", inputs: [weapon], effects: [addTyped("luck", weaponBonus(weapon), 1)] }));
  expect(xml).toContain("#applybonus[BonLuck,field[pChosen].chosen,1]");
  expect(() => addTyped("resistance", attackBonus, 1)).toThrow("does not apply to attack");
  expect(() => addTyped("deflection", savingThrowBonus("all"), 1)).toThrow("does not apply to save");
  expect(() => addTyped("morale", { ...attackBonus, field: "abDC" }, 1)).toThrow("no bonus types");
});

test("an item can belong to any school of magic", () => {
  const xml = compile(catalog({ name: "Test", records: [
    wondrousItem({ id: "ioTest", name: "Test", slot: "torso", cost: 10, school: "conjuration" }),
  ] }));
  expect(xml).toContain('group="iSchool" tag="Conjur"');
});
