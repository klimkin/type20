import { expect, test } from "bun:test";
import { compile } from "type20/herolab";
import {
  add, attackBonus, catalog, choose, damageBonus, feat, hero, initiativeBonus, pickOf, records, skillBonus,
  weaponBonus, wondrousItem,
} from "type20/pf1";

type Records = Parameters<typeof catalog>[0]["records"];
const generate = (...entries: Records) => compile(catalog({ name: "Test", records: entries }));
const rush = { id: "fRush", name: "Rush", requirements: [] };

test("a feat toggle guards every phase of its effects", () => {
  const xml = generate(feat({ ...rush, toggle: "Charging", effects: [add(attackBonus, 1), add(damageBonus, 2)] }));
  expect(xml).toContain('field="actName" value="Charging"');
  expect(xml).toContain('group="User" tag="Activation"');
  expect(xml.match(/doneif \(tagis\[Helper.FtDisable\] <> 0\)\ndoneif \(field\[abilActive\].value = 0\)/g)).toHaveLength(2);
  expect(xml).not.toContain("pIsOn");
});

test("passive effects need no checkbox and item effects require wearing the item", () => {
  const passive = generate(feat({ ...rush, effects: [add(initiativeBonus, 2)] }));
  expect(passive).not.toContain("abilActive");
  expect(passive).not.toContain("Activation");
  const item = generate(wondrousItem({
    id: "ioCap", name: "Cap", slot: "head", cost: 10, toggle: true,
    effects: [add(skillBonus(pickOf(records.perception)), 3)],
  }));
  expect(item).toContain("doneif (field[gIsEquip].value = 0)\ndoneif (field[abilActive].value = 0)");
  expect(item).not.toContain("actName");
});

test("records reject empty toggles and adjustment controls", () => {
  expect(() => feat({ ...rush, toggle: true })).toThrow("Toggle without effects");
  expect(() => feat({ ...rush, toggle: "", effects: [add(attackBonus, 1)] })).toThrow("Empty toggle label");
  expect(() => feat({ ...rush, effects: [add(weaponBonus(choose(hero.weapons)), 1)] })).toThrow("Undeclared adjustment input");
});
