import { expect, test } from "bun:test";
import { compile } from "type20/herolab";
import {
  bonusOf, abilityModifier, abilityScore, add, adjustment, atLeast, below, capAt, characterLevel, checks,
  damageType, forEach, hero, matches, pickOf, records, sequenceOf, set, skillBonus, weaponBonus, when, where,
  type Action,
} from "type20/pf1";
import { analyzeAdjustment } from "../src/pf1/analysis";
import { parseXml } from "../tools/xml";
import { adjustments } from "./simulation/adjustments";
import { hero as makeHero } from "./simulation/expressions";

const skill = skillBonus(pickOf(records.stealth));
const slashing = { type: "weapon", group: "wType", tag: "S" } as const;
const rule = (...effects: Action[]) => adjustment({id:"pOrder",name:"Order",effects});
const evals = (...effects: Action[]) => parseXml(compile(rule(...effects))).one("thing").all("eval");

test("ordered arithmetic reads intermediate values, including a limit before an addition", () => {
  const read = add(checks.will, bonusOf(skill));
  const chain = sequenceOf(capAt(skill, 5), read, add(skill, 3));
  const h = makeHero();
  h.sheet.skStealth = 7;
  adjustments(compile(rule(chain)))("pOrder",{pIsOn:1},{hero:h});
  expect(h.sheet).toEqual({ skStealth:8, svWill:5 });
  expect(analyzeAdjustment(rule(chain, capAt(skill, 6))).analysis.conflicts.size).toBe(0);
  expect(analyzeAdjustment(rule(chain, add(skill, 1))).analysis.conflicts.size).toBeGreaterThan(0);
});

test("a sequence constrains independent steps and reports the step that misses a deadline", () => {
  const late = add(checks.attack, abilityModifier("CHA"));
  const steps = evals(sequenceOf(late, sequenceOf(add(checks.will, 1), add(checks.reflex, 2))));
  expect(steps).toHaveLength(1);
  expect(steps[0]!.text).toMatch(/attrmod[^]*svWill[^]*svRef/);
  expect(() => evals(sequenceOf(late, add(abilityScore("STR"), 1))))
    .toThrow(/Order.*step 2.*ability score bonuses.*preceding sequence step/);
});

test("a changing guard is evaluated once and a stable guard may span phases", () => {
  const late = add(checks.will, abilityModifier("CHA"));
  const guarded = when(below(bonusOf(skill), 3), sequenceOf(set(skill, 3), add(checks.will, 1)));
  const h = makeHero();
  h.sheet.skStealth = 1;
  adjustments(compile(rule(guarded)))("pOrder",{pIsOn:1},{hero:h});
  expect(h.sheet).toEqual({skStealth:3, svWill:1});
  expect(() => evals(when(below(bonusOf(skill), 3), sequenceOf(set(skill, 3), late))))
    .toThrow(/changing condition.*different stages/);
  const stable = evals(when(atLeast(characterLevel, 1), sequenceOf(add(skill, 3), late)));
  expect(stable.map(s => s.attr("phase"))).toEqual(["PostLevel","PostAttr"]);
  for (const s of stable) expect(s.text).toContain("#totallevelcount");
});

test("a weapon changing its type cannot lose the rest of a guarded sequence", () => {
  const effect = (delayed: boolean, filtered: boolean) => forEach(filtered ? where(hero.weapons, slashing) : hero.weapons, w => {
    const chain = sequenceOf(...damageType(w,"piercing","replace"),
      add(weaponBonus(w), delayed ? abilityModifier("CHA") : 1));
    return [filtered ? chain : when(matches(w,slashing), chain)];
  });
  for (const filtered of [true, false]) {
    const h = makeHero();
    h.weapons = [
      { fields: { Bonus: 2 }, tags: ["wType.S"] },
      { fields: { Bonus: 4 }, tags: ["wType.B"] },
    ];
    adjustments(compile(rule(effect(false, filtered))))("pOrder", { pIsOn: 1 }, { hero: h });
    expect(h.weapons).toEqual([
      { fields: { Bonus: 3 }, tags: ["wType.P"] },
      { fields: { Bonus: 4 }, tags: ["wType.B"] },
    ]);
    expect(() => evals(effect(true, filtered))).toThrow(/cannot be tested once/);
  }
});
