import { expect, test } from "bun:test";
import { abilityModifier, abilityScore, activation, add, adjustment, armorClassBonus, catalog,
  annotate, atLeast, characterLevel, checks, choose, enhancement, feat, hero, join, naturalArmorBonus, pickOf,
  plus, signed, skillBonus, skills, title, totalOf, when, wondrousItem } from "type20/pf1";
import { buildCatalog } from "type20/simulator/build";
import { createSimulator, type Character } from "type20/simulator";
import { grants } from "../diagnostics/companion-effects";

const character: Character = { scores: { aWIS: 10, aDEX: 10 }, saves: { svWill: 0, svRef: 0 },
  skills: { skStealth: { base: 0, ability: "aDEX" } } };

// The Render-phase totalOf contract in verify/sheet.test.ts applies to
// both fixed and selected checks. A stale label cannot stand in for a total.
test("withhold titles that read unresolved or superseded totals, keeping other effects", () => {
  const choice = choose(hero.skills);
  const api = createSimulator(buildCatalog("titles",[
    adjustment({ id: "pFixed", name: "Fixed", effects: [
      add(checks.will,2), title(signed(totalOf(skillBonus(pickOf(skills.stealth)))))] }),
    adjustment({ id: "pChosen", name: "Chosen", inputs: [choice], effects: [title(signed(totalOf(skillBonus(choice))))] }),
    adjustment({ id: "pSave", name: "Save", effects: [title(signed(totalOf(checks.will)))] }),
  ]));
  const input = { character: { ...character, scores: { aSTR: 10, aDEX: 18, aWIS: 10 } },
    entries: [{ id: "pFixed" },{ id: "pChosen", menus: ["skStealth"] },{ id: "pSave" }] };
  const heavy = { size: "medium", items: [{ id: "pack", instance: "pack", location: "stowed", weight: 101 }] } as const;
  const check = (result: ReturnType<typeof api.evaluate>, visible: boolean) => {
    for (const instance of ["pFixed","pChosen"]) {
      expect(result.entries[instance]!.livename).toBe(visible ? "+4" : undefined);
      expect(result.diagnostics.some(d => d.instance === instance && d.field === "livename")).toBe(!visible);
    }
    expect(result.entries.pSave!.livename).toBe("+2");
    expect(result.totals.svWill!.value).toBe(2);
  };
  check(api.evaluate(input),true);
  check(api.evaluate({ ...input, equipment: heavy }),false);
  check(api.evaluate({ ...input, character: { ...character, scores: { aWIS: 10 } } }),false);
  for (const value of [4,7])
    check(api.evaluate({ ...input, imported: { skStealth: { value, includes: [] } } }),value === 4);
  const noWisdom = api.evaluate({ ...input, character: { ...character, scores: { aDEX: 18 } } });
  expect(noWisdom.entries.pSave!.livename).toBeUndefined();
  expect(noWisdom.entries.pChosen!.livename).toBe("+4");
  expect(noWisdom.entries.pFixed!.livename).toBe("+4");
  check(api.evaluate(input),true);
});

// docs/simulator.md, title diagnostics. Stealth is +4 from Dexterity 18.
// A stale guard cannot establish either the presence or absence of a title.
test("guard every title of a rule that reads an unavailable check", () => {
  const weapon = choose(hero.weapons);
  const stealth = skillBonus(pickOf(skills.stealth));
  const hide = totalOf(stealth);
  const will = totalOf(checks.will);
  const api = createSimulator(buildCatalog("display",[
    adjustment({ id: "pPlain", name: "Plain", inputs: [weapon], effects: [
      title("Plain"), annotate(weapon,signed(hide)),
      when(atLeast(hide,3),annotate(weapon,signed(plus(hide,1)))),
    ] }),
    adjustment({ id: "pMixed", name: "Mixed", inputs: [weapon], effects: [
      title(signed(plus(will,1))), annotate(weapon,signed(hide)),
    ] }),
    adjustment({ id: "pBoth", name: "Both", effects: [title(join(signed(hide),"/",signed(will)))] }),
    adjustment({ id: "pLow", name: "Low", effects: [when(atLeast(hide,3),title("Low"))] }),
    adjustment({ id: "pHigh", name: "High", effects: [when(atLeast(hide,5),title("High"))] }),
    adjustment({ id: "pFail", name: "Fail", effects: [add(stealth,characterLevel)] }),
  ]));
  const base = { ...character, scores: { aDEX: 18, aWIS: 10 },
    weapons: { blade: { attack: 0, damage: 0, attackAbility: null, damageAbility: null } } };
  const entries = [{ id: "pPlain", menus: ["blade"] },{ id: "pMixed", menus: ["blade"] },
    { id: "pBoth" },{ id: "pLow" },{ id: "pHigh" }];
  const input = { character: base, entries };
  const normal = api.evaluate(input);
  expect(normal.entries.pLow!.livename).toBe("Low");
  expect(normal.entries.pHigh!.livename).toBeUndefined();
  expect(normal.diagnostics.some(d => d.field === "livename")).toBe(false);
  const imported = { skStealth: { value: 7, includes: [] } };
  for (const result of [api.evaluate({ ...input, imported }),
    api.evaluate({ ...input, entries: [...entries,{ id: "pFail" }] }),
    api.evaluate({ ...input, character: { ...base, scores: { aWIS: 10 } } })]) {
    expect(result.entries.pPlain!.livename).toBeUndefined();
    expect(result.entries.pMixed!.livename).toBeUndefined();
    expect(result.entries.pBoth!.livename).toBeUndefined();
    expect(result.entries.pLow!.livename).toBeUndefined();
    expect(result.entries.pHigh!.livename).toBeUndefined();
    expect(result.diagnostics.filter(d => d.field === "livename").map(d => d.id).sort())
      .toEqual(["pBoth","pHigh","pLow","pMixed","pPlain"]);
  }
  const both = api.evaluate({ ...input, imported: { ...imported, svWill: { value: 6, includes: [] } } });
  expect(both.entries.pPlain!.livename).toBeUndefined();
  expect(both.entries.pMixed!.livename).toBeUndefined();
  const causes = both.diagnostics.filter(d => d.field === "livename" && d.id === "pBoth");
  expect(causes).toHaveLength(2);
  for (const id of ["skStealth","svWill"]) expect(causes.some(d => d.message.includes(id))).toBe(true);
});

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

// docs/simulator-calibration.md, Generated armor, shield, speed and grants.
// The parent grants the +2 Will feat only while its switch is on.
test("a disabled entry grants nothing and re-enabling it restores the grant", () => {
  for (const pIsOn of [1,0,1]) {
    const result = evaluate({ character, entries: [{ id: "fT20Parent", fields: { pIsOn } }] });
    expect(result.grants.fT20Child).toEqual(pIsOn ? ["fT20Parent"] : undefined);
    expect(result.entries.fT20Child !== undefined).toBe(!!pIsOn);
    expect(result.totals.svWill!.value).toBe(pIsOn ? 2 : 0);
  }
});
