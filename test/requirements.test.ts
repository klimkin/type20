import { expect, test } from "bun:test";
import { compile } from "type20/herolab";
import {
  abilityScore, adjustment, all, any, atLeast, baseAttack, catalog, characterLevel, classLevels, feat,
  hasAbility, hasFeat, hasRace, hasType, prerequisite, abilities, skills, skillRanks, type Predicate,
} from "type20/pf1";

const withFeat = (...requirements: NonNullable<Parameters<typeof feat>[0]["requirements"]>) =>
  compile(catalog({ name: "Test", records: [feat({ id: "fTest", name: "Test", requirements })] }));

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
  expect(xml.match(/<prereq /g)).toHaveLength(2);
  expect(xml).toContain("validif (hits1 > 0)");
  expect(xml).toContain("validif (hits1 = 2)");
  expect(xml).toContain('<exprreq message="Troll.">');
  const rule = adjustment({ id: "pTest", name: "Test", requirements: [either], grants: [{ kind: "grant", id: "xScent" }] });
  expect(compile(rule)).toContain("if (#hasfeat[fPointBlnk] > 0) then");
});

test("requirements reject malformed references and empty messages", () => {
  expect(() => withFeat(prerequisite("Bad", hasFeat("bad]")))).toThrow();
  expect(() => withFeat(prerequisite(" ", hasFeat("fDodge")))).toThrow("Empty prerequisite message");
  // @ts-expect-error A racial ability has no skill ranks.
  expect(() => skillRanks(abilities.pounce)).toThrow("skill reference");
});
