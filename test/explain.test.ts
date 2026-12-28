import { expect, test } from "bun:test";
import { compile } from "type20/herolab";
import {
  abilityModifier, abilityScore, add, adjustment, against, all, any, atLeast, baseAttack, bonusOf, capAt, characterLevel, checks,
  feat, feats, hasFeat, hasRecord, annotate, extraDamage, matches, choose, components, dodgeBonus, enhancement, hero, multiply, naturalArmorBonus, pickOf, record, skills, sequenceOf, set,
  skillBonus, skillRanks, weaponBonus, when,
} from "type20/pf1";
import { explain } from "../src/explain";
import gear from "../examples/gear";
import reading from "../rules/harrowing";
import patrol from "../examples/river-patrol";
import study from "../examples/advanced/field-study";
import shared from "../examples/shared-abilities";
import { parseXml } from "../tools/xml";

const identity = { id: "pT20X", name: "Night Hunter" };

test("conditions use the same game names for installed and authored records", () => {
  const own = feat({ id: "fFocus", name: "Quiet Focus" });
  for (const [target, name] of [[feats.powerAttack, "Power Attack"], [own, "Quiet Focus"]] as const) {
    for (const guard of [hasRecord(target), hasFeat(target)]) {
      const report = explain(adjustment({ ...identity, effects: [when(guard, add(checks.will, 2))] }));
      expect(report).toContain("when the hero has " + name);
      expect(report).not.toMatch(/exists|fPowerAtt|fFocus|hasfeat|svWill/);
    }
  }
  const condition = hasRecord(record(components.feats, "fUnknown"));
  expect(explain(adjustment({ ...identity, effects: [when(condition, add(checks.will, 1))] })))
    .toContain("when the hero has fUnknown");
});

test("weapon notes explain the change, the chosen weapon and its damage type", () => {
  const weapon = choose(hero.weapons);
  const description = explain(adjustment({ ...identity, inputs: [weapon], effects: [
    annotate(weapon, " (sharp)"),
    when(matches(weapon, { type: "weapon", group: "wType", tag: "S" }), extraDamage(weapon, "1d6")),
  ] }));
  expect(description).toContain("appends to the name of the chosen weapon");
  expect(description).toContain("when the chosen weapon has slashing damage");
  expect(description).toContain("shows extra damage for the chosen weapon");
});

test("conflicts name the rule, ID and targets consistently with explain", () => {
  const survival = skillBonus(pickOf(skills.survival));
  const rule = adjustment({ ...identity, effects: [add(survival, 1), add(checks.will, bonusOf(survival))] });
  expect(() => compile(rule)).toThrow(/^Night Hunter \(pT20X\)[^]*adds 1 to Survival.*Will/);
  expect(() => compile(rule)).not.toThrow(/skSurvival|svWill/);
  expect(explain(rule)).toMatch(/^Night Hunter \(pT20X\)[^]*Conflict: .*Survival.*Will/);
});

test("timing diagnostics give the game reason before the two Hero Lab stages", () => {
  const timed = adjustment({ ...identity, effects: [add(naturalArmorBonus, skillRanks(skills.survival))] });
  const reason = "Natural armor is calculated before skill ranks are known. [PreLevel 10000 → PostAttr 12000]";
  expect(() => compile(timed)).toThrow(/^Night Hunter \(pT20X\).*Survival ranks.*natural armor/);
  expect(() => compile(timed)).toThrow(reason);
  expect(explain(timed)).toContain(reason);
  const scores = adjustment({ ...identity, effects: [add(abilityScore("STR"), abilityModifier("CHA"))] });
  expect(() => compile(scores)).toThrow(/Charisma modifier.*Strength.*\[PreAttr 10000 → PostAttr 1000\]$/);
  expect(explain(scores)).toMatch(/PreAttr\/10000.*attrmod.*PostAttr\/1000/);
});

