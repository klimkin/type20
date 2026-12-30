import { expect, test } from "bun:test";
import * as fc from "fast-check";
import { property } from "./property";
import { applyEffects, createSimulator, damage, elapse, guidance, type Effect, type Request } from "type20/simulator";
import { buildRulesPackage } from "type20/simulator/build";
import { coreSpells } from "type20/simulator/core";
import probes, { slow } from "../diagnostics/companion-effects";

const spells = { ...coreSpells, slow: { ...coreSpells.slow!, rule: slow.id } };
const rules = buildRulesPackage({ revision: "timing", spells }, probes);
const engine = createSimulator(rules);
const request: Request = {
  character: { scores: { aDEX: 10, aSTR: 14, aINT: 16 }, bab: 7, classes: { Wizard: 5 }, speed: 30 },
  entries: [], equipment: { size: "medium", items: [{ instance: "axe", id: "axe", weight: 5, location: "equipped",
    weapon: { dice: 1, sides: 8, grip: "one", proficient: true, critical: 3 } }] },
};

// Core Rulebook, Slow and Staggered. Target choices reflect the caller's saving throw outcome.
test("E1 Slow gates a full attack and leaves one move or standard action", () => {
  const mage = engine.spells(request, { class: "Wizard", id: "mage",
    preparations: [{ id: "delay", slots: ["3:1"], spell: "slow" }] });
  const proposal = mage.cast({ instance: "slow-1", via: { kind: "prepared", id: "delay" }, targets: ["fighter"] });
  const timeline = { target: "fighter", effects: proposal.effects };
  const slowed = { ...request, timeline };
  const before = JSON.stringify(slowed);
  const actions = engine.evaluate(slowed).turn!;
  expect(actions.filter(a => a.available).map(a => a.action)).toEqual(["standard","move","swift"]);
  expect(actions.find(a => a.action === "fullAttack")!.reasons[0]).toContain("slow-1");
  expect(guidance(timeline,"fighter",{ move: true }).find(a => a.action === "standard")!.available).toBe(false);
  expect(engine.evaluate(slowed).totals.speed!.value).toBe(15);
  const strike = { weapon: "axe", mode: "full" } as const;
  expect(engine.attack(slowed,strike).available).toBe(false);
  const after = { ...request, timeline: { ...elapse(timeline,5), target: "fighter" } };
  expect(engine.attack(after,strike).rows.map(row => row.attack)).toEqual([9,4]);
  expect(engine.evaluate(after).totals.speed!.value).toBe(30);
  expect(JSON.stringify(slowed)).toBe(before);
});

// The replay contract keeps stable application IDs across round trips,
// simultaneous expiration, releasing concentration and identical spell names.
property("E2 permutations preserve explanations, remaining uses, targets and expiry",
  fc.integer({ min: 1, max: 1000 }), ticks => {
    const effects: Effect[] = [
      { instance: "west", id: "armor", rule: "pT20Mage", targets: ["pc"], remaining: ticks },
      { instance: "east", id: "armor", rule: "pT20Mage", targets: ["npc"], remaining: ticks + 1 },
      { instance: "shield", id: "guard", rule: "pT20Shld", targets: ["pc"], remaining: ticks },
      { instance: "focus", id: "watch", targets: ["pc"], concentration: "mage" },
    ];
    const input = { ...request, timeline: { target: "pc", effects },
      resources: [{ id: "day", maximum: 5, spent: 3 }], controls: [{ instance: "west", pool: "day", cost: 1 }] };
    const reversed = JSON.parse(JSON.stringify({ ...input, timeline: { target: "pc", effects: [...effects].reverse() } }));
    const original = engine.evaluate(input);
    const replay = createSimulator(JSON.parse(JSON.stringify(rules))).evaluate(reversed);
    expect(replay.totals).toEqual(original.totals);
    expect(replay.actions).toEqual(original.actions);
    expect(replay.actions[0]!.remaining).toBe(2);
    expect(replay.totals.ac!.value).toBe(16);
    const result = elapse(reversed.timeline,ticks,["mage"]);
    expect(result).toEqual(elapse(input.timeline,ticks,["mage"]));
    expect(result.expired).toEqual(["focus","shield","west"]);
    expect(result.effects).toEqual([{ ...effects[1]!, remaining: 1 }]);
  });

// The same ten-minute casting must complete exactly once with any partition of time.
property("D7 elapsed intervals compose across the completion boundary",
  fc.tuple(fc.integer({ min: 0, max: 200 }),fc.integer({ min: 0, max: 200 })), ([a,b]) => {
    const start = { effects: [], pending: { actor: "pc", instance: "cast", remaining: 100,
      costs: [{ source: "wiz", kind: "bond" as const, id: "bond" }],
      effects: [{ instance: "eye", id: "eye", targets: ["pc"], remaining: 80 }] } };
    const direct = elapse(start,a+b);
    const first = elapse(start,a);
    const last = elapse(first,b);
    expect([...first.costs,...last.costs]).toEqual(direct.costs);
    expect(last.effects).toEqual(direct.effects);
    expect(last.pending).toEqual(direct.pending);
  });

