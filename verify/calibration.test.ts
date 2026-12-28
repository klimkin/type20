import { expect, test } from "bun:test";
import { compile } from "type20/herolab";
import { pathfinder } from "../test/simulation/pathfinder";
import calibration from "../diagnostics/calibration";
import probes, { selection, stacking } from "../diagnostics/stacking";

const apply = pathfinder(compile(calibration));

// Inputs and observed results from the disposable hero in docs/property-testing.md.
function trial(mode: number) {
  const melee = { attack: 0, damage: 0, attackAbility: "aSTR", damageAbility: "aSTR" } as const;
  const { hero, totals } = apply({ weapons: {
    wLongsword: { ...melee, tags: ["wType.S"] },
    wRapier: { ...melee, tags: ["wType.P"] },
    wMornStar: { ...melee, tags: ["wType.B","wType.P"] },
  } }, { id: calibration.id, fields: { pAdjust: mode } });
  return { tags: hero.weapons.map(w => w.tags), initiative: totals.Initiative };
}

test("calibration applies Keen to each weapon and preserves existing types", () => {
  const baseline = [["wType.S"],["wType.P"],["wType.B","wType.P"]];
  expect(trial(0).tags).toEqual(baseline);
  expect(trial(1).tags).toEqual(baseline.map(tags => [...tags,"Helper.Keen"]));
  // docs/property-testing.md: assigning slashing twice gives two tags.
  expect(trial(2).tags).toEqual([["wType.S","wType.S"],["wType.P","wType.S"],["wType.B","wType.P","wType.S"]]);
  expect(trial(3).tags).toEqual([["wType.S"],["wType.S"],["wType.S"]]);
});

test("initiative matches Hero Lab for both luck orders and mixed bonus types", () => {
  expect([0,4,5,6].map(mode => trial(mode).initiative)).toEqual([0,3,3,5]);
});

// Observations from Hero Lab Classic on an unlevelled hero, see docs/bonus-verification.md.
const simulate = pathfinder(compile(probes));
const blade = { attack: -4, damage: 0, attackAbility: "aSTR", damageAbility: "aSTR" } as const;
const base = {
  weapons: { wLongsword: blade, wRapier: blade },
  skills: { skStealth: { base: 0, ability: "aDEX" }, skPercep: { base: 0, ability: "aWIS" } },
} as const;
const mode = (pAdjust: number) => ({ id: stacking.id, fields: { pAdjust } });

test("group and individual modifiers match the observed saves, Stealth and initiative", () => {
  function checks(n: number) {
    const t = simulate(base, mode(n)).totals;
    return [t.svFort, t.svRef, t.svWill, t.skStealth, t.Initiative];
  }
  expect(checks(0)).toEqual([0, 0, 0, 0, 0]);
  for (let n = 1; n <= 9; n++) expect(checks(n)).toEqual([2, 2, 3, 3, 3]);
  expect(checks(10)).toEqual([2, 3, 5, 5, 5]);
  expect(checks(11)).toEqual([2, 2, 3, 0, 0]);
  expect(checks(17)).toEqual([-2, -2, -1, -3, -2]);
  expect(checks(18)).toEqual([0, 2, 0, 2, 2]);
  expect(checks(19)).toEqual([0, -2, 0, -2, -2]);
  expect(checks(23)).toEqual([-2, -2, -4, 0, 0]);
});

test("deflection, dodge, Dexterity, natural armor and speed match the three AC displays and movement", () => {
  for (const [n, ac, touch, flatFooted, speed] of [
    [0, 10, 10, 10, 30], [11, 13, 13, 13, 30], [12, 19, 15, 14, 40], [13, 15, 15, 15, 45],
    [18, 17, 12, 15, 30], [19, 13, 10, 11, 30], [24, 17, 12, 17, 25],
  ] as const) expect(simulate(base, mode(n)).totals).toMatchObject({ ac, touch, flatFooted, speed });
});

test("global and per-weapon bonuses combine independently for attack and damage", () => {
  for (const [n, attack, damage] of [
    [0, -4, 0], [14, 1, 3], [15, -1, 2], [16, -1, 2],
    [20, -1, 5], [21, -2, 3], [22, -2, 3], [23, -8, -4],
  ] as const) expect(simulate(base, mode(n)).weapons).toEqual({
    wLongsword: { attack, damage }, wRapier: { attack, damage },
  });
});

test("two adjustment menus gate every effect and share the fixed and iterated targets", () => {
  function selected(menus: string[], pIsOn = 1) {
    const { totals, weapons } = simulate(base, mode(24), { id: selection.id, menus, fields: { pIsOn } });
    const { wLongsword: sword, wRapier: rapier } = weapons;
    return [totals.skStealth, totals.skPercep, sword!.attack, sword!.damage, rapier!.attack, rapier!.damage];
  }
  const unchanged = [0, 0, -4, 0, -4, 0];
  expect(selected([])).toEqual(unchanged);
  expect(selected(["wLongsword"])).toEqual(unchanged);
  expect(selected(["wLongsword", "skStealth"])).toEqual([5, 0, 1, 5, -2, 2]);
  expect(selected(["wRapier", "skStealth"])).toEqual([5, 0, -2, 2, 1, 5]);
  expect(selected(["wRapier", "skPercep"])).toEqual([2, 3, -2, 2, 1, 5]);
  expect(selected(["wRapier", "skPercep"], 0)).toEqual(unchanged);
});
