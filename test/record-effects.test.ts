import { expect, test } from "bun:test";
import { compile } from "type20/herolab";
import {
  abilityModifier, add, attackBonus, initiativeBonus, savingThrowBonus, catalog, choose, components, damageBonus, feat,
  hero, itemSpell, pickOf, plus, record, records, senses, skillBonus, weaponBonus, weaponProperty, wondrousItem,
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

test("daily uses and grants work on feats, wondrous items and properties", () => {
  const options = { uses: { count: 2, per: "day" }, grants: [senses.scent, senses.lowLight] } as const;
  const item = { id: "ioLens", name: "Lens", cost: 1, ...options };
  for (const entry of [
    feat({ ...rush, ...options }),
    wondrousItem({ ...item, slot: "eyes" }), weaponProperty({ ...item, price: { bonus: 1 } }),
  ]) {
    const xml = generate(entry);
    expect(xml).toContain('field="trkMax" value="2"');
    expect(xml).toContain('group="Usage" tag="Day"');
    expect(xml).toContain('group="User" tag="Tracker"');
    expect(xml).toContain('<bootstrap thing="xScent">');
    expect(xml).toContain('<bootstrap thing="raLowLight">');
    if (entry.component === "Wondrous")
      expect(xml.match(/fieldval:gIsEquip <> 0/g)).toHaveLength(2);
  }
});

test("calculated uses stay independent of a feat's activation", () => {
  const xml = generate(feat({
    id: "fEcho", name: "Echo", uses: { count: plus(3, abilityModifier("CHA")), per: "day" },
    toggle: true, effects: [add(savingThrowBonus("will"), 1)],
  }));
  const tracker = xml.match(/<eval phase="PostAttr"[^]*?<\/eval>/)![0];
  expect(tracker).toContain("field[trkMax].value += (3 + #attrmod[aCHA])");
  expect(tracker).toContain("Helper.FtDisable");
  expect(tracker).not.toContain("abilActive");
  expect(xml).toContain("field[abilActive].value = 0");
  expect(() => feat({ ...rush, uses: { count: 0, per: "day" } })).toThrow("positive use count");
});

test("equipment spells require a fixed daily count and use their own spell for information by default", () => {
  const spec = {
    id: "ioStar", name: "Star", slot: "neck" as const, weight: 1, cost: 10,
    grants: [itemSpell(record(components.spells, "spLight0"))],
  };
  expect(() => wondrousItem(spec)).toThrow("fixed daily");
  expect(() => wondrousItem({ ...spec, uses: { count: 2, per: "roundsPerDay" } })).toThrow("fixed daily");
  const xml = generate(wondrousItem({ ...spec, uses: { count: 3, per: "day" } }));
  expect(xml).toContain('group="SpInfo" tag="spLight0"');
  expect(xml).toContain('<assignval field="trkMax" value="3"');
  expect(xml).not.toContain('group="User" tag="Tracker"');
});
