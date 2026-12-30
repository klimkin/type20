import { expect, test } from "bun:test";
import { prepare } from "type20/simulator/build";
import { compile } from "type20/herolab";
import { choose, abilityScore, forEach, hero, knowledge, where, abilityModifier, add, adjustment, any, atLeast, below, catalog, characterLevel, checks,
  classes, classFeat, components, feat, hasFeat, luck, pickOf, prerequisite, record, skillBonus, skillRanks,
  skills, when } from "type20/pf1";
import { createSimulator, type Build } from "type20/simulator";
import { coreProgression } from "type20/simulator/core";
import { buildCatalog } from "type20/simulator/build";
import { grants } from "../diagnostics/companion-effects";

const first = feat({ id: "fOne", name: "First" });
const climb = skillRanks(record(components.skills, "skClimb"));
const rules = buildCatalog("dependencies", grants, catalog({ name: "Tests", records: [
  first, feat({ id: "fGrant", name: "Grant", grants: ["fOne"] }),
  feat({ id: "fNext", name: "Next", requirements: [prerequisite("First", hasFeat(first))] }),
  feat({ id: "fRank", name: "Rank", requirements: [prerequisite("Untrained", below(climb,5)),
    prerequisite("Either", any(atLeast(climb,3), atLeast(characterLevel,1)))] }),
  feat({ id: "fLoss", name: "Loss", grants: ["fAbsent"], effects: [add(checks.reflex, 3)] }),
  feat({ id: "fAbsent", name: "Absent", effects: [add(checks.will, characterLevel)] }),
  ...classFeat({ id: "mTeach", class: classes.cleric, feat: feat({ id: "fFree", name: "Free" }) }),
] }), [
  adjustment({ id: "pEarlier", name: "Early", effects: [add(checks.reflex, 2), add(checks.will, abilityModifier("CHA"))] }),
  adjustment({ id: "pBranch", name: "Guarded", effects: [when(atLeast(abilityModifier("CHA"),1),add(checks.will,2))] }),
  adjustment({ id: "pBoth", name: "Both", effects: [add(checks.will,luck(2)), add(skillBonus(pickOf(skills.stealth)),2)] }),
  adjustment({ id: "pTalk", name: "Talk", effects: [add(skillBonus(pickOf(record(components.skills,"skDiplo"))),2)] }),
]);
const { evaluate } = createSimulator({ ...rules, progression: { ...coreProgression,
  featCategories: { combatFeat: ["fOne","fNext"] } } });
const character = { scores: { aDEX: 10, aWIS: 10 }, saves: { svRef: 0, svWill: 0 } };
const facts = { scores: { ...character.scores, aSTR: 10, aCON: 10, aINT: 10, aCHA: 10 }, speed: 30, concentration: 1 };

// Public API contract. A calculation cannot rely on a rule dropped during replay.
test("failures invalidate every lost contribution, including ancestors and skipped writes", () => {
  for (const id of ["pEarlier","pBranch","fAbsent","pBoth","fLoss"]) {
    const result = evaluate({ character, entries: [{ id }] });
    expect(result.totals.svWill!.status).toBe("unresolved");
    expect(result.diagnostics.some(d => d.field === "svWill" && d.instance !== "character")).toBe(true);
    expect(result.totals.svRef!.status).toBe(["pEarlier","fLoss"].includes(id) ? "unresolved" : "calculated");
  }
  expect(() => createSimulator(JSON.parse(JSON.stringify({ ...rules, version: 1 })))).toThrow("version");
  expect(evaluate({ character, entries: [{ id: "mTeach" }] }).blocked).toContain("mTeach");
});

// Core Rulebook, Classes and Skills. IDs from the 2026-12-22 Hero Lab Thing Details report.
test("matching class skills and skill specialization IDs take the trained bonus", () => {
  for (const [id,ranks] of [["Rogue",["skDiplo","skLinguist","skKnowDun","skCrafArmr","skProfSold","skPerfAct"]],
    ["Cleric",["skKnowArca","skKnowNobl"]]] as const) {
    const build = { ...facts, levels: [{ class: id, ranks }] };
    const result = evaluate({ build, entries: [{ id: "pTalk" }] });
    expect(result.advancement!.issues).toEqual([]);
    for (const name of ranks) expect(result.totals[name]!.value).toBe(name === "skDiplo" ? 6 : 4);
    expect(result.totals.concentration!.value).toBe(1);
  }
});

