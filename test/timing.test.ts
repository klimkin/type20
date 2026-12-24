import { test, expect } from "bun:test";
import { compile } from "type20/herolab";
import {
  abilityModifier, abilityScore, add, adjustment, all, atLeast, attackBonus, initiativeBonus, savingThrowBonus, baseAttack,
  characterLevel, classLevels, damageBonus, flankingBonus, floorDivide, forEach, hero,
  maximum, plus, skillBonus, when, type Action,
} from "type20/pf1";
import { parseXml } from "../tools/xml";

function evaluations(...effects: Action[]) {
  return parseXml(compile(adjustment({ id: "pTiming", name: "Timing", effects }))).one("thing");
}

test("a bonus waits for its latest input without delaying unrelated effects", () => {
  const modifier = abilityModifier("CHA");
  const rule = evaluations(
    add(attackBonus, 1), add(attackBonus, modifier), add(initiativeBonus, abilityScore("DEX")),
    add(damageBonus, maximum(1, floorDivide(plus(baseAttack, modifier), 2))),
    add(savingThrowBonus("will"), modifier), add(savingThrowBonus("fortitude"), classLevels("Fighter")),
    add(initiativeBonus, characterLevel), add(damageBonus, baseAttack),
  );
  expect(rule.one("eval", { phase: "PreLevel" }).text).not.toContain("#");
  expect(rule.one("eval", { phase: "PreAttr" }).text).toContain("#BAB[]");
  const level = rule.one("eval", { phase: "PostLevel" }).text;
  expect(level).toContain("#totallevelcount[]");
  expect(level).toContain("#levelcount[Fighter]");
  const attributes = rule.one("eval", { phase: "PostAttr" }).text;
  for (const id of ["svWill", "Attack", "Initiative", "Damage"]) expect(attributes).toContain("hero.child[" + id + "]");
  expect(attributes).toContain("#attrmod[aCHA]");
});

test("nested guards constrain each effect, even when its own amount is constant", () => {
  const rule = evaluations(when(all(atLeast(characterLevel, 3), atLeast(abilityScore("WIS"), 12)),
    forEach(hero.skills, skill => [add(skillBonus(skill), 1)])));
  expect(rule.one("eval").attr("phase")).toBe("PostAttr");
  expect(() => evaluations(when(atLeast(abilityScore("WIS"), 12), add(flankingBonus, 1))))
    .toThrow(/pTiming.*conditionBonus.*attrvalue.*PostAttr/);
});
