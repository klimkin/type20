import effects from "../diagnostics/companion-effects";
import { add, adjustment, catalog, checks, damageBonus, enhancement, feat } from "type20/pf1";
import edge from "../diagnostics/companion-weapon";
import * as fc from "fast-check";
import { property } from "./property";
import foretell from "../rules/foretell";
import { expect, test } from "bun:test";
import { compile } from "type20/herolab";
import { buildCatalog, buildRulesPackage } from "type20/simulator/build";
import { createSimulator, type Build, type Caster } from "type20/simulator";
import { coreProgression, coreSpells } from "type20/simulator/core";
import trials from "../diagnostics/bonus-totals";
import { pathfinder } from "../test/simulation/pathfinder";

// Core Rulebook, Stacking. Compare the three enhancement sources from
// docs/simulator-calibration.md and an independent untyped bonus.
const blades = createSimulator(buildCatalog("weapon-stacking", edge, Array.from({ length: 5 }, (_,index) =>
  adjustment({ id: "pAim" + index, name: "Aim " + index, effects: [
    add(checks.attack,enhancement(index + 1)), add(damageBonus,enhancement(5 - index)), add(checks.attack,1),
  ] }))));
property("C2 a weapon uses the strongest enhancement for each roll in either rule order",
  fc.record({ item: fc.integer({ min: 0, max: 5 }), index: fc.integer({ min: 0, max: 4 }), active: fc.boolean() }),
  ({ item, index, active }) => {
    const character = { bab: 7, scores: { aSTR: 18, aDEX: 10 },
      weapons: { wSword: { attack: 0, damage: 0, attackAbility: null, damageAbility: null } } };
    const equipment = { size: "medium", items: [{ id: "wSword", instance: "blade", location: "equipped", weight: 4,
      weapon: { dice: 1, sides: 8, critical: 2, grip: "one", proficient: true, enhancement: item } }] } as const;
    const entries = [{ id: "pT20Edge", fields: { pIsOn: Number(active) } }, { id: "pAim" + index }];
    const hit = { weapon: "blade", mode: "single" } as const;
    const result = blades.attack({ character, equipment, entries }, hit);
    expect(result.available).toBe(true);
    expect(result.rows[0]).toMatchObject({ attack: 12 + Math.max(item, active ? 2 : 0, index + 1),
      bonus: 4 + Math.max(item, active ? 2 : 0, 5 - index) });
    expect(blades.attack({ character, equipment, entries: [...entries].reverse() }, hit)).toEqual(result);
  });

// Core Wizard, Spellbooks and Magic, Caster Level. Protection from Evil
// lasts one minute (10 ticks) per caster level. Intelligence 18 adds +4
// to concentration. Warrior levels advance none of these wizard features.
test("saved preparation follows wizard progression while an existing ward keeps its duration", () => {
  const api = createSimulator(buildRulesPackage({revision:"history",progression:coreProgression,spells:coreSpells}));
  const build = (wizard:number, warrior:number):Build => ({
    speed:30,concentration:0,scores:{aSTR:10,aDEX:10,aCON:10,aINT:18,aWIS:10,aCHA:10},
    levels:Array.from({length:wizard+warrior},(_,i) => i < wizard ? {class:"Wizard",roll:4} : {class:"Warrior",roll:5}),
  });
  const original = {entries:[],build:build(3,0)};
  const ward = {id:"ward",spell:"protectionFromEvil",slots:["1:1"]};
  const cast = {via:{kind:"prepared",id:ward.id},targets:["pc"]} as const;
  const book = {id:"book",pages:100,accessible:true,spells:[ward.spell]};
  // An explicit 3 must survive even though it equals the initial class level.
  for (const override of [undefined,3,6]) {
    const wizard:Caster = {id:"w",class:"Wizard",preparations:[],books:[book],
      ...(override !== undefined && {casterLevel:override})};
    const learned = api.spells(original,wizard).learn("book",{3:["scorchingRay","obscuringMist"]}).proposed!;
    const study = api.spells(original,learned).prepare([ward],{mode:"daily",minutes:60,quiet:true,recent:[],
      rest:{minutes:480,uninterrupted:480,interruptions:0}});
    const saved:Caster = JSON.parse(JSON.stringify(study.proposed));
    // The earlier ward came from a different copy. Only the new preparation is on hand.
    const prior = {...ward,id:"prior",slots:["1:2"]};
    const active = api.spells(original,{...saved,preparations:[prior]}).cast({
      via:{kind:"prepared",id:prior.id},targets:["pc"],instance:"active"});
    expect(active.available).toBe(true);
    const request = {...original,casters:[saved],timeline:{target:"pc",effects:active.effects}};
    for (let level=1; level<=20; level++) for (let other=0; other<=20-level; other++) {
      const {next,conflicts} = api.preview(request,build(level,other));
      const fresh = api.spells(next,next.casters![0]!).cast({...cast,instance:"fresh"});
      const cl = override ?? level;
      expect(fresh).toMatchObject({available:true,casterLevel:cl,resistanceCheck:cl,concentration:cl+4,duration:10*cl});
      expect(next.timeline!.effects[0]!.remaining).toBe(10*(override ?? 3));
      expect(conflicts.some(c => c.field === "learned/3")).toBe(level < 3);
      expect(next.casters![0]!.learned?.[3]).toEqual(["scorchingRay","obscuringMist"]);
      expect(next.casters![0]!.books![0]!.spells).toEqual([ward.spell,"scorchingRay","obscuringMist"]);
    }
  }
},30000);

