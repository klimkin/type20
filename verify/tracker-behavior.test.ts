import { expect, test } from "bun:test";
import { pools } from "../test/simulation/pools";
import { penalties, zero } from "../test/simulation/reading";
import harrowing from "../rules/harrowing";

test("a saved reading preserves its active attack, spent use and persistent penalties", () => {
  const { fresh, run } = pools(harrowing);
  // Existing P1 save from 7951814 with one of two Attack uses spent.
  const saved = "P1201011001001000011ARRRRRRRRRRR100000000000";
  const character = fresh("three days");
  character.root.Notes = saved;
  const neverDraw = () => { throw Error("reopening the portfolio rerolled the reading"); };
  expect(run(character, { loading: true, random: neverDraw })).toEqual([penalties,[1,0,0,0,0,0]]);
  expect(character.root.Notes).toBe(saved);
  const active = character.actions.find(a => a.abilActive)!;
  expect(active.livename).toContain("Attack +1 (1/2)");
  active.abilActive = 0;
  expect(run(character, { random: neverDraw })).toEqual([penalties,zero]);
  expect(active.shown).toBe(0);
  expect(character.root.pDuration).toBe("three days");
});
