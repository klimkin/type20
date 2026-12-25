import { expect, test } from "bun:test";
import { compile } from "type20/herolab";
import { bonusOf, abilityModifier, add, adjustment, against, atLeast, capAt, characterLevel, checks, sequenceOf, when } from "type20/pf1";
import { explain } from "../src/explain";
import gear from "../examples/gear";

import study from "../examples/field-study";
import shared from "../examples/shared-abilities";
import { parseXml } from "../tools/xml";
import { abilityScore, pickOf, records, skillBonus } from "type20/pf1";

test("author errors use game names and explain retains Hero Lab timings and IDs", () => {
  const identity = { id: "pT20X", name: "Woodcraft" };
  const survival = skillBonus(pickOf(records.survival));
  const rule = adjustment({ ...identity, effects: [add(survival, 1), add(checks.will, bonusOf(survival))] });
  expect(() => compile(rule)).toThrow(/Woodcraft[^]*Survival.*Will/);
  expect(() => compile(rule)).not.toThrow(/pT20X|skSurvival/);
  expect(explain(rule)).toMatch(/pT20X[^]*skSurvival/);
  const timed = adjustment({ ...identity, effects: [add(abilityScore("STR"), abilityModifier("CHA"))] });
  expect(() => compile(timed)).toThrow(/Woodcraft.*Charisma modifier.*Strength/);
  expect(() => compile(timed)).not.toThrow(/PreAttr|PostAttr|attrmod|pT20X/);
  expect(explain(timed)).toMatch(/PreAttr\/10000.*attrmod.*PostAttr\/1000/);
});

test("reports use the stages chosen for real effects and include their reasons", () => {
  const rule = adjustment({ id: "pFocus", name: "Battle focus", effects: [
    when(atLeast(characterLevel, 3), sequenceOf(add(checks.attack, abilityModifier("CHA")), capAt(checks.attack, 5))),
  ]});
  const report = explain(rule);
  expect(report).toBe(explain(rule));
  const evaluation = parseXml(compile(rule)).one("thing").one("eval");
  expect(report).toContain(evaluation.attr("phase") + "/" + evaluation.attr("priority"));
  expect(report).toMatch(/when character level atLeast 3.*sequence step 1\/2.*Charisma modifier/);
  expect(report).toMatch(/sequence step 2\/2.*capAt/);
});

test("reports distinguish native stacking, conditional notes and opaque programs", () => {
  expect(explain(gear)).toMatch(/equipped[^]*Strength[^]*Native enhancement bonus stacking[^]*PreAttr\/10000/);
  expect(explain(gear)).toContain("supplements fClothCold");

  expect(explain(study)).toContain("opaque");
  expect(explain(shared).match(/activation Focus/g)).toHaveLength(2);
});

test("situational bonuses explain the condition without claiming a mechanical change", () => {
  const report = explain(adjustment({ id: "pAlert", name: "Alert", effects: [
    against("traps", add(checks.reflex, 2)),
  ] }));
  expect(report).toContain("shows a note on Reflex for 2 vs. traps");
  expect(report).not.toContain("Additive contribution");
});

test("explain names conflicts even when compilation rejects a rule", () => {
  const rule = adjustment({id:"pRead", name:"Read", effects:[add(checks.attack, 1), add(checks.will, bonusOf(checks.attack))]});
  expect(explain(rule)).toMatch(/Conflict: .*Attack.*Will/);
});
