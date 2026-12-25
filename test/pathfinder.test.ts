import { expect, test } from "bun:test";
import { pathfinder, stacked, type Character } from "./simulation/pathfinder";

test("stacking sums circumstances and selects the best luck and worst luck penalty", () => {
  const one = { BonLuck: 4, PenLuck: -2, BonMorale: 2 };
  const two = { BonLuck: 3, PenLuck: -3, BonComp: 5 };
  expect(stacked(one, two)).toBe(8);
  expect(stacked(two, one)).toBe(8);
  expect(stacked({ ...one, ModCirc: 3 }, { ...two, ModCirc: 2 })).toBe(13);
  expect(stacked()).toBe(0);
});

test("the unmodified hero includes base scores, ranks and signed modifiers exactly once", () => {
  const { modifiers, totals } = pathfinder()({
    scores: { aDEX: 7, aCON: 16, aWIS: 12 }, saves: { svWill: 3 }, initiative: 1,
    skills: { skStealth: { base: 3, ability: "aDEX", ranks: 5 } },
  });
  expect(modifiers).toMatchObject({ aDEX: -2, aCON: 3, aWIS: 1 });
  expect(totals).toMatchObject({
    svRef: -2, svFort: 3, svWill: 4, skStealth: 6, Initiative: -1, ac: 8, touch: 8, flatFooted: 8,
  });
});

test("weapons apply independent signed attack and damage modifiers once", () => {
  const result = pathfinder()({
    scores: { aSTR: 7, aDEX: 16 },
    weapons: {
      sword: { attack: 8, damage: 1, attackAbility: "aSTR", damageAbility: "aSTR" },
      finesse: { attack: 8, damage: 1, attackAbility: "aDEX", damageAbility: "aSTR" },
      crossbow: { attack: 8, damage: 1, attackAbility: "aDEX", damageAbility: null },
    },
  });
  expect(result.weapons).toEqual({
    sword: { attack: 6, damage: -1 },
    finesse: { attack: 11, damage: -1 },
    crossbow: { attack: 11, damage: 1 },
  });
  expect(result.totals).toMatchObject({ Attack: 0, Damage: 0 });
});

test("the same hero template can be reused without keeping mutable pick state", () => {
  const run = pathfinder();
  const base: Character = { weapons: {
    bow: { attack: 4, damage: 2, attackAbility: "aDEX", damageAbility: null, tags: ["wType.P"] },
  } };
  const first = run(base);
  first.hero.weapons[0]!.tags.push("Helper.Keen");
  first.weapons.bow!.attack++;
  const second = run(base);
  expect(second.hero.weapons[0]!.tags).toEqual(["wType.P"]);
  expect(second.weapons.bow).toEqual({ attack: 4, damage: 2 });
});
