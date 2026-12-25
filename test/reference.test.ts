import { expect, test } from "bun:test";
import {
  add, atLeast, bonusOf, capAt, checks, competence, counter, floorAt, floorDivide, luck, maximum, minimum,
  minus, morale, multiply, pickOf, plus, records, sequenceOf, set, skillBonus, times, when,
} from "type20/pf1";
import { reference } from "./simulation/reference";

const stealth = skillBonus(pickOf(records.stealth));
const checksAtZero = { svWill: { base: 0 }, skStealth: { base: 0 } };

test("reference keeps typed contributions out of the additive field", () => {
  const trial = { checks: { svWill: { base: 3 }, svFort: { base: 0 } } };
  expect(reference([add(checks.saves, 2), add(checks.will, morale(4))], trial)).toEqual({
    fields: { svWill: 2, svFort: 2 }, totals: { svWill: 9, svFort: 2 },
  });
  const changes = [add(checks.saves, luck(3)), add(checks.will, luck(2)), add(checks.will, morale(-2)),
    add(checks.will, morale(4)), add(checks.will, morale(-1))];
  expect(reference(changes, trial).totals).toEqual({ svWill: 8, svFort: 3 });
  expect(reference(changes, { ...trial, enabled: false }).totals.svWill).toBe(3);
});

test("reference evaluates sequences, guards and arithmetic independently of script generation", () => {
  const n = counter();
  const value = floorDivide(times(plus(n, 1), minus(7, 2)), 3);
  const effects = [sequenceOf(set(stealth, value), multiply(stealth, 2),
    when(atLeast(bonusOf(stealth), 9), add(checks.will, maximum(0, minimum(12, bonusOf(stealth))))))];
  expect(reference(effects, { checks: checksAtZero, counter: 2 }).totals).toEqual({ skStealth: 10, svWill: 10 });
  expect(reference(effects, { checks: checksAtZero, counter: -2 }).totals).toEqual({ skStealth: -4, svWill: 0 });
});

test("reference applies standalone bounds last and explicit bounds at their step", () => {
  const actions = [capAt(stealth, 3), floorAt(stealth, 1), add(stealth, 5)];
  const trial = { checks: checksAtZero };
  expect(reference(actions, trial).totals.skStealth).toBe(3);
  expect(reference([when(atLeast(2, 1), capAt(stealth, 3)), add(stealth, 5)], trial).totals.skStealth).toBe(3);
  expect(reference([sequenceOf(...actions)], trial).totals.skStealth).toBe(6);
  expect(() => reference([add(checks.attack, competence(1))], trial)).toThrow("fixed save or skill");
});
