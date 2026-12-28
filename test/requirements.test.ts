import { expect, test } from "bun:test";
import { compile } from "type20/herolab";
import { parseXml } from "../tools/xml";
import { valid } from "./simulation/script";
import { hero } from "./simulation/expressions";
import {
  above, checks, abilityScore, adjustment, all, any, atLeast, baseAttack, catalog, characterLevel, classLevels, feat,
  hasAbility, hasFeat, hasRace, hasType, prerequisite, abilities, skills, skillRanks, type Predicate,
  racialAbility, classAbility, classes, monster, feats, classAbilities, creatureTypes, components, record, raceGroups, hasRecord, hasBootstrap,
} from "type20/pf1";

const withFeat = (...requirements: NonNullable<Parameters<typeof feat>[0]["requirements"]>) =>
  compile(catalog({ name: "Test", records: [feat({ id: "fTest", name: "Test", requirements })] }));

// Classic rejected a pick lookup for Troll in the December 28 trial (docs/adjustments.md).
test("race groups classify heroes and cannot be used as records", () => {
  expect(withFeat({ message: "Troll", raceGroup: raceGroups.troll })).toContain("hero.tagis[RaceGroup.Troll]");
  // @ts-expect-error A race group has no live pick.
  expect(() => hasRecord(raceGroups.troll)).toThrow(/record for hasRecord/);
  // @ts-expect-error A tag cannot be a bootstrapped thing either.
  expect(() => hasBootstrap(feats.rapidShot, raceGroups.troll)).toThrow(/record reference/);
  // @ts-expect-error A replacement needs an actual feat.
  expect(() => feat({ id: "fTroll", name: "Troll", replaces: raceGroups.troll })).toThrow(/replacement reference/);
});

test("a prerequisite can reference another feat in this catalog", () => {
  const first = feat({ id: "fFirst", name: "First" });
  const second = feat({ id: "fSecond", name: "Second",
    requirements: [prerequisite("Requires First", hasFeat(first))] });
  expect(compile(catalog({ name: "Training", records: [first, second] }))).toContain("#hasfeat[fFirst]");
});

test("catalog creatures and abilities retain their kinds in prerequisites", () => {
  const race = monster({ id: "rFox", name: "Fox", size: "small", type: creatureTypes.animal, alignment: "N",
    grants: [], role: "combat", pickName: "Fox", environment: "Wood", organization: "Pair",
    treasure: "None", hitDice: 1, hp: 5, challenge: 1, modifiers: {} });
  const scent = racialAbility({ id: "xKeen", name: "Keen senses" });
  const training = classAbility({ id: "cTrack", name: "Tracking" });
  const option = classAbility({ id: "cStalk", name: "Stalking", optionFor: [classes.rogue] });
  const xml = withFeat(prerequisite("Hunt", all(hasRace(race), hasAbility(scent),
    hasAbility(training), hasAbility(option))));
  for (const macro of ["#hasrace[rFox]", "#hasability[xKeen]", "#hasability[cTrack]", "#hasability[cStalk]"])
    expect(xml).toContain(macro);
  // @ts-expect-error A racial ability isn't a race.
  expect(() => hasRace(scent)).toThrow(/race reference/);
  // @ts-expect-error A race isn't an ability.
  expect(() => hasAbility(race)).toThrow(/ability reference/);
});

test("prerequisites reject bare check targets even inside conditions", () => {
  // @ts-expect-error Direct builds must also distinguish the bonus from the total.
  const bad = prerequisite("Will", all(hasFeat("fDodge"), above(checks.will, 3)));
  expect(() => withFeat(bad)).toThrow(/bonusOf.*totalOf/);
  expect(() => compile(adjustment({ id: "pTrial", name: "Trial", requirements: [bad],
    grants: [{ kind: "grant", id: "xScent" }] }))).toThrow(/bonusOf.*totalOf/);
});