test("chosen weapons and distinct AC targets have player-facing names", () => {
  const weapon = choose(hero.weapons);
  const target = weaponBonus(weapon);
  const rule = adjustment({ ...identity, inputs: [weapon], effects: [
    add(target, 1), set(target, 2), add(dodgeBonus, 1), set(dodgeBonus, 3),
  ] });
  expect(() => compile(rule)).toThrow(/the chosen weapon[^]*dodge bonus to AC/);
  expect(explain(rule)).toMatch(/the chosen weapon[^]*dodge bonus to AC/);
});

test("weapon enhancement conflicts suggest a sequence that can actually run", () => {
  const weapon = choose(hero.weapons);
  const base = { ...identity, inputs: [weapon] };
  for (const [operation, amount] of [[multiply, 1], [set, 3]] as const) {
    const first = operation(weaponBonus(weapon), 2);
    const early = add(weapon, enhancement(amount));
    const fix = "add(weaponBonus(weapon), enhancement(" + amount + "))";
    for (const effects of [[first, early], [early, first], [sequenceOf(early, first)], [sequenceOf(first, early)]]) {
      const rule = adjustment({ ...base, effects });
      expect(() => compile(rule)).toThrow(fix);
      expect(explain(rule)).toContain(fix);
    }
    const corrected = sequenceOf(first, add(weaponBonus(weapon), enhancement(amount)));
    const xml = compile(adjustment({ ...base, effects: [corrected] }));
    expect(xml).toMatch(/field\[Bonus\]\.value = .*\n#applybonus\[BonEnhance/);
  }
});

test("a custom record supplies its own name or falls back to the ID", () => {
  for (const name of [undefined, "Tracking"]) {
    const skill = skillBonus(pickOf(record(components.skills, "skCustom", name)));
    const rule = adjustment({ ...identity, effects: [add(skill, 1), set(skill, 2)] });
    const expected = "adds 1 to " + (name ?? "skCustom");
    expect(() => compile(rule)).toThrow(expected);
    expect(explain(rule)).toContain(expected);
  }
});

test("reports use the stages chosen for real effects and include their reasons", () => {
  const rule = adjustment({ id: "pFocus", name: "Battle focus", effects: [
    when(atLeast(characterLevel, 3), sequenceOf(add(checks.attack, abilityModifier("CHA")), capAt(checks.attack, 5))),
  ]});
  const report = explain(rule);
  expect(report).toBe(explain(rule));
  const evaluation = parseXml(compile(rule)).one("thing").one("eval");
  expect(report).toContain(evaluation.attr("phase") + "/" + evaluation.attr("priority"));
  expect(report).toMatch(/when character level is at least 3.*sequence step 1\/2.*Charisma modifier/);
  expect(report).toMatch(/sequence step 2\/2.*capAt/);
});

test("reports distinguish native stacking, conditional notes and opaque programs", () => {
  expect(explain(gear)).toMatch(/equipped[^]*Strength[^]*Native enhancement bonus stacking[^]*PreAttr\/10000/);
  expect(explain(gear)).toContain("supplements fClothCold");
  expect(explain(patrol)).toMatch(/Guarded Stance[^]*Constitution modifier[^]*melee/);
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

test("a pooled tracker explains its draw policy and expiry", () => {
  const report = explain(reading);
  expect(report).toContain("9 without replacement");
  expect(report).toContain("Ends: allConsumed");
  expect(report).toContain("Tracker lifecycle");
});

test("the explanation keeps nested alternatives inside their shared condition", () => {
  const condition = all(atLeast(characterLevel, 5), any(atLeast(baseAttack, 3), atLeast(abilityModifier("CHA"), 2)));
  const report = explain(adjustment({ ...identity, effects: [when(condition, add(checks.attack, 1))] }));
  expect(report).toMatch(/when all\(character level is at least 5, any\(.*is at least 3, Charisma modifier is at least 2\)\)/);
});

test("explain names conflicts even when compilation rejects a rule", () => {
  const rule = adjustment({id:"pRead", name:"Read", effects:[add(checks.attack, 1), add(checks.will, bonusOf(checks.attack))]});
  expect(explain(rule)).toMatch(/Conflict: .*Attack.*Will/);
});
