import { node } from "../src/adjustment/nodes";
import { program as p } from "type20/core";
import { test, expect } from "bun:test";
import { compile } from "type20/herolab";
import {
  bonusOf, abilityModifier, abilityScore, add, adjustment, all, atLeast, checks, baseAttack, choose, enhancement, extraDamage,
  capAt, catalog, characterLevel, classLevels, damageBonus, feat, flankingBonus, floorDivide, forEach, hero,
  damageType, keen, matches, maximum, morale, naturalArmorBonus, skillRanks, pickOf, plus, skills, skillBonus,
  join, nameOf, numberText, title, totalOf, weaponProficiency, melee, sequenceOf, tagIds, appendDescription, weaponBonus, when, where, type Action,
} from "type20/pf1";
import { pathfinder } from "./simulation/pathfinder";
import { parseXml } from "../tools/xml";
import patrol from "../examples/river-patrol";
import bonusItems from "../examples/advanced/outfitter";
import { creatureForm } from "type20/custom-forms";
import { chronological, point, schedule } from "./simulation/schedule";
import { hero as makeHero } from "./simulation/expressions";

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
  const rule = adjustment({ id: "pMorale", name: "Morale", effects: [add(checks.attack, bonus)] });
  const apply = pathfinder(compile(rule));
  for (const [aCHA, expected] of [[8, -1], [10, 0], [16, 3]] as const) {
    const blade = { attack: 5, damage: 2, attackAbility: null, damageAbility: null };
    const result = apply({ scores: { aCHA }, weapons: { blade } }, { id: rule.id });
    expect(result.totals.Attack).toBe(expected);
    expect(result.weapons.blade).toEqual({ attack: 5 + expected, damage: 2 });
  }
  expect(() => evaluations(add(abilityScore("STR"), bonus)))
    .toThrow(/Timing.*ability score bonuses.*ability modifier/);
});

test("nested guards constrain each effect, even when its own amount is constant", () => {
  const rule = evaluations(when(all(atLeast(characterLevel, 3), atLeast(abilityScore("WIS"), 12)),
    forEach(hero.skills, skill => [add(skillBonus(skill), 1)])));
  expect(rule.one("eval").attr("phase")).toBe("PostAttr");
  expect(() => evaluations(when(atLeast(abilityScore("WIS"), 12), add(flankingBonus, 1))))
    .toThrow(/Timing.*condition bonuses.*ability score/);
});