// Same-level prerequisites may be satisfied by another choice or its automatic grant.
test("feat grants participate in prerequisites, regardless of object key order", () => {
  function choose(choices: NonNullable<Build["levels"][number]["choices"]>, entries: { id: string }[] = []) {
    return evaluate({ build: { ...facts, levels: [{ class: "Fighter", choices }] }, entries });
  }
  for (const id of ["fOne","fGrant"]) {
    const a = choose({ feat: [id], combatFeat: ["fNext"] });
    expect(a.advancement!.issues).toEqual([]);
    expect(choose({ combatFeat: ["fNext"], feat: [id] })).toEqual(a);
  }
  const reverse = choose({ combatFeat: ["fOne"], feat: ["fNext"] });
  expect(reverse.advancement!.issues).toEqual([]);
  expect(choose({ feat: ["fNext"], combatFeat: ["fOne"] })).toEqual(reverse);
  expect(choose({ feat: ["fNext"] }).advancement!.issues).toHaveLength(1);
  expect(choose({ feat: ["fRank"] }).advancement!.issues).toEqual([]);
  expect(choose({ feat: ["fGrant"], combatFeat: ["fOne"] }).advancement!.issues).toHaveLength(1);
  const entries = [{ id: "fOne" }];
  expect(choose({ feat: ["fNext"] }, entries).advancement!.issues).toEqual([]);
  const duplicate = choose({ feat: ["fOne"] }, entries);
  expect(duplicate.advancement!.issues).toHaveLength(1);
  expect(duplicate.entries.fOne).toBeDefined();
});

// docs/simulator-calibration.md, Two independent grants.
test("Classic mode counts each nonunique grant even without a manual selection", () => {
  for (const count of [2,3]) {
    const entries = ["fT20Parent","fT20Other","fT20Child"].slice(0,count).map(id => ({ id }));
    expect(evaluate({ character, entries, compatibility: "heroLab" }).totals.svWill!.value).toBe(count * 2);
    expect(evaluate({ character, entries }).totals.svWill!.value).toBe(2);
  }
});

// Replay contract. A blocked rule's possible outputs stay unavailable.
test("skipped loops, invalid schedules and missing grants keep lost targets unresolved", () => {
  const check = adjustment({ id: "pScholar", name: "Scholar", effects: [
    when(atLeast(abilityModifier("CHA"),1),forEach(where(hero.skills,knowledge),s => [add(skillBonus(s),2)])),
  ] });
  const blocked = catalog({ name: "Missing", records: [
    feat({ id: "fProblem", name: "Problem", effects: [add(checks.reflex,3)], grants: ["fUnknown"] }),
  ] });
  const schedule = compile(adjustment({ id: "pEarly", name: "Early", effects: [add(checks.will,2)] }))
    .replace("</eval>", "<before name=\"unsupported\"/></eval>");
  const simulator = createSimulator(prepare("lost",schedule,compile(check),compile(blocked)));
  const result = simulator.evaluate({ character: { ...character, skills: {
    skKnowArca: { base: 0, knowledge: true }, skClimb: { base: 0 },
  } }, entries: ["pScholar","fProblem","pEarly"].map(id => ({ id })) });
  for (const id of ["skKnowArca","svRef","svWill"]) expect(result.totals[id]!.status).toBe("unresolved");
  expect(result.totals.skClimb!.value).toBe(0);
});

// A4. Imported-only fields must track the same dependencies as local fields.
test("a missing calculation does not hide a failed import dependency", () => {
  const rule = adjustment({ id: "pLoad", name: "Load", effects: [
    add(abilityScore("STR"),4), add(checks.reflex,abilityModifier("CHA")),
  ] });
  const hide = adjustment({ id: "pHide", name: "Hide", effects: [add(skillBonus(pickOf(skills.stealth)),2)] });
  const api = createSimulator(buildCatalog("unknown",[rule,hide]));
  const imported = { cmb: { value: 7, includes: [] }, cmd: { value: 20, includes: [] },
    skStealth: { value: 4, includes: [] } };
  const result = api.evaluate({ character, imported, entries: [{ id: "pLoad" },{ id: "pHide" }] });
  for (const [id, { value }] of Object.entries(imported))
    expect(result.totals[id]).toEqual({ status: "unresolved", lastKnown: value, sources: [] });
});

// A4. A duplicate selection loses no valid contribution. A missing or
// cyclic sibling blocks the whole grant, including the healthy child.
test("retain a surviving feat and track every branch of a rejected grant", () => {
  const child = feat({ id: "fKid", name: "Kid", effects: [add(checks.will,2)] });
  for (const bad of ["fMissing","fLoop"]) for (const order of [[bad,"fKid"],["fKid",bad]]) {
    const api = createSimulator(buildCatalog("siblings", catalog({ name: "Group", records: [
      child, feat({ id: "fLoop", name: "Loop", grants: ["fPack"] }),
      feat({ id: "fPack", name: "Pack", grants: order }),
    ] })));
    const kid = { id: "fKid", instance: "first" };
    const pack = { id: "fPack" };
    expect(api.evaluate({ character, entries: [pack] }).totals.svWill!.status).toBe("unresolved");
    expect(api.evaluate({ character, entries: [pack,kid] }).totals.svWill!.value).toBe(2);
    const duplicate = api.evaluate({ character, entries: [kid,{ id: "fKid", instance: "second" }] });
    expect(duplicate.diagnostics.some(d => d.message === "Duplicate feat")).toBe(true);
    expect(duplicate.totals.svWill!.value).toBe(2);
  }
});

