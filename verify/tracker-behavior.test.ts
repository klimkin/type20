import { expect, test } from "bun:test";
import { program, select } from "type20/core";
import { checks, draw, effectPools, luck, morale, penalty, spellAdjustment } from "type20/pf1";
import { compile } from "type20/herolab";
import { pools } from "../test/simulation/pools";
import { parseXml } from "../tools/xml";
import { penalties, rows, zero } from "../test/simulation/reading";
import harrowing from "../rules/harrowing";
import shift from "../examples/advanced/watch-editor";
import wards from "../examples/wards";
import wild from "../examples/wild-watch";
import training from "../examples/training";
import { cards } from "../test/simulation/reading";

// Source: Watch Shift in Classic, docs/simulator.md#shared-tracker-validation.
test("Watch Shift edits a dozen charges but leaves a damaged save untouched", () => {
  const { fresh, run, press } = pools(shift, { version: "P2", radix: 36 });
  const hero = fresh();
  run(hero);
  expect(hero.root.Notes).toBe("P2CR0");
  press(hero, "dec0");
  run(hero);
  expect(hero.labels.summary).toContain("11 / 12 assigned");
  press(hero, "inc0");
  run(hero);
  expect(hero.root.Notes).toBe("P2CR0");

  hero.root.Notes = "P2?R0";
  hero.root.pAdjust = 1;
  run(hero);
  for (const button of ["inc0", "dec0"]) {
    expect(hero.labels.hint).toBe("Check saved data before editing.");
    press(hero, button);
    expect(hero.root.Notes).toBe("P2?R0");
    run(hero);
  }
});

// Source: docs/harrowing.md, bonus pairs and the two penalty columns.
test("Harrowing pairs bonuses across rows and groups ongoing save penalties on the left", () => {
  const { fresh, run, cells } = pools(harrowing);
  const hero = fresh();
  run(hero, { alignment: null });
  const rows = new Map<number, string[]>();
  for (const key of [...cells].sort((a,b) => Number(hero.ui[a+"_left"]) - Number(hero.ui[b+"_left"]))) {
    const label = hero.labels[key]!.replace(/\{[^}]+\}/g, "");
    const top = Number(hero.ui[key+"_top"]);
    rows.set(top, [...rows.get(top) ?? [], label]);
  }
  expect([...rows].sort(([a],[b]) => a-b).map(([,labels]) => labels)).toEqual([
    ["Fortitude +1","Fortitude +2"], ["Reflex +1","Reflex +2"], ["Will +1","Will +2"],
    ["Attack +1","Attack +2"], ["Skills +1","Skills +2"], ["Any d20 +1","Any d20 +2"],
    ["Fortitude -1","Attack -1"], ["Reflex -1","Skills -1"], ["Will -1","Any d20 -1"],
  ]);
});

// Source: docs/adjustment-storage.md#iterating-over-counter-children.
test("counter edits stay with their bonus even if children are visited backwards", () => {
  const { fresh, run, field, useLimit } = pools(harrowing);
  const hero = fresh(), options = { alignment: null };
  run(hero, options);
  hero.children = Object.fromEntries(Object.entries(hero.children).reverse());
  field(hero, "Any d20 +2", "max", 1);
  field(hero, "Fortitude +1", "max", 1);
  run(hero, options);
  expect(useLimit(hero, "Any d20 +2")).toBe(1);
  expect(useLimit(hero, "Fortitude +1")).toBe(1);
  field(hero, "Any d20 +2", "used", 1);
  field(hero, "Skills -1", "max", 1);
  expect(run(hero, options)).toEqual([[0,0,0,-1,0,0], zero]);
  expect(hero.labels.summary).toBe("3 / 9 assigned");
  expect(hero.labels.remaining).toBe("1 / 2 remaining");
  run(hero, { ...options, loading: true });
  expect(field(hero, "Any d20 +2", "used")).toBe(1);
  expect(field(hero, "Fortitude +1", "used")).toBe(0);
});

// Source: docs/adjustment-storage.md#fixed-counter-tables.
test("a single editor declares its table portals before any template", () => {
  const sections = parseXml(compile(harrowing)).children.map(entry => entry.tag);
  expect(sections).toContain("portal");
  expect(sections.lastIndexOf("portal")).toBeLessThan(sections.indexOf("template"));
});