test("a check reads the flanking bonus between two changes at the same priority", () => {
  const rule = evaluations(sequenceOf(
    add(flankingBonus, 2),
    add(checks.will, flankingBonus),
    add(flankingBonus, 1),
  ));
  const script = rule.one("eval", { phase: "PreLevel" }).text;
  expect(script).toMatch(/#value2\[pstFlankin\] \+= 2[^]*svWill[^]*#value2\[pstFlankin\][^]*#value2\[pstFlankin\] \+= 1/);
});

test("a cap follows an earlier bonus on the same skill while unrelated caps stay early", () => {
  const stealth = () => skillBonus(pickOf(skills.stealth));
  const rule = parseXml(compile(catalog({ name: "Test", records: [
    feat({ id: "fCharm", name: "Charm", effects: [
      when(atLeast(characterLevel, 1), add(stealth(), abilityModifier("CHA"))),
      capAt(stealth(), 5), capAt(skillBonus(pickOf(skills.perception)), 2),
    ] }),
  ] }))).one("thing");
  const early = rule.one("eval", { phase: "PreLevel" }).text;
  expect(early).toContain("skPercep");
  expect(early).not.toContain("skStealth");
  expect(rule.one("eval", { phase: "PostAttr" }).text).toMatch(/#attrmod\[aCHA\][^]*minimum\(#skillbonus\[skStealth\],5\)/);
});

test("weapon bonuses can scale with level and stay ahead of their cap across loops", () => {
  const rule = evaluations(
    forEach(hero.weapons, w => [add(weaponBonus(w), floorDivide(characterLevel, 4))]),
    forEach(hero.weapons, w => [capAt(weaponBonus(w), 3)]),
  );
  expect(rule.one("eval", { phase: "PostLevel" }).text).toMatch(/#totallevelcount[^]*minimum\(eachpick\.field\[Bonus\].value,3\)/);
});

test("a guard reading a delayed field also delays the effect it controls", () => {
  const rule = evaluations(sequenceOf(
    add(checks.attack, abilityModifier("CHA")),
    when(atLeast(plus(bonusOf(checks.attack), 1), 4), add(checks.will, 2)),
  ));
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
  expect(() => evaluations(add(naturalArmorBonus, skillRanks(skills.stealth))))
    .toThrow(/Timing.*natural armor.*skill ranks/);
});

test("a delayed Will bonus reads Stealth before a subsequent change", () => {
  const stealth = () => skillBonus(pickOf(skills.stealth));
  const rule = evaluations(
    sequenceOf(add(checks.will, plus(bonusOf(stealth()), abilityModifier("CHA"))), add(stealth(), 1)),
    add(skillBonus(pickOf(skills.perception)), 2),
  );
  const early = rule.one("eval", { phase: "PreLevel" }).text;
  expect(early).toContain("skPercep");
  expect(early).not.toContain("skStealth");
  expect(rule.one("eval", { phase: "PostAttr" }).text)
    .toMatch(/svWill[^]*#skillbonus\[skStealth\][^]*#attrmod\[aCHA\][^]*#skillbonus\[skStealth\] \+= 1/);
});

test("a late guard reads a skill before a loop can change it", () => {
  const rule = evaluations(sequenceOf(
    when(atLeast(bonusOf(skillBonus(pickOf(skills.stealth))), 1), add(checks.attack, abilityModifier("CHA"))),
    forEach(hero.skills, skill => [add(skillBonus(skill), 1)]),
  ));
  expect(rule.one("eval").text).toMatch(/skStealth[^]*#attrmod\[aCHA\][^]*foreach pick/);
});

test("independent reads stay early but a write cannot miss the armor deadline", () => {
  const readArmor = add(checks.will, plus(naturalArmorBonus, skillRanks(skills.stealth)));
  const rule = evaluations(readArmor, add(checks.reflex, naturalArmorBonus));
  expect(rule.one("eval", { phase: "PreLevel" }).text).toContain("svRef");
  expect(rule.one("eval", { phase: "PostAttr" }).text).toContain("svWill");
  expect(() => evaluations(sequenceOf(readArmor, add(naturalArmorBonus, 1))))
    .toThrow(/Timing.*step 2.*natural armor.*preceding sequence step/);
});

test("damage and ability bonuses keep their order when they share a priority", () => {
  const rule = evaluations(sequenceOf(
    add(abilityScore("DEX"), damageBonus),
    add(damageBonus, 2),
    add(abilityScore("STR"), damageBonus),
  ));
  const script = rule.one("eval", { phase: "PreAttr" }).text;
  expect(script).toMatch(/aDEX[^]*tDamBonus[^]*tDamBonus\]\.value \+= 2[^]*aSTR[^]*tDamBonus/);
});

test("a final score or modifier cannot read past a later change to that ability", () => {
  const strength = abilityScore("STR");
  for (const value of [strength, abilityModifier("STR"), maximum(abilityModifier("STR"), 1)]) {
    const use = add(checks.attack, value);
    expect(() => evaluations(sequenceOf(use, add(strength, 2)))).toThrow(/Timing.*step 2.*ability score bonuses/);
    expect(() => evaluations(sequenceOf(use, add(strength, morale(2))))).toThrow(/Timing.*step 2.*ability score bonuses/);
    expect(() => evaluations(add(strength, 2), use, add(abilityScore("DEX"), 1))).not.toThrow();
  }
});

const slashing = { type: "weapon", group: "wType", tag: "S" } as const;
const isKeen = { type: "weapon", group: "Helper", tag: "Keen" } as const;

test("weapon checks follow the tags they read without moving unrelated effects", () => {
  const rule = evaluations(forEach(hero.weapons, w => [
    sequenceOf(...damageType(w, "slashing", "replace"), when(matches(w, slashing), add(weaponBonus(w), 1))),
    add(checks.will, 1),
  ]));
  const change = rule.one("eval", { priority: "25000" }).text;
  expect(change).toMatch(/delete\[wType\.\?\][^]*assign\[wType\.S\][^]*tagis\[wType\.S\][^]*field\[Bonus\]/);
  expect(rule.one("eval", { priority: "10000" }).text).toContain("svWill");

  const quality = evaluations(forEach(hero.weapons, w => [
    sequenceOf(keen(w), when(matches(w, isKeen), add(weaponBonus(w), 1), add(checks.attack, 1))),
  ]));
  expect(quality.one("eval", { priority: "5000" }).text).toMatch(/assign\[Helper.Keen\][^]*tagis\[Helper.Keen\][^]*field\[Bonus\]/);
  expect(quality.one("eval", { priority: "10000" }).text).toContain("hero.child[Attack]");
});

test("an earlier tag check cannot silently observe a later change", () => {
  const check = forEach(hero.weapons, w => [
    when(matches(w, slashing), add(checks.attack, abilityModifier("CHA"))),
  ]);
  expect(() => evaluations(sequenceOf(check, forEach(hero.weapons, w => damageType(w, "slashing", "add")))))
    .toThrow(/Timing.*step 2.*damage type additions.*preceding sequence step/);
  expect(() => evaluations(sequenceOf(check, forEach(hero.weapons, w => damageType(w, "piercing", "replace")))))
    .toThrow(/Timing.*step 2.*damage type replacements.*preceding sequence step/);
  expect(() => evaluations(check, forEach(hero.weapons, w => damageType(w, "piercing", "add"))))
    .not.toThrow();
});

test("loop filters and tag lists follow changes to their group", () => {
  const rule = evaluations(
    sequenceOf(
      forEach(hero.weapons, w => damageType(w, "slashing", "add")),
      forEach(where(hero.weapons, slashing), w => [add(weaponBonus(w), 1)]),
    ),
    forEach(hero.weapons, w => [appendDescription(tagIds(w, "wType"))]),
  );
  expect(rule.one("eval").text).toMatch(/assign\[wType.S\][^]*where "wType.S"[^]*field\[Bonus\][^]*DescAppend/);
});

test("explicit program stages with effect names use the ordinary effect schedule", () => {
  for (const [stage, change] of [
    ["equipment", weaponProficiency(melee)], ["checks", add(checks.will, 2)], ["damage", add(damageBonus, 3)],
  ] as const) {
    const explicit = p.on(stage, [p.stop]);
    const xml = compile(adjustment({ id: "pTime", name: "Time", programs: [explicit], effects: [change] }));
    const jobs = parseXml(xml).one("thing").all("eval");
    expect(jobs).toHaveLength(2);
    expect(new Set(jobs.map(job => job.attr("phase") + "/" + job.attr("priority"))).size).toBe(1);
  }
});

test("a final label waits for its latest skill, armor and name input (docs/semantics.md Final reads)", () => {
  const selected = choose(hero.skills);
  const label = title(join(numberText(totalOf(skillBonus(selected))), " ", numberText(naturalArmorBonus), " ", nameOf(selected)));
  const armor = add(naturalArmorBonus, 4);
  for (const effects of [[label, armor], [armor, label]]) {
    const rule = parseXml(compile(adjustment({ id: "pFinalLabel", name: "Final label", inputs: [selected], effects }))).one("thing");
    const job = rule.all("eval").find(job => job.text.includes("livename"))!;
    expect(job.attr("phase")).toBe("Render");
    // docs/timing-verification.md: display is Render/150000. A label using final inputs must wait beyond ordinary display work.
    expect(Number(job.attr("priority"))).toBeGreaterThan(150000);
    const chosen = { fields: { id: "skStealth", skTotal: 0, name: "Pending" }, tags: [] };
    const character = makeHero();
    character.sheet.mNatural = 0;
    const fields = { pIsOn: 1, livename: "" };
    const events = [
      { ...point("Render", 150000), run: () => { chosen.fields.skTotal = 17; chosen.fields.name = "Stealth"; } },
      ...schedule([rule]).map(job => ({ ...job, run: () => job.evaluate(fields, { hero: character, chosen }) })),
    ];
    for (const event of events.sort(chronological)) event.run();
    // The supplied finalized total is 17, the authored armor addition is 4, and the selected skill is Stealth.
    expect(fields.livename).toBe("17 4 Stealth");
  }
});

test("weapon enhancement conflicts name an order that builds (docs/semantics.md Explicit order)", () => {
  const weapon = choose(hero.weapons);
  const stat = node({ kind: "stat", target: weapon, field: "BonEnhance", step: "enhancement" });
  const change = add(weapon, enhancement(1));
  const read = add(weaponBonus(weapon), stat);
  for (const effects of [[change, read], [read, change]]) {
    const build = (effects: Action[]) => compile(adjustment({ id: "pEnhOrder", name: "Enhancement order", inputs: [weapon], effects }));
    expect(() => build(effects)).toThrow(/sequenceOf/);
    expect(() => build([sequenceOf(change, read)])).not.toThrow();
  }
});

test("native builder schedules match the recorded Hero Lab timing probes", () => {
  // docs/timing-verification.md records Classic 8.9h / Pathfinder 14.19 observations for each named moment.
  const patrolDocument = parseXml(compile(patrol));
  const items = parseXml(compile(bonusItems));
  const patrolScript = (id: string, includes: string) => patrolDocument.one("thing", { id }).all("eval").find(script => script.text.includes(includes))!;
  const itemScript = (includes: string) => items.one("thing", { id: "ioPatStat" }).all("eval").find(script => script.text.includes(includes))!;
  const explicit = (stage: p.Stage) => parseXml(compile(adjustment({ id: "pMoment", name: "Moment",
    programs: [p.on(stage, [p.stop])],
  }))).one("thing").one("eval");
  const weapon = choose(hero.weapons);
  const enchantment = parseXml(compile(adjustment({ id: "pEnhance", name: "Enhance", inputs: [weapon],
    effects: [add(weapon, enhancement(1))],
  }))).one("thing").one("eval");
  const damage = parseXml(compile(adjustment({ id: "pDamage", name: "Damage", inputs: [weapon],
    effects: [extraDamage(weapon, "+1d6")],
  }))).one("thing").one("eval");
  const form = creatureForm({ id: "tTiming", name: "Timing form", size: "large", speed: 30,
    reach: 15, movement: { fly: 30 }, maneuver: "good" });
  const formThing = parseXml(compile(adjustment({ id: "pFormTime", name: "Form timing", profiles: [form] })))
    .one("thing", { id: "pFormTime" });
  const formScript = (includes: string) => formThing.all("eval").find(script => script.text.includes(includes))!;
  const advancement = patrolDocument.one("thing", { id: "cPatHound" }).all("bootstrap")
    .flatMap(grant => grant.all("containerreq")).find(condition => condition.text.includes("anCompLev"))!;
  const expected = [
    ["activation", explicit("activation"), "First", 300],
    ["companion", patrolScript("tmPatFey", "hero.isminion"), "First", 501],
    ["advancement", advancement, "First", 502],
    ["beforeForm", explicit("beforeForm"), "First", 900],
    ["enhancement", enchantment, "First", 10000],
    ["prepare", itemScript("Weight"), "PreLevel", 0],
    ["equippedSkills", patrolScript("ioPatRope", "#competencebonus"), "PreLevel", 5000],
    ["gear", formScript("Maneuver.Good"), "PreLevel", 11000],
    ["conditionBonus", evaluations(add(flankingBonus, 3)).one("eval"), "PreLevel", 10000],
    ["checkModifiers", patrolScript("pPatFlow", "tConcCheck"), "PreLevel", 10100],
    ["occupancy", patrolScript("PatOffHand", "wIsDouble"), "PreLevel", 10010],
    ["extendType", evaluations(forEach(hero.weapons, weapon => damageType(weapon, "piercing", "add"))).one("eval"), "PreLevel", 25050],
    ["combat", patrolScript("pPatLift", "modifier ="), "PostLevel", 10001],
    ["attributes", patrolScript("cPatGuard", "abDuration"), "PostAttr", 10000],
    ["finish", patrolScript("tmPatFey", "MinionSR"), "Final", 10000],
    ["resistanceChecks", patrolScript("pPatFlow", "cOverSplRs"), "Final", 10100],
    ["damageNote", damage, "Final", 20500],
    ["damageSummary", patrolScript("pPatLift", "wFixRanDam"), "Final", 500010],
    ["reach", formScript("tReach"), "Render", 1000],
    ["summary", patrolScript("cPatGuard", "abSumm"), "Render", 10000],
    ["display", itemScript("livename"), "Render", 150000],
  ] as const;
  for (const [name, script, phase, priority] of expected) {
    expect(script, name + " emits a native script or grant condition").toBeDefined();
    expect(script.attr("phase"), name).toBe(phase);
    expect(Number(script.attributes.priority ?? 0), name).toBe(priority);
  }
});

test("two ordinary effects at the same native moment share one script in their declared sequence", () => {
  // docs/timing-verification.md, conditionBonus timing, and docs/semantics.md, explicit order.
  const thing = evaluations(sequenceOf(add(flankingBonus, 2), add(checks.will, flankingBonus)));
  const scripts = thing.all("eval");
  expect(scripts).toHaveLength(1);
  expect(scripts[0]!.attr("phase")).toBe("PreLevel");
  expect(scripts[0]!.attr("priority")).toBe("10000");
  expect(scripts[0]!.text).toMatch(/#value2\[pstFlankin\] \+= 2[^]*svWill[^]*#value2\[pstFlankin\]/);
});

test("an unknown timing name is refused instead of falling back to another moment", () => {
  // docs/commands.md, direct builds validate named DSL options.
  // @ts-expect-error Direct builds can bypass the stage-name type.
  expect(() => p.on("unknownTimingMoment", [p.stop])).toThrow("Unknown program stage: unknownTimingMoment");
});
