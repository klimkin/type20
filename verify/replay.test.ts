import { expect, test } from "bun:test";
import * as fc from "fast-check";
import { property } from "./property";
import { createSimulator, elapse, guidance, type Effect, type Request } from "type20/simulator";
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
    const start = { effects: [], pending: { instance: "cast", remaining: 100,
      costs: [{ source: "wiz", kind: "bond" as const, id: "bond" }],
      effects: [{ instance: "eye", id: "eye", targets: ["pc"], remaining: 80 }] } };
    const direct = elapse(start,a+b);
    const first = elapse(start,a);
    const last = elapse(first,b);
    expect([...first.costs,...last.costs]).toEqual(direct.costs);
    expect(last.effects).toEqual(direct.effects);
    expect(last.pending).toEqual(direct.pending);
  });