// Source: docs/adjustment-storage.md#fixed-counter-tables, lawful good reading.
test("editing a penalty and spending Attack leave Fortitude available in In-Play", () => {
  const { fresh, run, field } = pools(harrowing);
  const hero = fresh();
  expect(run(hero, { alignment: "LG", draw: [18,19,10,37,0,1,28,46,44] }))
    .toEqual([[0,0,0,0,-1,0],zero]);
  field(hero, "Attack +2", "used", 1);
  run(hero);
  field(hero, "Will -1", "max", 0);
  field(hero, "Skills -1", "max", 1);
  const skills = [0,0,0,-1,0,0];
  expect(run(hero)).toEqual([skills,zero]);
  const available = hero.actions.filter(a => a.shown);
  expect(available.map(a => a.actName)).toContain("Attack +1");
  expect(available.map(a => a.actName)).not.toContain("Attack +2");
  const fort = available.find(a => a.actName === "Fortitude +2")!;
  fort.abilActive = 1;
  expect(run(hero)).toEqual([skills,[0,0,2,0,0,0]]);
  fort.abilActive = 0;
  expect(run(hero)).toEqual([skills,zero]);
  expect(field(hero, "Fortitude +2", "used")).toBe(1);
  expect(field(hero, "Attack +2", "used")).toBe(1);
  expect(hero.labels.remaining).toBe("6 / 8 remaining");
});

// Source: docs/adjustment-storage.md, Fortitude counters on a fresh hero.
test("Used limits follow the new draw immediately, without a manual edit", () => {
  const { fresh, run, press, field, useLimit } = pools(harrowing);
  const hero = fresh();
  // LG: two nonmatching Shields and the LG Shield, plus six other cards.
  run(hero, { alignment: "LG", draw: [19,20,18,10,37,1,2,46,47] });
  expect(field(hero, "Fortitude +1", "max")).toBe(2);
  expect(field(hero, "Fortitude +2", "max")).toBe(1);
  expect(useLimit(hero, "Fortitude +1")).toBe(2);
  expect(useLimit(hero, "Fortitude +2")).toBe(1);
  expect(useLimit(hero, "Reflex +2")).toBe(0);
  press(hero, "Reroll");
  // All nine Keys, including the LG card, and no Shields.
  run(hero, { alignment: "LG", draw: [9,10,11,12,13,14,15,16,17] });
  expect(useLimit(hero, "Fortitude +1")).toBe(0);
  expect(useLimit(hero, "Fortitude +2")).toBe(0);
  expect(useLimit(hero, "Reflex +2")).toBe(1);
  expect(useLimit(hero, "Reflex +1")).toBe(7);
});

// Source: docs/adjustment-storage.md, native Max and Used controls.
test("Used is bounded by Drawn when spending, restoring and reloading", () => {
  const { fresh, run, field, useLimit } = pools(harrowing);
  const hero = fresh(), options = { alignment: null };
  run(hero, options);
  field(hero, "Any d20 +2", "max", 1);
  field(hero, "Reflex -1", "max", 8);
  const enabled: [number[],number[]] = [[0,-8,0,0,0,0],zero];
  expect(run(hero, options)).toEqual(enabled);
  expect(useLimit(hero, "Any d20 +1")).toBe(0);
  expect(useLimit(hero, "Any d20 +2")).toBe(1);
  field(hero, "Any d20 +2", "used", 1);
  expect(run(hero, options)).toEqual([zero,zero]);
  expect(hero.labels.remaining).toBe("0 / 1 remaining");
  const saved = hero.root.Notes!;
  field(hero, "Any d20 +2", "used", 2);
  run(hero, options);
  expect(hero.root.Notes).toBe(saved);
  expect(field(hero, "Any d20 +2", "used")).toBe(1);
  const loaded = fresh();
  loaded.root.Notes = saved;
  expect(run(loaded, { ...options, loading: true })).toEqual([zero,zero]);
  expect(field(loaded, "Any d20 +2", "max")).toBe(1);
  expect(field(loaded, "Any d20 +2", "used")).toBe(1);
  expect(useLimit(loaded, "Any d20 +2")).toBe(1);
  field(loaded, "Any d20 +2", "used", 0);
  expect(run(loaded, options)).toEqual(enabled);
  expect(loaded.labels.remaining).toBe("1 / 1 remaining");
});

