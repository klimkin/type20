import { expect, test } from "bun:test";
import { program, select } from "type20/core";
import { checks, draw, effectPools, luck, morale, penalty, spellAdjustment } from "type20/pf1";
import { compile } from "type20/herolab";
import { pools } from "../test/simulation/pools";
import { parseXml } from "../tools/xml";
import { penalties, rows, zero } from "../test/simulation/reading";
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

test("sampled pools give the expected uses and bonus across deck and storage boundaries", () => {
  // Use a literal deck as the oracle. Different cards can award the same bonus.
  for (const [size, kinds, count, replacement] of [
    [79, 10, 9, false], [89, 11, 12, false], [89, 20, 35, true],
  ] as const) {
    const deck = Array.from({ length: size }, (_, i) => i % kinds + 1);
    const rule = spellAdjustment({ ...base, layout: effectPools("Draw"),
      onAdd: draw(deck, count, { replacement })
        .map(n => ({ target: checks.will, effect: luck(n).consumable() })),
    });
    const { fresh, run } = pools(rule, count > 9 ? { version: "P2", radix: 36 } : {});
    const hero = fresh();
    const available = [...deck], awards: number[] = [];
    run(hero, { random: limit => {
      expect(limit).toBe(available.length);
      const i = replacement ? kinds - 1 : (limit - 1 - awards.length * 3) % limit;
      awards.push(available[i]!);
      if (!replacement) available.splice(i, 1);
      return i;
    } });
    expect(awards).toHaveLength(count);
    const visible = hero.actions.filter(a => a.shown);
    expect(visible).toHaveLength(new Set(awards).size);
    for (const n of new Set(awards)) {
      const uses = awards.filter(x => x === n).length;
      const action = visible.find(a => a.actName === "Will +" + n)!;
      expect(action.livename).toContain(`Will +${n} (${uses}/${uses})`);
      action.abilActive = 1;
      expect(run(hero)[1]).toEqual([0,0,0,0,n,0]);
      action.abilActive = 0;
      expect(run(hero)[1]).toEqual(zero);
      if (uses === 1) expect(action.shown).toBe(0);
      else expect(action.livename).toContain(`(${uses-1}/${uses})`);
    }
  }
});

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

test("damaged readings cannot be edited or rerolled even through a stale control", () => {
  const { fresh, run, trigger } = pools(harrowing);
  for (const offset of [0,2,20,32]) {
    const hero = fresh();
    const valid = "P1201011001001000011ARRRRRRRRRRR100000000000";
    const damaged = valid.slice(0,offset) + "?" + valid.slice(offset+1);
    hero.root.Notes = damaged;
    hero.root.pAdjust = 1;
    expect(run(hero)).toEqual([zero,zero]);
    expect(hero.root.abText2).toContain("Check saved data");
    for (const id of ["edit","dec0","inc1","reroll"]) expect(hero.ui[id+"_visible"]).toBe(0);
    trigger(hero,"dec0");
    expect(hero.root.Notes).toBe(damaged);
    trigger(hero,"inc1");
    expect(hero.root.Notes).toBe(damaged);
    trigger(hero,"Reroll");
    run(hero, { random: () => { throw Error("rerolled invalid data"); } });
    expect(hero.root.Notes).toBe(damaged);
  }
});

test("a draw with no consumable results stays ongoing in either layout", () => {
  const lasting = { target: checks.attack, effect: penalty(2).persistent() };
  const once = { target: checks.will, effect: luck(1).consumable() };
  const spec = { ...base, endWhen: "allConsumed" as const,
    onAdd: draw([lasting,once],2,{ replacement:true }).map(row => row) };
  const row = rows(parseXml(compile(spellAdjustment(spec))).all("thing"));
  const pool = pools(spellAdjustment({ ...spec, layout:effectPools("NoUse") }));
  const list = row.fresh(), tracker = pool.fresh();
  const expected: [number[], number[]] = [[-4,0,0,0,0,0],zero];
  for (const options of [{random: () => 0},{loading:true},{}]) {
    expect(row.run(list,options)).toEqual(expected);
    expect(pool.run(tracker,options)).toEqual(expected);
    expect(list[0]!.livename).not.toContain("Ended");
    expect(list.slice(1).every(f => f.shown && f.pIsOn)).toBe(true);
  }
  const mixed = row.fresh();
  let i = 0;
  row.run(mixed,{random: () => i++});
  mixed[2]!.pIsOn = 1;
  expect(row.run(mixed)[1][4]).toBe(1);
  mixed[2]!.pIsOn = 0;
  expect(row.run(mixed)).toEqual([zero,zero]);
  expect(mixed[0]!.livename).toContain("Ended");
});

test("an early callback exit cannot lose an activation or a charge", () => {
  const award = { target:checks.will,effect:luck(1).consumable() };
  for (const spendOn of ["activate","deactivate"] as const) {
    const {fresh,run} = pools(spellAdjustment({ ...base, onAdd:[award,award],
      layout:effectPools("Hook",{policy:{spendOn},
        onActivate: () => [program.debug("activated"),program.stop],
        onSpend: () => [program.debug("spent"),program.stop],
      }),
    }),{prepaid:spendOn === "activate"});
    const hero = fresh(), action = hero.actions[0]!, trace: string[] = [];
    run(hero,{trace});
    action.abilActive = 1;
    for (const loading of [false,true,false]) expect(run(hero,{loading,trace})[1][4]).toBe(1);
    action.abilActive = 0;
    expect(run(hero,{trace})[1]).toEqual(zero);
    expect(run(hero,{loading:true,trace})[1]).toEqual(zero);
    expect(action.livename).toContain("(1/2)");
    expect(trace).toEqual(spendOn === "deactivate" ? ["activated","spent"] : ["spent","activated"]);
  }
});

test("equal Will bonuses remain distinguishable in the editor and In-Play", () => {
  const { fresh,run } = pools(spellAdjustment({ ...base, layout:effectPools("Types"),
    onAdd:[luck(1),morale(1)].map(b => ({target:checks.will,effect:b.consumable()})),
  }));
  const hero = fresh();
  run(hero);
  for (const kind of ["luck","morale"]) {
    expect(Object.values(hero.labels).some(label => label.includes("Will +1 "+kind))).toBe(true);
    expect(hero.actions.some(action => String(action.livename).includes("Will +1 "+kind))).toBe(true);
  }
});

test("the tracker cannot share saved storage with a display or scratch field", () => {
  for (const field of ["abText","abText2","ABTEXT","livename","pDuration","pSource"])
    expect(() => compile(spellAdjustment({ ...base,
      layout:effectPools("Own",{storage:{version:"F1",field:program.state.savedText(field)}}),
      onAdd:[{target:checks.will,effect:luck(1).consumable()}],
    }))).toThrow("conflicts");
});
