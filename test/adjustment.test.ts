import { expect, test } from "bun:test";
import { compile } from "type20/herolab";
import { add, adjustment, choose, counter, hero, maximum, minus, plus, skillBonus, times, weaponBonus } from "type20/pf1";
import examples, { weaponAdjustment } from "../examples/adjustments";
import training from "../examples/training";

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
