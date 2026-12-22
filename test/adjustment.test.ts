import { expect, test } from "bun:test";
import { compile } from "type20/herolab";
import { add, adjustment, choose, counter, hero, maximum, minus, plus, skillBonus, times, weaponBonus } from "type20/pf1";
import { capAt, damageType, enhancement, floorAt, ignoreArmorSpeed, multiply, set } from "type20/pf1";
import examples, { critical, slashing, weaponAdjustment } from "../examples/adjustments";
import training from "../examples/training";
import { all, any, below, equal, forEach, matches, melee, shields, when, where, type Action } from "type20/pf1";
import { study } from "../examples/adjustments";

test("selected equipment and class DCs use independent guarded schedules", () => {
  const xml = compile([...examples, training]);
  expect(xml).toContain('group="Adjustment" tag="YourWep"');
  expect(xml).toContain('phase="First" priority="20000"');
  expect(xml).toContain("doneif (field[pIsOn].value = 0)\ndoneif (field[pChosen].ischosen = 0)\nfield[pChosen].chosen.field[Bonus].value += field[pAdjust].value");
  expect(xml).toContain('group="Adjustment" tag="ClassAbil"');
  expect(xml).toContain('phase="Final" priority="20000"');
  expect(xml).toContain("field[pChosen].chosen.field[abDC].value += field[pAdjust].value");
  expect(() => compile([...examples, weaponAdjustment])).toThrow("Duplicate thing");
});

test("collection filters constrain both menus and iteration, and cannot escape scope", () => {
  expect(compile(study)).toContain('if (field[pAdjust].value > 0) then\n  foreach pick in hero from BaseSkill where "Helper.SkCatKnow"\n    eachpick.field[Bonus].value += field[pAdjust].value\n  nexteach\nendif');
  const shield = choose(where(hero.armor, shields));
  const rule = adjustment({
    id: "pWall", name: "Shield Wall", inputs: [shield],
    effects: [when(all(matches(shield, shields), any(equal(1, 1), below(1, 2))),
      ...ignoreArmorSpeed(shield), enhancement(shield, 2))],
  });
  const xml = compile(rule);
  expect(xml).toContain('field="pCandExpr" value="component.BaseArmor &amp; EquipType.Shield"');
  expect(xml.match(/\.tagis\[EquipType.Shield\]/g)).toHaveLength(2);
  expect(xml.match(/endif/g)).toHaveLength(2);
  expect(xml).toContain("((1 = 1) | (1 < 2))");
  const leaked: Action[] = [];
  const loop = forEach(hero.weapons, weapon => {
    leaked.push(add(weaponBonus(weapon), 1));
    return leaked;
  });
  expect(() => compile({ ...rule, effects: [loop, ...leaked] })).toThrow("outside");
  expect(() => compile({ ...rule, effects: [forEach(hero.skills, () => [loop])] })).toThrow("Nested");
  // @ts-expect-error Armor filters cannot target a weapon menu.
  where(hero.armor, melee);
});

test("weapon property replacement clears conflicts, additions preserve existing types", () => {
  expect(compile(critical)).toContain([
    "delete[wCritMin.?]", "delete[Helper.Keen]", "delete[Broadcast.ImpCrit]",
    'assignstr["wCritMin." & (20 - field[pAdjust].value)]',
  ].map(op => "perform field[pChosen].chosen." + op).join("\n"));
  expect(compile(slashing)).toContain("delete[wType.?]\nperform field[pChosen].chosen.assign[wType.S]");
  const blade = choose(hero.weapons);
  const xml = compile({ ...slashing, inputs: [blade], effects: damageType(blade, "piercing", "add") });
  expect(xml).not.toContain("delete");
  expect(xml).toContain("assign[wType.P]");
  expect(xml).toContain('tag="NoIncr"');
});

test("armor effects and numeric operations preserve ordering within their evaluation", () => {
  const armor = choose(hero.armor);
  const skill = choose(hero.skills);
  const stat = skillBonus(skill);
  const xml = compile(adjustment({
    id: "pFitted", name: "Fitted", inputs: [armor, skill],
    effects: [...ignoreArmorSpeed(armor), enhancement(armor, 2),
      set(stat, 3), multiply(stat, 2), floorAt(stat, 4), capAt(stat, 5)],
  }));
  expect(xml).toContain("delete[ArmorCateg.SlowsEx]");
  expect(xml).toContain("#applybonus[BonEnhance,field[pChosen].chosen,2]");
  const value = "field[pChosen2].chosen.field[Bonus].value";
  expect(xml).toContain([3, `${value} * 2`, `maximum(${value},4)`, `minimum(${value},5)`]
    .map(rhs => value + " = " + rhs).join("\n"));
});

test("input identity distinguishes two menus and composes runtime arithmetic", () => {
  const first = choose(hero.skills);
  const second = choose(hero.skills);
  const n = counter({ min: 1, max: 4 });
  const rule = adjustment({
    id: "pTwo", name: "Assist", inputs: [first, second, n],
    effects: [add(skillBonus(second), maximum(1, minus(plus(skillBonus(first), times(n, 2)), 3)))],
  });
  const xml = compile(rule);
  expect(xml).toContain('field="pAdjust" value="1"');
  expect(xml).toContain("doneif (field[pChosen2].ischosen = 0)");
  expect(xml).toContain("field[pChosen2].chosen.field[Bonus].value += maximum(1,((field[pChosen].chosen.field[Bonus].value + (field[pAdjust].value * 2)) - 3))");
  expect(() => compile({ ...rule, inputs: [first, n] })).toThrow("Undeclared");
  expect(() => compile({ ...rule, inputs: [first, second, first] })).toThrow("Duplicate input");
  expect(() => compile({ ...rule, inputs: [first, second, choose(hero.skills)] })).toThrow("two selections");
  expect(() => compile({ ...rule, inputs: [n, counter()] })).toThrow("one adjustment counter");
  expect(() => compile({ ...rule, inputs: [counter({ min: 8, max: 1 })] })).toThrow("range");
  expect(() => compile({ ...rule, effects: [add(skillBonus(first), NaN)] })).toThrow("integer");
  // @ts-expect-error Equipment operations cannot target a skill.
  weaponBonus(first);
});