// Core Rulebook, Carrying Capacity table (light, medium, heavy maxima).
const thresholds = [
  [9,30,60,90], [10,33,66,100], [11,38,76,115], [16,76,153,230],
  [18,100,200,300], [20,133,266,400], [21,153,306,460], [29,466,933,1400],
] as const;
property("C1 crossing a printed encumbrance boundary changes the limiting category",
  fc.tuple(fc.constantFrom(...thresholds),fc.integer({ min: 0, max: 2 })), ([row,i]) => {
    const [aSTR,...maxima] = row;
    const names = ["light","medium","heavy","overloaded"];
    for (const more of [0,1]) {
      const equipment = { size: "medium" as const, items: [
        { id: "weight", instance: "bag", location: "stowed" as const, weight: maxima[i]! + more },
      ] };
      const { gear } = engine.evaluate({ character: { scores: { aSTR, aDEX: 18 }, speed: 30 }, equipment, entries: [] });
      expect(gear!.load).toBe(names[i + more]!);
      expect(gear!.capacity).toBe(maxima[2]);
    }
  });

// Protection from Energy absorbs before resistance. Core Rulebook,
// Temporary Hit Points. Every point must go to exactly one destination.
property("C4 layered defenses conserve incoming damage in either effect order",
  fc.record({ ward: fc.integer({ min: 1, max: 120 }), hit: fc.integer({ min: 0, max: 200 }),
    resistance: fc.integer({ min: 1, max: 30 }), temporary: fc.integer({ min: 0, max: 40 }) }), values => {
    const { ward, hit, resistance, temporary } = values;
    const health = { hp: 40, maximum: 40, constitution: 12, temporary };
    const effects = [
      { instance: "ward", kind: "protection", remaining: ward, energy: "fire" },
      { instance: "resist", kind: "resistance", amount: resistance, energy: "fire" },
    ] as const;
    const injury = { amount: hit, energy: "fire" };
    const proposal = damage(health,effects,injury);
    expect(proposal.health.hp).toBe(40 - Math.max(0,hit - ward - resistance - temporary));
    expect(proposal.absorbed.reduce((sum,part) => sum + part.amount,0) + 40 - proposal.health.hp).toBe(hit);
    expect(damage(health,[...effects].reverse(),injury).health).toEqual(proposal.health);
    expect(proposal.expired).toEqual(hit >= ward ? ["ward"] : []);
  });

// Core Rulebook, size modifiers, armor class, and combat maneuvers. The
// special modifier to maneuvers is the opposite of the ordinary size term.
property("C1 every calculated total reconciles its base and applied changes",
  fc.record({ size: fc.constantFrom("small" as const,"medium" as const,"large" as const),
    aDEX: fc.integer({ min: 5, max: 23 }), weight: fc.integer({ min: 0, max: 70 }) }), ({ size, aDEX, weight }) => {
    const result = engine.evaluate({ character: { scores: { aDEX, aSTR: 12 }, speed: 30, bab: 7,
      initiative: 0, saves: { svRef: 2 }, skills: { skAcrobat: { base: 3, ranks: 2, ability: "aDEX" } } },
      equipment: { size, items: [{ id: "armor", instance: "mail", location: "equipped", weight, defense: {
        kind: "medium", bonus: 4, maxDex: 2, checkPenalty: -3, failure: 30, proficient: false,
      } }] }, entries: [{ id: "pT20Mage" },{ id: "pT20Shld" }] });
    for (const total of Object.values(result.totals)) if (total.status === "calculated") {
      const initial = Object.values(total.base!).reduce((sum,n) => sum + n,0);
      expect(total.sources.reduce((sum,s) => sum + s.applied,initial)).toBe(total.value!);
    }
    const sizeAttack = { small: 1, medium: 0, large: -1 }[size];
    expect(result.totals.cmb!.value).toBe(7 + 1 - sizeAttack - 3);
    expect(result.totals.cmd!.value).toBe(10 + 7 + 1 + Math.floor((aDEX - 10) / 2) - sizeAttack);
  });

// Core Rulebook, Casting Time and Combining Magic Effects. Only the
// caster is occupied. The earlier casting keeps aging under the recast.
test("D7 long casts block their actor only, and shorter recasts reveal the earlier effect", () => {
  const pending = { actor: "mage", instance: "new", remaining: 100, costs: [],
    effects: [{ instance: "new", id: "eye", targets: ["mage"], remaining: 10 }] };
  const state = { effects: [{ instance: "old", id: "eye", targets: ["mage","other"], remaining: 500 }], pending };
  expect(guidance(state,"mage").some(a => a.available)).toBe(false);
  expect(engine.attack({ ...request, timeline: { ...state, target: "fighter" } },
    { weapon: "axe", mode: "full" }).available).toBe(true);
  const mid = elapse(state,100);
  expect(mid.effects.find(e => e.instance === "old")!.targets).toEqual(["other"]);
  expect(elapse(mid,10).effects).toEqual([{ ...state.effects[0]!, remaining: 390 }]);
  expect(elapse(state,110).effects).toEqual(elapse(mid,10).effects);
  const layered = applyEffects(mid.effects,[{ instance: "third", id: "eye", targets: ["mage"], remaining: 30 }]);
  expect(elapse({ effects: layered },20).effects.find(e => e.instance === "old")!.targets).toEqual(["other"]);
});
