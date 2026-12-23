import { expect, test } from "bun:test";
import { compile } from "type20/herolab";
import { adjustments } from "../test/simulation/adjustments";
import { rolls, session } from "../test/simulation/reading";
import calibration from "./calibration";

const apply = adjustments(compile(calibration));

// Inputs and observed results from the disposable hero in docs/property-testing.md.
function trial(mode: number) {
  const { context, totals } = session({});
  const weapons = [
    { fields: { id: "wLongsword" }, tags: ["wType.S"] },
    { fields: { id: "wRapier" }, tags: ["wType.P"] },
    { fields: { id: "wMornStar" }, tags: ["wType.B","wType.P"] },
  ];
  context.hero.weapons = weapons;
  apply(calibration.id,{pAdjust:mode,pIsOn:1},context);
  return { tags: weapons.map(w => w.tags), initiative: totals()[1][rolls.indexOf("Initiative")] };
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
