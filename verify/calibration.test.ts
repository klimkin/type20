import { expect, test } from "bun:test";
import { compile } from "type20/herolab";
import { pathfinder } from "../test/simulation/pathfinder";
import calibration from "./calibration";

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
  expect(trial(2).tags).toEqual([["wType.S"],["wType.P","wType.S"],["wType.B","wType.P","wType.S"]]);
  expect(trial(3).tags).toEqual([["wType.S"],["wType.S"],["wType.S"]]);
});

test("initiative matches Hero Lab for both luck orders and mixed bonus types", () => {
  expect([0,4,5,6].map(mode => trial(mode).initiative)).toEqual([0,3,3,5]);
});