test("a conflicting instance ID invalidates both definitions in either order", () => {
  const api = createSimulator(buildCatalog("collision",catalog({ name: "Group", records: [
    feat({ id: "fRoot", name: "Root", grants: ["fMind"] }),
    feat({ id: "fMind", name: "Mind", effects: [add(checks.will,2)] }),
  ] }),[
    adjustment({ id: "pMind", name: "Mind", effects: [add(checks.will,2)] }),
    adjustment({ id: "pBody", name: "Body", effects: [add(checks.reflex,2)] }),
  ]));
  for (const ids of [["pMind","pBody"],["pBody","pMind"],["fRoot","pBody"],["pBody","fRoot"]]) {
    const result = api.evaluate({ character, entries: ids.map(id => ({ id, instance: "same" })) });
    expect(result.totals.svWill!.status).toBe("unresolved");
    expect(result.totals.svRef!.status).toBe("unresolved");
    const saved = api.evaluate({ character, entries: ids.map(id => ({ id, instance: "same" })),
      imported: { svRef: { value: 2, includes: [] } } });
    expect(saved.diagnostics.find(d => d.field === "svRef")!.id).toBe("pBody");
  }
});

// A rejected copy cannot erase a working grant or claim that its own
// distinct skill choice was applied. This includes imports without a breakdown.
test("rejected duplicates retain covered grants and flag only uncovered menu targets", () => {
  const skill = choose(hero.skills);
  const api = createSimulator(buildCatalog("duplicate",catalog({ name: "Group", records: [
    feat({ id: "fPick", name: "Pick", inputs: [skill], effects: [add(skillBonus(skill),3)] }),
    feat({ id: "fGrant", name: "Grant", grants: ["pKid"] }),
  ] }),adjustment({ id: "pKid", name: "Kid", effects: [add(checks.will,2)] })));
  const supplied = { ...character, skills: { skStealth: { base: 0 }, skClimb: { base: 0 } } };
  const entries = [{ id: "fPick", instance: "a", menus: ["skStealth"] },{ id: "fPick", instance: "b", menus: ["skClimb"] },
    { id: "fGrant", instance: "first" },{ id: "fGrant", instance: "second" }];
  const result = api.evaluate({ character: supplied, entries });
  expect(result.totals.skStealth!.value).toBe(3);
  expect(result.totals.skClimb!.status).toBe("unresolved");
  expect(result.totals.svWill!.value).toBe(2);
  const replay = api.evaluate({ character: supplied, entries, imported: {
    skClimb: { value: 3, includes: [] }, svWill: { value: 2, includes: ["first/pKid"] },
  } });
  expect(replay.totals.skClimb!.status).toBe("unresolved");
  expect(replay.totals.svWill!.status).toBe("imported");
  const added = api.evaluate({ character: supplied, entries, imported: { svWill: { value: 0, includes: [] } } });
  expect(added.diagnostics.find(d => d.field === "svWill")).toMatchObject({ instance: "first/pKid", id: "pKid" });
});

// Menu identity follows the input order, as in save-compatibility.test.ts.
test("a rejected feat with swapped skill slots cannot reuse either contribution", () => {
  const first = choose(hero.skills), second = choose(hero.skills);
  const pairs = [3,2].map(amount => feat({ id: "fPair" + amount, name: "Pair " + amount, inputs: [first,second],
    effects: [add(skillBonus(first),amount),add(skillBonus(second),4-amount)] }));
  const api = createSimulator(buildCatalog("swapped",catalog({ name: "Pairs", records: pairs })));
  const supplied = { ...character, skills: { skStealth: { base: 0 }, skClimb: { base: 0 } } };
  const menus = ["skStealth","skClimb"];
  const run = (other: string[], id = "fPair3") => api.evaluate({ character: supplied, entries: [
    { id, instance: "a", menus }, { id, instance: "b", menus: other },
  ] });
  const same = run(menus);
  expect(same.totals.skStealth!.value).toBe(3);
  expect(same.totals.skClimb!.value).toBe(1);
  for (const id of ["fPair3","fPair2"]) {
    const swapped = run([...menus].reverse(),id);
    for (const field of menus) expect(swapped.totals[field]!.status).toBe("unresolved");
  }
});

// Core Rulebook, Skills, Stealth uses Dexterity. Only the imported total
// exists so the progression provides the link, never the missing ranks.
test("a catalog skill link invalidates a stale import even without a native pick", () => {
  const api = createSimulator({ ...buildCatalog("import",[
    adjustment({ id: "pDex", name: "Dex", effects: [add(abilityScore("DEX"),4)] }),
    adjustment({ id: "pFail", name: "Fail", effects: [add(abilityScore("DEX"),characterLevel)] }),
  ]), progression: coreProgression });
  for (const id of ["pDex","pFail"]) {
    const imported = { skStealth: { value: 4, includes: [] }, skClimb: { value: 2, includes: [] } };
    const result = api.evaluate({ character, entries: [{ id }], imported });
    expect(result.totals.skStealth).toMatchObject({ status: "unresolved", lastKnown: 4 });
    expect(result.totals.skClimb!.status).toBe("imported");
    const partial = { ...character, skills: { skStealth: { base: 0 } } };
    expect(api.evaluate({ character: partial, entries: [{ id }], imported }).totals.skStealth!.status).toBe("unresolved");
  }
});
