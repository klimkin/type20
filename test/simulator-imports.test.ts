import { expect, test } from "bun:test";
import { abilityModifier, abilityScore, activation, add, adjustment, armorClassBonus, catalog,
  characterLevel, checks, enhancement, feat, naturalArmorBonus, pickOf, skillBonus, skills, wondrousItem } from "type20/pf1";
import { buildCatalog } from "type20/simulator/build";
import { createSimulator, type Character } from "type20/simulator";
import { grants } from "../diagnostics/companion-effects";

const character: Character = { scores: { aWIS: 10, aDEX: 10 }, saves: { svWill: 0, svRef: 0 },
  skills: { skStealth: { base: 0, ability: "aDEX" } } };
const gift = catalog({ name: "Protection", records: [
  wondrousItem({ id: "ioRing", name: "Ring", cost: 2, slot: "neck", effects: [add(checks.will, 2)] }),
  feat({ id: "fGood", name: "Good", grants: ["fShare"] }),
  feat({ id: "fShare", name: "Shared", effects: [add(checks.reflex, 2)] }),
  feat({ id: "fBad", name: "Bad", grants: ["fShare"], effects: [add(checks.will, characterLevel)] }),
  feat({ id: "fParent", name: "Parent", grants: ["fBad"] }),
] });
const { evaluate, resolve } = createSimulator(buildCatalog("imports", gift, grants, [
  adjustment({ id: "pGuard", name: "Guard", grants: [
    activation({ id: "aGuard", name: "Guard", effects: [add(checks.will, 2)] }),
  ] }),
  adjustment({ id: "pDex", name: "Dex", effects: [add(abilityScore("DEX"), enhancement(4))] }),
  adjustment({ id: "pShell", name: "Shell", effects: [
    add(armorClassBonus, enhancement(1)), add(naturalArmorBonus, enhancement(2))] }),
  adjustment({ id: "pHide", name: "Hide", effects: [add(skillBonus(pickOf(skills.stealth)), 2)] }),
  adjustment({ id: "pCharm", name: "Charm", effects: [add(checks.will, abilityModifier("CHA"))] }),
]));

// Core Rulebook, Ability Scores. Dexterity modifies all three checks and touch AC.
test("A4 changes to a linked score invalidate imports and explain the modifier", () => {
  const saved = { value: 18, includes: [] };
  const { totals } = evaluate({ character, entries: [{ id: "pDex" }],
    imported: { ac: saved, svRef: saved, skStealth: saved } });
  for (const id of ["ac", "svRef", "skStealth"])
    expect(totals[id]).toMatchObject({ status: "unresolved", lastKnown: 18 });
  expect(totals.touch).toMatchObject({ value: 12, sources: [{ target: "aDEX", amount: 4, applied: 2 }] });
});

// Import contract. Both bonuses above require an enabled source.
test("A4 inactive picks expire an included bonus", () => {
  for (const [id, field] of [["ioRing","gIsEquip"], ["aGuard","abilActive"]] as const) {
    for (const instance of [id,"source"]) {
      const entries = [{ id, instance, fields: { [field]: 0 } }];
      const imported = { svWill: { value: 2, includes: [instance] } };
      const result = evaluate({ character, entries, imported });
      expect(result.totals.svWill).toMatchObject({ status: "unresolved", lastKnown: 2 });
      expect(result.diagnostics.find(d => d.field === "svWill")).toMatchObject({ instance, id });
    }
  }
});

// A missing input cannot silently become a modifier of zero.
test("A4 unsupported picks and missing abilities are local to the rule", () => {
  const entries = ["pHide","pCharm","fGood"].map(id => ({ id }));
  const result = evaluate({ character: { scores: character.scores!, saves: character.saves! }, entries });
  expect(result.blocked.sort()).toEqual(["pCharm","pHide"]);
  expect(result.diagnostics.some(issue => issue.message.includes("aCHA"))).toBe(true);
  expect(result.totals.svWill!.status).toBe("unresolved");
  expect(result.totals.svRef!.value).toBe(2);
  expect(evaluate({ character: { ...character, scores: { ...character.scores, aCHA: 16 } }, entries })
    .totals.svWill!.value).toBe(3);
});

// Core Rulebook, Feats, Benefit. See docs/simulator-calibration.md for the Classic exception.
test("a grant and a selected feat share identity even with custom instance names", () => {
  for (const selected of [{ id: "fT20Child" }, { id: "fT20Child", instance: "chosen" }]) {
    const request = { character, entries: [{ id: "fT20Parent" }, selected] };
    expect(evaluate(request).totals.svWill!.value).toBe(2);
    expect(evaluate({ ...request, compatibility: "heroLab" }).totals.svWill!.value).toBe(4);
  }
});

// Separate enhanced quantities, as in the Core Rulebook's Magic Armor and Barkskin.
test("natural armor and AC have independent enhancement competitions", () => {
  const { totals } = evaluate({ character, entries: [{ id: "pShell" }] });
  for (const id of ["ac","flatFooted"]) {
    expect(totals[id]!.value).toBe(13);
    expect(totals[id]!.sources.map(s => s.applied)).toEqual([1,2]);
  }
});

// A4 dependencies. Losing one path leaves the independent grant active.
test("failed grants disable their parents and leave shared grants in either order", () => {
  const instance = "fParent";
  const request = { character, entries: [{ id: instance }], controls: [{ instance, pool: "p", cost: 1 }],
    resources: [{ id: "p", maximum: 1, spent: 0 }] };
  expect(resolve(request, instance).change).toBeUndefined();
  for (const ids of [["fGood","fBad"], ["fBad","fGood"]]) {
    const result = evaluate({ character, entries: ids.map(id => ({ id })) });
    expect(result.totals.svRef!.value).toBe(2);
    expect(result.grants.fShare).toEqual(["fGood"]);
  }
});
