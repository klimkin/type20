import { expect, test } from "bun:test";
import { compile } from "type20/herolab";
import {
  above, adjustment, appendDescription, enhancement, forEach, hero, join, nameOf, numberText,
  raceDefinition, tagNames, title, view, when, type Label,
} from "type20/pf1";

test("natural attacks can be filtered, counted and used as weapons", () => {
  const xml = compile(adjustment({
    id: "pTalons", name: "Talons",
    effects: [
      forEach(hero.naturalAttacks.ofKind("talons"), attack => [
        appendDescription(join(attack.name, " ", attack.damageDice)),
        when(above(attack.count, 1), enhancement(attack.weapon, 1)),
      ]),
    ],
  }));
  // Both phases must keep their weapon binding and species-independent filter.
  expect(xml.match(/foreach pick in hero from BaseNatWep where "thingid.wTalon"/g)).toHaveLength(2);
  expect(xml).toContain('eachpick.field[name].text & " " & eachpick.tagnames[wMain.?,"/"]');
  expect(xml).toContain("if (maximum(1,eachpick.tagmax[Value.?]) > 1) then");
  expect(xml).toContain("#applybonus[BonEnhance,eachpick,1]");
  expect(xml).not.toContain("wClaw");
});

test("race definitions can check attack links without assuming live values", () => {
  const race = raceDefinition("rmEagle");
  const xml = compile(adjustment({
    id: "pEagle", name: "Eagle",
    effects: [when(race.hasNaturalAttack("talons"), title(race.name))],
  }));
  expect(xml).toContain("state.thing[rmEagle].isbootstrap[wTalon]");
  expect(xml).not.toContain("eachpick");
  // @ts-expect-error A race definition cannot supply a weapon's dice.
  void race.damageDice;
  // @ts-expect-error Use the same attack kinds as creature forms.
  hero.naturalAttacks.ofKind("wTalon");
});

test("a view preserves the original loop scope for labels and numeric fields", () => {
  const entries = view(hero.armor, armor => ({ name: nameOf(armor), category: tagNames(armor, "EquipType") }));
  const describe = (label: Label) => compile(adjustment({ id: "pView", name: "View", effects: [title(label)] }));
  let escaped: Label = "";
  const loop = forEach(entries, entry => {
    escaped = entry.category;
    return [appendDescription(join(entry.name, " ", entry.category))];
  });
  const xml = compile(adjustment({ id: "pArmor", name: "Armor", effects: [loop] }));
  expect(xml).toContain('eachpick.tagnames[EquipType.?,"/"]');
  expect(() => describe(escaped)).toThrow("outside its loop");
  forEach(hero.naturalAttacks, attack => {
    escaped = numberText(attack.count);
    return [appendDescription(attack.summary)];
  });
  expect(() => describe(escaped)).toThrow("outside its loop");
  expect(() => describe(tagNames({ kind: "fixed", id: "mNatural", type: "armor" }, "bad]"))).toThrow("Invalid identifier");
});