test("requirements call the native Hero Lab checks", () => {
  const cases: [Predicate, string][] = [
    [hasFeat("fPointBlnk"), "#hasfeat[fPointBlnk] > 0"],
    [hasAbility("cMnkKiPool"), "#hasability[cMnkKiPool] > 0"],
    [hasRace("rElf"), "#hasrace[rElf] > 0"],
    [hasType("tpUndead"), "#hastype[tpUndead] > 0"],
    [atLeast(skillRanks(skills.perception), 1), "#skillranks[skPercep] >= 1"],
    [atLeast(classLevels("Magus"), 4), "#levelcount[Magus] >= 4"],
    [atLeast(characterLevel, 5), "#totallevelcount[] >= 5"],
    [atLeast(baseAttack, 6), "#BAB[] >= 6"],
    [atLeast(abilityScore("DEX"), 13), "#attrvalue[aDEX] >= 13"],
  ];
  for (const [check, code] of cases) {
    const xml = withFeat(prerequisite("Required.", check));
    expect(xml).toContain('<prereq message="Required.">');
    expect(xml).toContain(`validif (${code})`);
  }
});

test("requirements combine and work alongside the existing kinds on feats and adjustments", () => {
  const either = prerequisite("Feat or level.", any(hasFeat("fPointBlnk"), atLeast(characterLevel, 5)));
  const both = prerequisite("Feat and level.", all(hasFeat("fPointBlnk"), atLeast(characterLevel, 5)));
  const xml = withFeat(either, both, { message: "Troll.", raceGroup: "Troll" });
  const check = parseXml(xml).one("thing");
  expect(check.one("exprreq").attr("message")).toBe("Troll.");
  const first = check.one("prereq", { message: "Feat or level." }).one("validate");
  const second = check.one("prereq", { message: "Feat and level." }).one("validate");
  const rule = adjustment({ id: "pTest", name: "Test", requirements: [either], grants: [abilities.scent] });
  const adjusted = parseXml(compile(rule)).one("thing").one("prereq").one("validate");
  for (const [feat, level, expected] of [[false, 4, [false, false]], [false, 5, [true, false]],
    [true, 4, [true, false]], [true, 5, [true, true]]] as const) {
    const h = hero();
    if (feat) h.feats.add("fPointBlnk");
    const options = { hero: h, level };
    expect([first, second].map(test => valid(test.text, {}, options))).toEqual([...expected]);
    expect(valid(adjusted.text, {}, options)).toBe(expected[0]);
  }
});

test("requirements reject malformed references and empty messages", () => {
  expect(() => withFeat(prerequisite("Bad", hasFeat("bad]")))).toThrow();
  expect(() => withFeat(prerequisite(" ", hasFeat("fDodge")))).toThrow("Empty prerequisite message");
  expect(() => withFeat({ message: " ", raceGroup: "Troll" })).toThrow("Empty prerequisite message");
  // @ts-expect-error A racial ability has no skill ranks.
  expect(() => skillRanks(abilities.pounce)).toThrow("skill reference");
});

test("prerequisites accept named and native records only for the requested kind", () => {
  const cases: [Predicate, string][] = [
    [hasFeat(feats.powerAttack), "#hasfeat[fPowerAtt]"],
    [hasRace(record(components.races, "rElf")), "#hasrace[rElf]"],
    [hasType(creatureTypes.animal), "#hastype[tpAnimal]"],
    [hasAbility(abilities.pounce), "#hasability[raPounce]"],
    [hasAbility(classAbilities.guardedStance), "#hasability[cBbnGuardS]"],
  ];
  for (const [check, code] of cases) expect(withFeat(prerequisite("Required.", check))).toContain(code);
  for (const check of [hasFeat, hasRace, hasType, hasAbility]) {
    // @ts-expect-error Skills are invalid for every one of these predicates.
    expect(() => check(skills.fly)).toThrow(/reference, received skill/);
    // @ts-expect-error Missing catalog entries should fail in a direct build.
    expect(() => check(undefined)).toThrow(/Missing .* reference/);
  }
});