// Source: docs/harrowing.md, finish an active roll before correcting its bonus, even while paused.
test("the native wrench rejects Drawn edits to an active use but accepts unrelated corrections", () => {
  const { fresh, run, field } = pools(harrowing);
  const character = fresh();
  run(character, { draw: cards });
  const attack = character.actions[0]!;
  attack.abilActive = 1;
  expect(run(character)).toEqual([penalties,[1,0,0,0,0,0]]);
  const active = character.root.Notes;

  // Reducing two cards to one is otherwise valid and stays within the nine-card budget.
  field(character, "Attack +1", "max", 1);
  run(character);
  expect(field(character, "Attack +1", "max")).toBe(2);
  expect(character.root.Notes).toBe(active);
  expect(attack.abilActive).toBe(1);

  field(character, "Attack -1", "max", 0);
  // docs/simulator.md: an incomplete reading pauses the bonus without spending it.
  expect(run(character)).toEqual([[-1,...penalties.slice(1)],zero]);
  expect(field(character, "Attack -1", "max")).toBe(0);
  expect(character.labels.summary).toBe("8 / 9 assigned");
  const corrected = character.root.Notes;
  expect(corrected).not.toBe(active);
  // There is now room to increase the active pool, but it must still refuse the edit.
  field(character, "Attack +1", "max", 3);
  run(character);
  expect(field(character, "Attack +1", "max")).toBe(2);
  expect(character.root.Notes).toBe(corrected);
  field(character, "Reflex +2", "max", 2);
  expect(run(character)).toEqual([[-1,...penalties.slice(1)],[1,0,0,0,0,0]]);
  expect(field(character, "Reflex +2", "max")).toBe(2);
  expect(character.labels.summary).toBe("9 / 9 assigned");
  expect(character.labels.remaining).toBe("5 / 5 remaining");

  character.root.pIsOn = 0;
  run(character);
  const paused = character.root.Notes;
  field(character, "Attack +1", "max", 1);
  run(character);
  expect(field(character, "Attack +1", "max")).toBe(2);
  expect(character.root.Notes).toBe(paused);
  field(character, "Reflex +2", "max", 1);
  run(character);
  expect(field(character, "Reflex +2", "max")).toBe(1);
  expect(character.labels.summary).toBe("8 / 9 assigned");
});

// Sources: docs/trackers.md, P2 stores 10-35 grants; docs/adjustment-storage.md, Used is bounded by Drawn.
test("a native counter grid keeps limits above nine through edits and reload", () => {
  const award = { target: checks.will, effect: luck(1).consumable() };
  const rule = spellAdjustment({ id: "pDozen", source: { name: "Dozen" }, endWhen: "manual",
    layout: effectPools("Dozen", { editor: "counters", reroll: true }),
    onAdd: draw([award], 12, { replacement: true }).map(row => row),
  });
  const { fresh, run, field, useLimit, press } = pools(rule, { version: "P2", radix: 36 });
  const character = fresh();
  run(character, { random: () => 0 });
  expect(field(character, "Will +1", "max")).toBe(12);
  expect(useLimit(character, "Will +1")).toBe(12);
  field(character, "Will +1", "used", 10);
  run(character);
  expect(field(character, "Will +1", "used")).toBe(10);
  expect(character.labels.remaining).toBe("2 / 12 remaining");
  const saved = character.root.Notes;
  field(character, "Will +1", "used", 13);
  run(character);
  expect(character.root.Notes).toBe(saved);
  expect(field(character, "Will +1", "used")).toBe(10);
  field(character, "Will +1", "max", 13);
  run(character);
  expect(field(character, "Will +1", "max")).toBe(12);
  expect(useLimit(character, "Will +1")).toBe(12);
  field(character, "Will +1", "max", 11);
  run(character);
  expect(field(character, "Will +1", "max")).toBe(11);
  expect(useLimit(character, "Will +1")).toBe(11);
  expect(character.labels.remaining).toBe("1 / 11 remaining");

  const loaded = fresh();
  loaded.root.Notes = character.root.Notes!;
  run(loaded, { loading: true });
  expect(field(loaded, "Will +1", "max")).toBe(11);
  expect(field(loaded, "Will +1", "used")).toBe(10);
  expect(useLimit(loaded, "Will +1")).toBe(11);
  press(loaded, "Reroll");
  run(loaded, { random: () => 0 });
  expect(field(loaded, "Will +1", "max")).toBe(12);
  expect(field(loaded, "Will +1", "used")).toBe(0);
  expect(useLimit(loaded, "Will +1")).toBe(12);
});

test("a saved reading preserves its active attack, spent use and persistent penalties", () => {
  const { fresh, run, field } = pools(harrowing);
  // Existing P1 save from 7951814 with one of two Attack uses spent.
  const saved = "P1201011001001000011ARRRRRRRRRRR100000000000";
  const character = fresh("three days");
  character.root.Notes = saved;
  character.root.pAdjust = 1; // Saved with the former Edit effects box checked.
  const neverDraw = () => { throw Error("reopening the portfolio rerolled the reading"); };
  expect(run(character, { loading: true, random: neverDraw })).toEqual([penalties,[1,0,0,0,0,0]]);
  expect(character.root.Notes).toBe(saved);
  const active = character.actions.find(a => a.abilActive)!;
  expect(active.livename).toContain("Attack +1 (1/2)");
  expect(field(character, "Attack +1", "max")).toBe(2);
  expect(field(character, "Attack +1", "used")).toBe(1);
  field(character, "Attack +1", "used", 0);
  run(character, { random: neverDraw });
  expect(character.root.Notes).toBe(saved);
  active.abilActive = 0;
  expect(run(character, { random: neverDraw })).toEqual([penalties,zero]);
  expect(active.shown).toBe(0);
  expect(character.root.pDuration).toBe("three days");
});

