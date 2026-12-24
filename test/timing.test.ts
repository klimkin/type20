import { test, expect } from "bun:test";
import { compile } from "type20/herolab";
import {
  abilityModifier, abilityScore, add, adjustment, all, atLeast, checks, baseAttack,
  capAt, catalog, characterLevel, classLevels, damageBonus, feat, flankingBonus, floorDivide, forEach, hero,
  maximum, morale, naturalArmorBonus, skillRanks, pickOf, plus, records, skillBonus, weaponBonus, when, type Action,
} from "type20/pf1";
import { parseXml } from "../tools/xml";

function evaluations(...effects: Action[]) {
  return parseXml(compile(adjustment({ id: "pTiming", name: "Timing", effects }))).one("thing");
}

test("a bonus waits for its latest input without delaying unrelated effects", () => {
  const modifier = abilityModifier("CHA");
  const rule = evaluations(
    add(checks.attack, 1), add(checks.attack, modifier), add(checks.initiative, abilityScore("DEX")),
    add(damageBonus, baseAttack), add(damageBonus, maximum(1, floorDivide(plus(baseAttack, modifier), 2))),
    add(checks.will, modifier), add(checks.fortitude, classLevels("Fighter")),
    add(checks.reflex, characterLevel),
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

test("typed bonuses wait for modifiers and reject changes to already finalized scores", () => {
  const bonus = morale(abilityModifier("CHA"));
  const rule = evaluations(add(checks.attack, bonus));
  expect(rule.one("eval", { phase: "PostAttr" }).text)
    .toContain("#applybonus[BonMorale,hero.child[Attack],#attrmod[aCHA]]");
  expect(() => evaluations(add(abilityScore("STR"), bonus)))
    .toThrow(/pTiming.*attributeBonus.*attrmod.*PostAttr/);
});

test("nested guards constrain each effect, even when its own amount is constant", () => {
  const rule = evaluations(when(all(atLeast(characterLevel, 3), atLeast(abilityScore("WIS"), 12)),
    forEach(hero.skills, skill => [add(skillBonus(skill), 1)])));
  expect(rule.one("eval").attr("phase")).toBe("PostAttr");
  expect(() => evaluations(when(atLeast(abilityScore("WIS"), 12), add(flankingBonus, 1))))
    .toThrow(/pTiming.*conditionBonus.*abilityScore.*PostAttr/);
});

test("a check reads the flanking bonus between two changes at the same priority", () => {
  const rule = evaluations(
    add(flankingBonus, 2),
    add(checks.will, flankingBonus),
    add(flankingBonus, 1),
  );
  const script = rule.one("eval", { phase: "PreLevel" }).text;
  expect(script).toMatch(/abValue2\]\.value \+= 2[^]*svWill[^]*pstFlankin[^]*abValue2\]\.value \+= 1/);
});

test("a cap follows an earlier bonus on the same skill while unrelated caps stay early", () => {
  const stealth = () => skillBonus(pickOf(records.stealth));
  const rule = parseXml(compile(catalog({ name: "Test", records: [
    feat({ id: "fCharm", name: "Charm", effects: [
      when(atLeast(characterLevel, 1), add(stealth(), abilityModifier("CHA"))),
      capAt(stealth(), 5), capAt(skillBonus(pickOf(records.perception)), 2),
    ] }),
  ] }))).one("thing");
  const early = rule.one("eval", { phase: "PreLevel" }).text;
  expect(early).toContain("skPercep");
  expect(early).not.toContain("skStealth");
  expect(rule.one("eval", { phase: "PostAttr" }).text).toMatch(/#attrmod\[aCHA\][^]*minimum\(hero\.child\[skStealth\]\.field\[Bonus\].value,5\)/);
});

test("weapon bonuses can scale with level and stay ahead of their cap across loops", () => {
  const rule = evaluations(
    forEach(hero.weapons, w => [add(weaponBonus(w), floorDivide(characterLevel, 4))]),
    forEach(hero.weapons, w => [capAt(weaponBonus(w), 3)]),
  );
  expect(rule.one("eval", { phase: "PostLevel" }).text).toMatch(/#totallevelcount[^]*minimum\(eachpick\.field\[Bonus\].value,3\)/);
});

test("a guard reading a delayed field also delays the effect it controls", () => {
  const rule = evaluations(
    add(checks.attack, abilityModifier("CHA")),
    when(atLeast(plus(checks.attack, 1), 4), add(checks.will, 2)),
  );
  const script = rule.one("eval").text;
  expect(rule.one("eval").attr("phase")).toBe("PostAttr");
  expect(script).toMatch(/#attrmod\[aCHA\][^]*if \([^]*hero\.child\[Attack\][^]*hero\.child\[svWill\]/);
});

test("natural armor waits for modifiers but runs before armor is collected", () => {
  const rule = evaluations(
    add(naturalArmorBonus, 1),
    add(naturalArmorBonus, floorDivide(characterLevel, 4)),
    add(naturalArmorBonus, abilityModifier("CON")),
  );
  expect(rule.one("eval", { phase: "PreLevel" }).text).toContain("hero.child[mNatural]");
  expect(rule.one("eval", { phase: "PostLevel" }).text).toContain("#totallevelcount[]");
  const armor = rule.one("eval", { phase: "PostAttr" });
  expect(Number(armor.attr("priority"))).toBeLessThan(5000);
  expect(armor.text).toContain("#attrmod[aCON]");
  expect(() => evaluations(add(naturalArmorBonus, skillRanks(records.stealth))))
    .toThrow(/pTiming.*naturalArmor.*skillranks/);
});

test("a delayed Will bonus reads Stealth before a subsequent change", () => {
  const stealth = () => skillBonus(pickOf(records.stealth));
  const rule = evaluations(
    add(checks.will, plus(stealth(), abilityModifier("CHA"))),
    add(stealth(), 1), add(skillBonus(pickOf(records.perception)), 2),
  );
  const early = rule.one("eval", { phase: "PreLevel" }).text;
  expect(early).toContain("skPercep");
  expect(early).not.toContain("skStealth");
  expect(rule.one("eval", { phase: "PostAttr" }).text)
    .toMatch(/svWill[^]*skStealth[^]*#attrmod\[aCHA\][^]*skStealth\]\.field\[Bonus\].value \+= 1/);
});

test("a late guard reads a skill before a loop can change it", () => {
  const rule = evaluations(
    when(atLeast(skillBonus(pickOf(records.stealth)), 1), add(checks.attack, abilityModifier("CHA"))),
    forEach(hero.skills, skill => [add(skillBonus(skill), 1)]),
  );
  expect(rule.one("eval").text).toMatch(/skStealth[^]*#attrmod\[aCHA\][^]*foreach pick/);
});

test("independent reads stay early but a write cannot miss the armor deadline", () => {
  const readArmor = add(checks.will, plus(naturalArmorBonus, skillRanks(records.stealth)));
  const rule = evaluations(readArmor, add(checks.reflex, naturalArmorBonus));
  expect(rule.one("eval", { phase: "PreLevel" }).text).toContain("svRef");
  expect(rule.one("eval", { phase: "PostAttr" }).text).toContain("svWill");
  expect(() => evaluations(readArmor, add(naturalArmorBonus, 1)))
    .toThrow(/pTiming.*naturalArmor.*earlier read/);
});

test("damage and ability bonuses keep their order when they share a priority", () => {
  const rule = evaluations(
    add(abilityScore("DEX"), damageBonus),
    add(damageBonus, 2),
    add(abilityScore("STR"), damageBonus),
  );
  const script = rule.one("eval", { phase: "PreAttr" }).text;
  expect(script).toMatch(/aDEX[^]*tDamBonus[^]*tDamBonus\]\.value \+= 2[^]*aSTR[^]*tDamBonus/);
});