// rules/foretell.ts keeps the wizard's daily budget separate from each recipient.
test("A3 spending a round does not create an aura on the recipient", () => {
  const budget = catalog({ name: "Budget", records: [feat({ id: "fRounds", name: "Rounds" })] });
  const { evaluate, resolve } = createSimulator(buildCatalog("budget", budget, foretell));
  const request = { character: { scores: { aDEX: 10 }, initiative: 0 }, entries: [{ id: "fRounds" }],
    controls: [{ instance: "fRounds", pool: "daily", cost: 1 }], resources: [{ id: "daily", maximum: 8, spent: 0 }] };
  const proposal = resolve(request, "fRounds");
  expect(proposal.change).toEqual({ instance: "fRounds", pool: "daily", before: 0, after: 1 });
  expect(request.resources[0]!.spent).toBe(0);
  const after = evaluate({ ...request, resources: [{ ...request.resources[0]!, spent: proposal.change!.after }] });
  expect(after.actions[0]!.remaining).toBe(7);
  expect(after.totals.Initiative!.value).toBe(0);
});

// A4 import contract. The original 18 already includes the active armor.
test("A4 never adds an imported effect twice or guesses the result of its expiry", () => {
  const { evaluate } = createSimulator(buildCatalog("import", effects));
  const imported = { ac: { value: 18, includes: ["ward"] } };
  const request = { character: {}, entries: [{ id: "pT20Mage", instance: "ward" }], imported };
  expect(evaluate(request).totals.ac).toEqual({ status: "imported", value: 18, sources: [] });
  for (const entries of [[], [{ ...request.entries[0]!, fields: { pIsOn: 0 } }]]) {
    const result = evaluate({ ...request, entries });
    expect(result.totals.ac).toEqual({ status: "unresolved", lastKnown: 18, sources: [] });
    expect(result.diagnostics.some(d => d.field === "ac" && d.instance === "ward")).toBe(true);
  }
});

// A4 invalid catalog references must not enable the affected action.
test("A4 blocks only bad sources and preserves independent calculations", () => {
  const loop = catalog({ name: "Loop", records: [
    feat({ id: "fLoopA", name: "A", grants: ["fLoopB"] }),
    feat({ id: "fLoopB", name: "B", grants: ["fLoopA"] }),
  ] });
  const { evaluate, resolve } = createSimulator(buildCatalog("invalid", loop, effects));
  const entries = ["fLoopA", "missing", "pT20Mage"].map(id => ({ id }));
  const request = { character: { scores: { aDEX: 10 } }, entries,
    controls: entries.map(({ id }) => ({ instance: id, pool: "shared", cost: 1 })),
    resources: [{ id: "shared", maximum: 1, spent: 0 }] };
  const result = evaluate(request);
  expect(result.diagnostics.find(d => d.field === "grants")?.message).toContain("fLoopA → fLoopB → fLoopA");
  expect(result.diagnostics.find(d => d.field === "definition")?.id).toBe("missing");
  expect(result.totals.ac!.value).toBe(14);
  expect(result.totals.ac!.omittedRules).toEqual(["missing"]);
  const imported = {ac:{value:14,includes:["pT20Mage"]}};
  expect(evaluate({...request,imported}).totals.ac).toMatchObject({status:"imported",omittedRules:["missing"]});
  expect(result.context.missing).toContain("rule definition");
  for (const id of ["missing", "fLoopA"]) expect(resolve(request, id).change).toBeUndefined();
  expect(resolve(request, "pT20Mage").change?.after).toBe(1);
});