const base = { id: "pTrial", source: { name: "Trial" }, endWhen: "manual" } as const;

// Source: docs/trackers.md, How pools count a draw. The selected card
// grants its printed penalty even when the table needs a wider index.
test("the first and last cards keep their penalties across table sizes", () => {
  for (const size of [10, 11, 36, 37]) {
    const deck = Array.from({ length: size }, (_, i) => i + 1);
    const rule = spellAdjustment({ ...base, layout: effectPools("Draw", { editor: "counters" }),
      onAdd: draw(deck, 1, { replacement: false })
        .map(n => ({ target: checks.will, effect: penalty(n).persistent() })),
    });
    const { fresh, run } = pools(rule);
    for (const pick of [0, size - 1]) {
      expect(run(fresh(), { random: () => pick })).toEqual([[0,0,0,0,-deck[pick]!,0], zero]);
    }
  }
});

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
  const { fresh,run,press } = pools(spellAdjustment({ ...spec, layout: effectPools("Sol") }));
  const character = fresh("personal note");
  run(character);
  expect(character.actions.some(a => a.shown)).toBe(false);
  press(character, "SUN");
  run(character);
  expect(character.actions[0]!.livename).toContain("Attack +2 (1/1)");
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
  const { fresh, run, trigger, field } = pools(harrowing);
  for (const offset of [0,2,20,32]) {
    const hero = fresh();
    const valid = "P1201011001001000011ARRRRRRRRRRR100000000000";
    const damaged = valid.slice(0,offset) + "?" + valid.slice(offset+1);
    hero.root.Notes = damaged;
    expect(run(hero)).toEqual([zero,zero]);
    expect(hero.root.livename).toContain("Check saved data");
    expect(hero.ui.reroll_visible).toBe(0);
    field(hero,"Attack +1","max",2);
    field(hero,"Attack +2","used",1);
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

// Sources: examples/wards.ts, docs/simulator.md (Fortitude costs two of four charges),
// and docs/trackers.md (default disabled policy pauses without spending).
test("Fortitude pays twice, refuses a third activation and leaves Reflex untouched", () => {
  const { fresh, run } = pools(wards, { prepaid: true });
  const hero = fresh(), fort = hero.actions[0]!, reflex = hero.actions[1]!;
  run(hero);
  for (const remaining of [2, 0]) {
    fort.abilActive = 1;
    expect(run(hero)[1][2]).toBe(2);
    expect(fort.livename).toContain(`(${remaining}/4)`);
    const saved = hero.root.Notes;
    hero.root.pIsOn = 0;
    expect(run(hero)).toEqual([zero, zero]);
    hero.root.pIsOn = 1;
    expect(run(hero)[1][2]).toBe(2);
    expect(hero.root.Notes).toBe(saved);
    fort.abilActive = 0;
    expect(run(hero)).toEqual([zero, zero]);
    expect(reflex.livename).toContain("(4/4)");
  }
  fort.abilActive = 1;
  expect(run(hero)).toEqual([zero, zero]);
  expect(fort.shown).toBe(0);
  expect(reflex.livename).toContain("(4/4)");
});

// Source: docs/trackers.md, a paused use occupies the exclusive activation slot.
test("Wild watch refuses Will while a Reflex use is paused", () => {
  const { fresh, run } = pools(wild);
  const hero = fresh();
  const catalog = ["tpAnimal", "tpMagBeast", "tpAnimal"].map((type, i) => ({
    fields: { name: String(i), id: "race" + i }, tags: ["HasType." + type],
  }));
  run(hero, { catalog, random: () => 0 });
  const reflex = hero.actions[0]!, will = hero.actions[1]!;
  reflex.abilActive = 1;
  expect(run(hero)[1][1]).toBe(1);
  hero.root.pIsOn = 0;
  expect(run(hero)).toEqual([zero, zero]);
  const saved = hero.root.Notes;
  will.abilActive = 1;
  expect(run(hero)).toEqual([zero, zero]);
  expect(hero.root.Notes).toBe(saved);
  hero.root.pIsOn = 1;
  expect(run(hero)[1]).toEqual([0, 1, 0, 0, 0, 0]);
  expect(will.abilActive).toBe(0);
  expect(will.livename).toContain("(1/1)");
});

// Source: examples/training.ts and docs/trackers.md, separate READY/ACTIVE/USED rows.
test("Training drill spends separate penalties and history preserves the ongoing initiative", () => {
  const row = rows(parseXml(compile(training)).all("thing")), hero = row.fresh();
  expect(row.run(hero)).toEqual([zero, [0, 0, 0, 0, 0, 3]]);
  const penalties = hero.slice(1).filter(f => String(f.livename).includes("READY"));
  expect(penalties).toHaveLength(2);
  for (const penalty of penalties) {
    penalty.pIsOn = 1;
    expect(row.run(hero)).toEqual([[-2, 0, 0, 0, 0, 0], [0, 0, 0, 0, 0, 3]]);
    penalty.pIsOn = 0;
    expect(row.run(hero)).toEqual([zero, [0, 0, 0, 0, 0, 3]]);
    expect(penalty.shown).toBe(0);
    hero[0]!.pAdjust = 1;
    expect(row.run(hero)).toEqual([zero, [0, 0, 0, 0, 0, 3]]);
    expect(penalty.shown).toBe(1);
    expect(penalty.livename).toContain("USED");
    hero[0]!.pAdjust = 0;
  }
});

// Source: docs/trackers.md, initialization creates ready uses without activating them.
test("both layouts initialize consumables ready", () => {
  const row = rows(parseXml(compile(training)).all("thing")), list = row.fresh();
  row.run(list);
  expect(list.slice(1).filter(f => String(f.livename).includes("READY")).map(f => f.pIsOn)).toEqual([0, 0]);
  const pool = pools(wards, { prepaid: true }), hero = pool.fresh();
  expect(pool.run(hero)).toEqual([zero, zero]);
  expect(hero.actions.map(a => a.abilActive)).toEqual([0, 0]);
  expect(hero.actions.every(a => String(a.livename).includes("(4/4)"))).toBe(true);
});

// Source: Harrowing spell text and docs/harrowing.md, all spent ends penalties.
test("Harrowing ends its penalties after every bonus is spent", () => {
  const { fresh, run } = pools(harrowing), hero = fresh();
  expect(run(hero, { draw: cards })[0]).toEqual(penalties);
  for (const action of hero.actions) {
    while (action.shown) {
      action.abilActive = 1;
      run(hero);
      action.abilActive = 0;
      run(hero);
    }
  }
  expect(run(hero)).toEqual([zero, zero]);
  expect(hero.root.livename).toContain("Ended");
});

// Source: examples/wild-watch.ts and docs/dsl.md, three distinct draws or no save.
test("Wild watch draws distinct races at the catalog boundary", () => {
  const tracker = pools(wild);
  for (const size of [2, 3, 4, 101]) {
    const hero = tracker.fresh(), trace: string[] = [];
    const catalog = Array.from({ length: size }, (_, i) => ({
      fields: { name: String(i), id: "race" + i }, tags: ["HasType.tpAnimal"],
    }));
    tracker.run(hero, { catalog, random: () => 0, trace });
    if (size === 2) {
      expect(hero.root.Notes).toBe("");
      expect(trace).toEqual([]);
    } else {
      expect(trace.map(t => t.split(" ").at(-2))).toEqual(["race0", "race1", "race2"]);
      expect(hero.actions[0]!.livename).toContain("(3/3)");
    }
  }
});

// Harrowing editor feedback, 2026-12-28. Keep help next to the title
// and center each header group over its corresponding total.
test("counter headers and totals stay paired when the title width changes", () => {
  const { fresh, run, press } = pools(harrowing);
  const hero = fresh();
  const left = (id: string) => Number(hero.ui[id+"_left"]);
  const right = (id: string) => left(id)+Number(hero.ui[id+"_width"]);
  const center = (id: string) => (left(id)+right(id))/2;
  for (const width of [72, 112, 180]) {
    hero.ui.heading_width = width;
    run(hero, { alignment: "LG", draw: [0, 9, 10, 18, 19, 24, 36, 45, 46] });
    const gap = left("info")-right("heading");
    expect(gap).toBeGreaterThanOrEqual(0);
    expect(gap).toBeLessThanOrEqual(10);
    expect((left("heading")+left("info")+18)/2).toBeCloseTo(center("summary"), 0);
    expect(center("reroll")).toBe(center("remaining"));
    expect(hero.ui.summary_top).toBe(hero.ui.remaining_top);
  }
  run(hero, { alignment: "N" });
  press(hero, "LG");
  run(hero, { alignment: "N" });
  expect(hero.ui.reroll_visible).toBe(1);
  expect(hero.labels.selection).toContain("LG");
  expect(right("selection")).toBeLessThan(left("info"));
  expect(left("info")+18).toBeLessThan(left("pick0"));
  expect(right("pick3")).toBeLessThan(left("reroll"));
});

// Source: docs/simulator.md#harrowing-controls, one hero changing alignment.
test("Harrowing switches controls without replacing the reading or spent uses", () => {
  const { fresh, run, press, field } = pools(harrowing);
  const hero = fresh();
  function controls(heading: boolean, choices: boolean, reroll: boolean) {
    expect(!!hero.ui.heading_visible).toBe(heading);
    expect(!!hero.ui.selection_visible).toBe(choices);
    for (const label of ["LG", "LE", "CG", "CE"]) {
      const choose = () => press(structuredClone(hero), label);
      if (choices) expect(choose).not.toThrow();
      else expect(choose).toThrow(/Hidden button/);
    }
    expect(!!hero.ui.reroll_visible).toBe(reroll);
    expect(hero.ui.summary_visible && hero.ui.remaining_visible).toBeTruthy();
  }
  run(hero, { alignment: null });
  controls(true, false, false);
  run(hero, { alignment: "N" });
  controls(false, true, false);
  press(hero, "LE");
  run(hero, { alignment: "N", draw: [0, 9, 10, 18, 19, 24, 36, 45, 46] });
  controls(false, true, true);
  field(hero, "Fortitude +1", "used", 1);
  run(hero, { alignment: "N" });
  const reading = hero.root.Notes;
  run(hero, { alignment: "LG" });
  controls(true, false, true);
  expect(hero.root.Notes).toBe(reading);
  expect(hero.root.livename).toBe("Harrowing (7/8)");
});

// Source: Harrowing spell text, a neutral caster chooses LG, LE, CG or CE;
// first suit contains one card of each alignment, hence one penalty and one +2 use.
test("each neutral opposition gives its penalty and changing it waits for a redraw", () => {
  const { fresh, run, press, trigger } = pools(harrowing);
  for (const opposite of ["LG", "LE", "CG", "CE"]) {
    const hero = fresh();
    run(hero, { alignment: "N" });
    press(hero, opposite);
    expect(run(hero, { alignment: "N", draw: Array.from({ length: 9 }, (_, i) => i) })[0]).toEqual([-1, 0, 0, 0, 0, 0]);
    const doubled = hero.actions.find(a => a.actName === "Attack +2")!;
    doubled.abilActive = 1;
    expect(run(hero, { alignment: "N" })[1]).toEqual([2, 0, 0, 0, 0, 0]);
    const saved = hero.root.Notes;
    trigger(hero, opposite === "LG" ? "CE" : "LG");
    expect(run(hero, { alignment: "N" })[1]).toEqual([2, 0, 0, 0, 0, 0]);
    expect(hero.root.Notes).toBe(saved);
    press(hero, "Reroll");
    // This reading has LG and neutral cards in the first four suits and a neutral Will card.
    // A new LG opposition penalizes those four suits; a new CE opposition penalizes none.
    expect(run(hero, { alignment: "N", draw: [0, 4, 9, 13, 18, 22, 27, 31, 40] }))
      .toEqual([opposite === "LG" ? zero : [-1, -1, -1, -1, 0, 0], zero]);
    expect(hero.actions.find(action => action.actName === "Attack +1")!.shown).toBe(Number(opposite === "LG"));
  }
});

// Source: docs/simulator.md, Tracker starting controls, Classic 8.9h / Pathfinder 14.19.
test("tracker starting controls match the recorded native picker and history controls", () => {
  for (const [rule, noIncrement] of [[training, false], [harrowing, true]] as const) {
    const parent = parseXml(compile(rule)).all("thing")[0]!;
    expect(parent.attr("uniqueness")).toBe("useronce");
    expect(parent.one("fieldval", { field: "pIsOn" }).attr("value")).toBe("1");
    expect(parent.all("fieldval").find(f => f.attr("field") === "pAdjust")?.attr("value") ?? "0").toBe("0");
    expect(parent.all("tag").some(t => t.attr("group") === "Helper" && t.attr("tag") === "NoIncr")).toBe(noIncrement);
  }
});

// Sources: docs/trackers.md and docs/dsl.md, tracker policy contract.
test("release payment charges two and leaves an unusable odd remainder", () => {
  const award = { target: checks.will, effect: luck(2).consumable() };
  const { fresh, run } = pools(spellAdjustment({ ...base, endWhen: "allConsumed",
    layout: effectPools("Odd", { policy: { cost: 2 } }), onAdd: Array(5).fill(award) }));
  const hero = fresh(), action = hero.actions[0]!;
  run(hero);
  for (const remaining of [3, 1]) {
    action.abilActive = 1;
    expect(run(hero)[1][4]).toBe(2);
    action.abilActive = 0;
    expect(run(hero)[1]).toEqual(zero);
    expect(action.livename).toContain(`(${remaining}/5)`);
    expect(String(hero.root.livename).includes("Ended")).toBe(remaining === 1);
  }
  action.abilActive = 1;
  expect(run(hero)[1]).toEqual(zero);
  expect(action.abilActive).toBe(0);
});

test("independent uses release or pause together according to policy", () => {
  for (const disabled of ["pause", "release"] as const) {
    const tracker = pools(spellAdjustment({ ...base,
      layout: effectPools("Two", { policy: { disabled, concurrency: "independent" } }),
      onAdd: [checks.will, checks.reflex].map(target => ({ target, effect: luck(2).consumable() })),
    }));
    const hero = tracker.fresh();
    tracker.run(hero);
    for (const action of hero.actions) action.abilActive = 1;
    expect(tracker.run(hero)[1]).toEqual([0, 2, 0, 0, 2, 0]);
    hero.root.pIsOn = 0;
    expect(tracker.run(hero)).toEqual([zero, zero]);
    hero.root.pIsOn = 1;
    expect(tracker.run(hero)[1]).toEqual(disabled === "pause" ? [0, 2, 0, 0, 2, 0] : zero);
    if (disabled === "pause") expect(hero.actions.every(a => String(a.livename).includes("(1/1)"))).toBe(true);
  }
});

test("the last prepaid use keeps its penalty until release even across a pause", () => {
  const tracker = pools(spellAdjustment({ ...base, endWhen: "allConsumed",
    layout: effectPools("Last", { policy: { spendOn: "activate" } }),
    onAdd: [{ target: checks.will, effect: luck(2).consumable() }, { target: checks.attack, effect: penalty(1).persistent() }],
  }), { prepaid: true });
  const hero = tracker.fresh();
  tracker.run(hero);
  hero.actions[0]!.abilActive = 1;
  expect(tracker.run(hero)).toEqual([[-1, 0, 0, 0, 0, 0], [0, 0, 0, 0, 2, 0]]);
  hero.root.pIsOn = 0;
  expect(tracker.run(hero)).toEqual([zero, zero]);
  hero.root.pIsOn = 1;
  expect(tracker.run(hero)).toEqual([[-1, 0, 0, 0, 0, 0], [0, 0, 0, 0, 2, 0]]);
  expect(hero.root.livename).not.toContain("Ended");
  hero.actions[0]!.abilActive = 0;
  expect(tracker.run(hero)).toEqual([zero, zero]);
  expect(hero.root.livename).toContain("Ended");
});

test("lasting-only titles count penalties and mixed effects", () => {
  const minus = { target: checks.attack, effect: penalty(2).persistent() };
  const plus = { target: checks.will, effect: luck(2).persistent() };
  for (const [onAdd, title] of [[[minus], "1 penalty"], [[minus, minus], "2 penalties"], [[plus], "1 effect"], [[minus, plus], "2 effects"]] as const) {
    const tracker = pools(spellAdjustment({ ...base, layout: effectPools("Title"), onAdd }));
    const hero = tracker.fresh();
    tracker.run(hero);
    expect(hero.root.livename).toContain(title);
  }
});

test("reset hook runs after a redraw and never on the first draw or reload", () => {
  const tracker = pools(spellAdjustment({ ...base,
    layout: effectPools("Reset", { reroll: true, onReset: [program.debug("reset")] }),
    onAdd: draw([checks.will, checks.reflex], 1, { replacement: false }).map(target => ({ target, effect: luck(2).consumable() })),
  }));
  const hero = tracker.fresh(), trace: string[] = [];
  tracker.run(hero, { random: () => 0, trace });
  tracker.run(hero, { loading: true, trace });
  expect(trace).toEqual([]);
  tracker.press(hero, "Reroll");
  tracker.run(hero, { random: () => 1, trace });
  tracker.run(hero, { loading: true, trace });
  expect(trace).toEqual(["reset"]);
});

test("editor captions show additive totals and the highest-only amount", () => {
  const tracker = pools(spellAdjustment({ ...base, layout: effectPools("Sum"),
    onAdd: [penalty(2), penalty(2), luck(2), luck(2)].map(effect => ({ target: checks.will, effect: effect.persistent() })),
  }));
  const hero = tracker.fresh();
  expect(tracker.run(hero)).toEqual([[0, 0, 0, 0, -4, 0], [0, 0, 0, 0, 2, 0]]);
  expect(Object.values(hero.labels).some(label => /Will.*-4/.test(label))).toBe(true);
  expect(Object.values(hero.labels).some(label => /Will.*\+2/.test(label))).toBe(true);
});

// Source: docs/dsl.md, tracker title, instructions and selector hints are authored player text.
test("custom tracker title instructions and choice hint reach the player", () => {
  const rule = spellAdjustment({ ...base,
    layout: effectPools("Text", { title: "Custom camp", instructions: "Choose the sentry." }),
    onAdd: [{ target: checks.will, effect: select([{ tags: [], input: "SUN", effect: luck(2).consumable() }],
      "Check the sun", { missing: "Choose a sky", choice: "Sky choice" }) }],
  });
  const doc = parseXml(compile(rule));
  expect(doc.all("thing")[0]!.attr("description")).toContain("Choose the sentry.");
  expect(doc.all("panel")[0]!.attr("name")).toBe("Custom camp");
  const tracker = pools(rule), hero = tracker.fresh();
  tracker.run(hero);
  expect(hero.labels.selection).toContain("Sky choice");

});

// Source: docs/trackers.md, no-use draws stay ongoing, spent final uses end lasting rows.
test("row trackers label ongoing lasting results and ended history", () => {
  const lasting = { target: checks.attack, effect: penalty(2).persistent() };
  const once = { target: checks.will, effect: luck(1).consumable() };
  const tracker = rows(parseXml(compile(spellAdjustment({ ...base, endWhen: "allConsumed",
    onAdd: draw([lasting, once], 2, { replacement: true }).map(row => row),
  }))).all("thing"));
  const ongoing = tracker.fresh();
  expect(tracker.run(ongoing, { random: () => 0 })[0][0]).toBe(-4);
  expect(ongoing[0]!.livename).toContain("Ongoing");
  expect(ongoing.slice(1).every(row => String(row.livename).includes("ONGOING"))).toBe(true);
  const mixed = tracker.fresh();
  let next = 0;
  tracker.run(mixed, { random: () => next++ });
  mixed[2]!.pIsOn = 1;
  tracker.run(mixed);
  mixed[2]!.pIsOn = 0;
  expect(tracker.run(mixed)).toEqual([zero, zero]);
  mixed[0]!.pAdjust = 1;
  expect(tracker.run(mixed)).toEqual([zero, zero]);
  expect(mixed[1]!.livename).toContain("ENDED");
});

// Source: docs/simulator.md, malformed pool save trials and the stricter saved-state contract.
test("semantic damage preserves saves and locks effects editing and redraw", () => {
  const tracker = pools(harrowing);
  const valid = "P1201011001001000011ARRRRRRRRRRR100000000000";
  const damaged = [valid.slice(0, 2) + "3" + valid.slice(3),
    valid.slice(0, 32) + "9" + valid.slice(33),
    valid.slice(0, 22) + "A" + valid.slice(23)];
  for (const saved of damaged) {
    for (const loading of [false, true]) {
      const hero = tracker.fresh();
      hero.root.Notes = saved;
      expect(tracker.run(hero, { loading }), saved).toEqual([zero, zero]);
      expect(hero.root.livename).toContain("Check saved data");
      expect(hero.actions.every(a => !a.shown)).toBe(true);
      expect(hero.ui.reroll_visible).toBe(0);
      tracker.field(hero,"Attack +1","max",0);
      tracker.field(hero,"Attack +1","used",0);
      tracker.run(hero);
      expect(hero.root.Notes).toBe(saved);
      tracker.trigger(hero,"Reroll");
      hero.root.pMode = 1;
      tracker.run(hero, { random: () => { throw Error("rerolled invalid data"); } });
      expect(hero.root.Notes).toBe(saved);
      for (const pIsOn of [0, 1]) {
        hero.root.pIsOn = pIsOn;
        expect(tracker.run(hero)).toEqual([zero, zero]);
        expect(hero.root.Notes).toBe(saved);
      }
    }
  }
});

// Source: docs/trackers.md, valid partial allocations remain editable;
// docs/simulator.md, grant totals are capped and existing spending is preserved.
test("manual pool edits preserve spending and cannot overfill the allocation", () => {
  const tracker = pools(harrowing), hero = tracker.fresh();
  tracker.run(hero, { alignment: null });
  tracker.field(hero,"Attack +1","max",-1);
  tracker.run(hero, { alignment: null });
  expect(tracker.field(hero,"Attack +1","max")).toBe(0);
  tracker.field(hero,"Attack +1","max",9);
  tracker.run(hero, { alignment: null });
  const full = hero.root.Notes;
  tracker.field(hero,"Attack +2","max",1);
  tracker.run(hero, { alignment: null });
  expect(hero.labels.hint).toBeUndefined();
  expect(hero.root.Notes).toBe(full);

  hero.actions[0]!.abilActive = 1;
  tracker.run(hero, { alignment: null });
  hero.actions[0]!.abilActive = 0;
  tracker.run(hero, { alignment: null });
  tracker.field(hero,"Attack +1","max",0);
  tracker.run(hero, { alignment: null });
  expect(tracker.field(hero,"Attack +1","max")).toBe(9);
  expect(tracker.field(hero,"Attack +1","used")).toBe(1);
  tracker.field(hero,"Attack +1","max",1);
  tracker.run(hero, { alignment: null });
  expect(hero.labels.summary).toBe("1 / 9 assigned");
  tracker.field(hero,"Attack +2","max",8);
  tracker.run(hero, { alignment: null });
  expect(hero.labels.summary).toBe("9 / 9 assigned");
  expect(tracker.run(hero, { alignment: null })).toEqual([zero, zero]);
  expect(hero.actions[1]!.livename).toContain("(8/8)");
});
