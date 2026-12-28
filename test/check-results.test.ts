import { expect, test } from "bun:test";
import { compile } from "type20/herolab";
import {
  abilityModifier, above, add, adjustment, atLeast, bonusOf, capAt, characterLevel, checks, counter, floorAt, floorDivide, luck,
  maximum, minimum, minus, morale, multiply, pickOf, plus, skills, sequenceOf, set,
  skillBonus, times, when, type Action,
} from "type20/pf1";
import { pathfinder } from "./simulation/pathfinder";
import { valid } from "./simulation/script";

// docs/simulator.md, December 28 Classic comparison trial.
test("calculated comparisons follow Charisma in both directions", () => {
  expect(() => valid("validif (2 >= (0 + 2))", {})).toThrow(/right-side expression/);
  const left = plus(abilityModifier("CHA"), 1), right = plus(characterLevel, 2);
  const run = pathfinder(compile(adjustment({ id: "pCompare", name: "Compare", effects: [
    when(above(left, right), add(checks.fortitude, 3)),
    when(atLeast(right, left), add(checks.will, 4)),
    when(atLeast(2, right), add(checks.reflex, 5)),
  ] })));
  for (const [aCHA, svFort, svWill] of [[10, 0, 4], [12, 0, 4], [16, 3, 0]] as const)
    expect(run({ scores: { aCHA }, level: 0 }, { id: "pCompare" }).totals).toMatchObject({ svFort, svRef: 5, svWill });
});

const stealth = skillBonus(pickOf(skills.stealth));
const n = counter();
function trial(...effects: Action[]) {
  const rule = adjustment({ id: "pTrial", name: "Trial", inputs: [n], effects });
  const run = pathfinder(compile(rule));
  return (value = 0, enabled = true) => run({ saves: { svWill: 3 }, skills: { skStealth: { base: 0 } } },
    { id: rule.id, fields: { pAdjust: value, pIsOn: Number(enabled) } });
}

test("typed contributions affect the save but stay out of its additive field", () => {
  const result = trial(add(checks.saves, 2), add(checks.will, morale(4)))();
  expect(result.hero.sheet.svWill).toBe(2);
  expect(result.totals).toMatchObject({ svWill: 9, svFort: 2 });
  const run = trial(add(checks.saves, luck(3)), add(checks.will, luck(2)), add(checks.will, morale(-2)),
    add(checks.will, morale(4)), add(checks.will, morale(-1)));
  expect(run().totals).toMatchObject({ svWill: 8, svFort: 3 });
  expect(run(0, false).totals.svWill).toBe(3);
});

test("a threshold includes equality and negative division rounds down", () => {
  const value = floorDivide(times(plus(n, 1), minus(7, 2)), 3);
  const run = trial(sequenceOf(set(stealth, value), multiply(stealth, 2),
    when(atLeast(bonusOf(stealth), 10), add(checks.will, maximum(0, minimum(12, bonusOf(stealth)))))));
  expect(run(2).totals).toMatchObject({ skStealth: 10, svWill: 13 });
  expect(run(-2).totals).toMatchObject({ skStealth: -4, svWill: 3 });
});

test("standalone bounds apply last and explicit bounds apply at their step", () => {
  const actions = [capAt(stealth, 3), floorAt(stealth, 1), add(stealth, 5)];
  expect(trial(...actions)().totals.skStealth).toBe(3);
  expect(trial(when(atLeast(n, 1), capAt(stealth, 3)), add(stealth, 5))(1).totals.skStealth).toBe(3);
  expect(trial(sequenceOf(...actions))().totals.skStealth).toBe(6);
});
