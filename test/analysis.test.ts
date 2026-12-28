import { expect, test } from "bun:test";
import {
  bonusOf, ability, abilityModifier, abilityScore, activation, activations, add, adjustment, appendDescription, below,
  capAt, checks, damageType, feat, forEach, hero, keen, matches, multiply, pickOf, skills, set,
  signed, skillBonus, weaponBonus, when, where, type Action, type Adjustment,
} from "type20/pf1";
import { analyzeAdjustment } from "../src/pf1/analysis";
import { compile } from "type20/herolab";
import { pathfinder } from "./simulation/pathfinder";

const skill = skillBonus(pickOf(skills.stealth));
const read = add(checks.will, bonusOf(skill));
const raise = add(skill, abilityModifier("CHA"));
const sharp = { type: "weapon", group: "Helper", tag: "Keen" } as const;
const base = { id: "pScan", name: "Scan" };
const report = (rule: Adjustment) => [...analyzeAdjustment(rule).analysis.conflicts];
const conflicts = (...effects: Action[]) => report(adjustment({ ...base, effects }));

test("activation and ability reads are analyzed with each granting parent", () => {
  for (const child of [activation, ability]) {
    const grants = [child({ id: "aFocus", name: "Focus", effects: [read] })];
    expect(report(adjustment({ ...base, grants, effects: [raise] })).join()).toMatch(/Scan.*Focus.*Stealth/);
    expect(report(adjustment({ ...base, grants, effects: [add(checks.attack, 1)] }))).toEqual([]);
  }
});

test("distinct instances interact but mutually exclusive profiles do not", () => {
  const grant = activations({ id: "aMany", name: "Choices",
    instances: [1,2].map(value => ({value,label:"Choice " + value})),
    effects: value => [set(skill, value)],
  });
  expect(report(adjustment({ ...base, grants: [grant] }))).toHaveLength(1);
  const profiles = [{id:"tA", name:"A", effects:[read]}, {id:"tB", name:"B", effects:[raise]}];
  expect(report(adjustment({ ...base, profiles }))).toEqual([]);
  expect(report(adjustment({ ...base, profiles, effects: [add(skill, 2)] }))).toHaveLength(1);
});

test("conflicts include nested guards, filters and assignments on overlapping picks", () => {
  const change = forEach(hero.weapons, w => [keen(w)]);
  const filter = forEach(where(hero.weapons, sharp), w => [add(weaponBonus(w), 1)]);
  const guard = forEach(hero.weapons, w => [when(matches(w, sharp), add(checks.attack, 1))]);
  for (const other of [guard, filter]) {
    expect(conflicts(change, other)).toHaveLength(1);
    expect(conflicts(other, change)).toHaveLength(1);
  }
  expect(conflicts(forEach(hero.weapons,w => damageType(w,"slashing","add")), filter)).toEqual([]);
  const allSkills = forEach(hero.skills, s => [add(skillBonus(s), 1)]);
  expect(conflicts(allSkills, raise)).toEqual([]);
  expect(conflicts(allSkills, set(skill, 4))).toHaveLength(1);
});

test("single guarded changes, final reads and compatible operations are safe", () => {
  expect(conflicts(when(below(bonusOf(skill), 3), set(skill, 3)))).toEqual([]);
  expect(conflicts(when(below(bonusOf(skill), 3), set(skill, 3), add(checks.attack, 1)))).toHaveLength(1);
  expect(conflicts(multiply(skill, 2), multiply(skill, 3))).toEqual([]);
  expect(conflicts(multiply(skill, 2), raise)).toHaveLength(1);
  expect(conflicts(appendDescription(signed(bonusOf(skill))), raise, capAt(skill, 3))).toEqual([]);
  expect(conflicts(raise, add(abilityScore("CHA"), 2))).toEqual([]);
  // @ts-expect-error The conflict report also protects callers without types.
  expect(conflicts(capAt(abilityScore("STR"), 18)).join()).toContain("only accept additions");
});

test("a resource read and an active change use the same report", () => {
  expect(() => feat({ id: "fTrial", name: "Trial", uses: {count: bonusOf(skill), per:"day"}, effects:[raise] }))
    .toThrow(/resource.*Stealth/);
});

test("a reused action applies once unconditionally and again when Charisma permits", () => {
  const addOne = add(skill, 1);
  const rule = adjustment({ ...base, effects: [addOne, when(below(bonusOf(checks.attack), abilityModifier("CHA")), addOne)] });
  const run = pathfinder(compile(rule));
  for (const [aCHA, expected] of [[10, 1], [12, 2]] as const) {
    const result = run({ scores: { aCHA }, skills: { skStealth: { base: 0 } } }, { id: rule.id });
    expect(result.totals.skStealth).toBe(expected);
  }
});

test("exclusive profiles permit assignments in either profile order (docs/semantics.md What counts as one record)", () => {
  const a = { id: "tFirst", name: "First", effects: [set(skill, 2)] };
  const b = { id: "tLast", name: "Last", effects: [set(skill, 5)] };
  for (const profiles of [[a, b], [b, a]])
    expect(report(adjustment({ ...base, profiles }))).toEqual([]);
});

test("activation instances remain independent changes in either instance order (docs/semantics.md Conditions)", () => {
  for (const values of [[1, 2], [2, 1]]) {
    const grant = activations({ id: "aCopies", name: "Copies",
      instances: values.map(value => ({ value, label: "Copy " + value })),
      effects: value => [set(skill, value)] });
    expect(report(adjustment({ ...base, grants: [grant] })).join()).toMatch(/another instance/);
  }
});