const replay = createSimulator(buildCatalog("repeat", effects, foretell));
property("A3 independent effects survive reordering and JSON replay",
  fc.record({ speed: fc.integer({ min: 1, max: 20 }), dex: fc.integer({ min: 1, max: 30 }),
    mask: fc.integer({ min: 0, max: 7 }) }), ({ speed, dex, mask }) => {
    const character = { scores: { aDEX: dex }, speed: speed * 5, saves: { svRef: 0 }, initiative: 0 };
    const entries = ["pT20Mage", "pT20Slow", "pT20FtlA"].filter((_, i) => mask & (1 << i)).map(id => ({ id }));
    const before = replay.evaluate({ character, entries });
    const after = replay.evaluate(JSON.parse(JSON.stringify({ character, entries: [...entries].reverse() })));
    expect(after.totals).toEqual(before.totals);
    // Slow's text rounds half speed down to the next five feet.
    expect(after.totals.speed!.value).toBe((mask & 2 ? Math.floor(speed / 2) : speed) * 5);
  });

test("A1 both entry points replay docs/bonus-verification.md, Skill and save reads", () => {
  const run = pathfinder(compile(trials));
  const catalog = buildCatalog("observed", trials);
  const { evaluate } = createSimulator(catalog);
  const character = { skills: { skStealth: { base: 0 } }, saves: { svWill: 0, svFort: 0, svRef: 0 },
    scores: { aWIS: 10, aCON: 10, aDEX: 10 }, speed: 30, initiative: 0, concentration: 0 };
  const rows = [[2,2,2,2], [9,9,11,11], [9,14,11,15], [9,14,11,13]];
  for (const [i, expected] of rows.entries()) {
    const entries = trials.slice(0, i + 1).map(({ id }) => ({ id }));
    const request = { character, entries };
    const before = JSON.stringify({ catalog, request });
    const result = evaluate(request);
    expect(result.diagnostics).toEqual([]);
    const { fields, totals } = result;
    expect([fields.skStealth, totals.skStealth!.value, fields.svWill, totals.svWill!.value]).toEqual(expected);
    const legacy = run(character, ...entries);
    expect([legacy.hero.sheet.skStealth, legacy.totals.skStealth, legacy.hero.sheet.svWill, legacy.totals.svWill]).toEqual(expected);
    expect(evaluate(request)).toEqual(JSON.parse(JSON.stringify(result)));
    expect(JSON.stringify({ catalog, request })).toBe(before);
  }
});

// docs/simulator-calibration.md, A3. Each row is an independent observation.
// Columns are AC, touch, flat-footed, speed, attack, Reflex, initiative and concentration.
test("A3 native spell adjustments and Type20 Foretell on the unsaved druid", () => {
  const { evaluate } = createSimulator(buildCatalog("druid", effects, foretell));
  const character = {
    scores: { aDEX: 10, aWIS: 10, aCON: 10 }, speed: 30, initiative: 0, concentration: 1,
    saves: { svRef: 0, svFort: 2, svWill: 2 }, level: 1, bab: 0,
  };
  const rows = [
    [10,10,10,30,0,0,0,1], [14,10,14,30,0,0,0,1],
    [9,9,9,15,-1,-1,0,1], [13,9,13,15,-1,-1,0,1],
    [10,10,10,30,2,2,2,1], [14,10,14,30,2,2,2,1],
    [9,9,9,15,1,1,2,1], [13,9,13,15,1,1,2,1],
  ];
  for (const [mask, expected] of rows.entries()) {
    const entries = ["pT20Mage", "pT20Slow", "pT20FtlA"].map((id, i) =>
      ({ id, fields: { pIsOn: (mask >> i) & 1 } }));
    const { diagnostics, totals } = evaluate({ character, entries });
    expect(diagnostics).toEqual([]);
    expect(["ac","touch","flatFooted","speed","Attack","svRef","Initiative","concentration"]
      .map(id => totals[id]!.value)).toEqual(expected);
  }
  expect(evaluate({ character, entries: [] }).totals.ac!.value).toBe(10);
});

// Core Rulebook, Combat, Critical Hits, and Rogue, Sneak Attack. Rolls are supplied by the caller.
property("C2 each hit owns its critical multiplier and its separate precision dice",
  fc.array(fc.record({ hit:fc.boolean(),critical:fc.boolean(),precisionEligible:fc.boolean() }),
    { minLength:2,maxLength:2 }), outcomes => {
    const character = { bab:7,scores:{ aSTR:18,aDEX:10 },sneakAttack:2 };
    const equipment = { size:"medium",items:[{ id:"wLongsword",instance:"sword",weight:4,location:"equipped",
      weapon:{ grip:"one",critical:2,dice:1,sides:8,proficient:true } }] } as const;
    const result = blades.attack({ character,equipment,entries:[] },{ weapon:"sword",mode:"full",outcomes });
    expect(result.available).toBe(true);
    expect(result.hits.length).toBe(outcomes.filter(o => o.hit).length);
    expect(result.rows.map(row => [row.dice,row.bonus,row.precisionDice])).toEqual(outcomes.map(o =>
      !o.hit ? [0,0,0] : [o.critical ? 2 : 1,o.critical ? 8 : 4,o.precisionEligible ? 2 : 0]));
  });
