import { expect, test } from "bun:test";
import { program, select } from "type20/core";
import { checks, draw, effectPools, luck, penalty, spellAdjustment } from "type20/pf1";
import { compile } from "type20/herolab";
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

const base = { id: "pTrial", source: { name: "Trial" }, endWhen: "manual" } as const;

test("a selector can use a three-letter answer when the pool saves its data elsewhere", () => {
  const effect = select([{ tags: [], input: "SUN", effect: luck(2).consumable() }]);
  const spec = { ...base, onAdd: [{ target: checks.attack, effect }] };
  expect(() => compile(spellAdjustment(spec))).toThrow("collides");
  for (const view of ["effects", "grants"] as const) {
    const { fresh,run,press } = pools(spellAdjustment({ ...spec, layout: { kind: "pools", prefix: "Sol", view } }));
    const character = fresh(view === "effects" ? "" : "SUN");
    if (view === "effects") {
      run(character);
      expect(character.actions.some(a => a.shown)).toBe(false);
      press(character, "SUN");
    }
    run(character);
    expect(character.actions[0]!.livename).toContain("Attack +2 (1/1)");
  }
});

test("a completed reroll survives an early return in the reset hook", () => {
  const { fresh,run,press } = pools(spellAdjustment({ ...base,
    layout: effectPools("Test", { reroll: true, onReset: [program.stop] }),
    onAdd: draw([checks.will,checks.attack], 1, { replacement: false })
      .map(target => ({ target, effect: luck(1).consumable() })),
  }));
  const hero = fresh();
  const visible = () => hero.actions.filter(a => a.shown).map(a => a.actName);
  run(hero, { random: () => 0 });
  expect(visible()).toEqual(["Will +1"]);
  press(hero,"Reroll");
  run(hero, { random: () => 1 });
  expect(visible()).toEqual(["Attack +1"]);
});

test("a fixed tracker with no activations preserves its persistent effect", () => {
  const { fresh, run } = pools(spellAdjustment({ ...base, layout: effectPools("Fog"),
    onAdd: [{ target: checks.attack, effect: penalty(2).persistent() }],
  }));
  const hero = fresh();
  expect(run(hero)[0][0]).toBe(-2);
  expect(hero.actions).toHaveLength(0);
  expect(run(hero, { loading: true })[0][0]).toBe(-2);
});

test("reroll refuses damaged status or spending data without replacing the reading", () => {
  const { fresh, run, press } = pools(harrowing);
  for (const offset of [20,32]) {
    const hero = fresh();
    const valid = "P1201011001001000011ARRRRRRRRRRR100000000000";
    const damaged = valid.slice(0,offset) + "?" + valid.slice(offset+1);
    hero.root.Notes = damaged;
    run(hero);
    expect(hero.root.abText2).toContain("Check saved data");
    press(hero,"Reroll");
    run(hero, { random: () => { throw Error("rerolled invalid data"); } });
    expect(hero.root.Notes).toBe(damaged);
  }
});
