import { expect, test } from "bun:test";
import { abilityScore, add, adjustment, atLeast, catalog, checks, enhancement, feat, prerequisite, when } from "type20/pf1";
import { createSimulator, type Build, type Caster, type Request } from "type20/simulator";
import { coreProgression, coreSpells, corePools } from "type20/simulator/core";
import { buildRulesPackage } from "type20/simulator/build";

const mind = adjustment({ id:"pMind",name:"Mind",effects:[add(abilityScore("INT"),enhancement(4))] });
const aim = feat({ id:"fAim",name:"Aim",requirements:[prerequisite("INT 13",atLeast(abilityScore("INT"),13))],
  effects:[add(checks.will,1)] });
const drill = adjustment({ id:"pDrill", name:"Drill",effects:[
  when(atLeast(abilityScore("STR"),12),add(checks.will,enhancement(2))),add(checks.reflex,1),
] });
const progression = { ...coreProgression,featureRules:{ bravery:"pDrill" } };
const api = createSimulator(buildRulesPackage({ revision:"day",progression,spells:coreSpells,pools:corePools },
  mind,drill,catalog({ name:"Training",records:[aim] })));
const scores = { aINT:10,aSTR:12,aDEX:10,aCON:10,aCHA:10,aWIS:10 };
const build: Build = { scores,speed:30,levels:[{ class:"Fighter",choices:{feat:["fAim"]} },{class:"Wizard",roll:4}] };
const mage: Caster = { id:"arcane",class:"Wizard",preparations:[{ id:"eye",spell:"arcaneEye",slots:["4:school"] }],
  school:"foresight",opposition:["evocation","illusion"], books:[{id:"one",pages:100,accessible:true,spells:["arcaneEye"]}] };
const wizard: Build = { ...build,scores:{ ...scores,aINT:16 },levels:Array.from({length:8},(_,i) =>
  ({class:"Wizard",roll:4,...(!i && { choices:{school:["foresight"]} })})) };

// Core Rulebook, Permanent Bonuses to Intelligence, and Aim's own prerequisite.
test("lasting ability changes affect rank budgets and prerequisites at the chosen level only", () => {
  for (const start of [0,1,2]) {
    const request = { build,entries:[{ id:"pMind",...(start && { permanentFromLevel:start }) }] };
    const result = api.evaluate(request);
    expect(result.abilities.aINT).toMatchObject({ base:10,lasting:start ? 14 : 10,score:14 });
    expect(result.advancement!.ranks).toBe(start ? 8 : 4);
    expect(result.advancement!.issues.length).toBe(start === 1 ? 0 : 1);
    expect(api.spells(request,{ ...mage,school:"universalist" }).daily[1]).toBe(start ? 2 : 1);
  }
});

// Drill's text above. Only the first write depends on Strength.
test("an automatic rule records false and true guards without attaching unrelated tests", () => {
  const run = (aSTR:number) => api.evaluate({ build:{...build,scores:{ ...scores,aSTR },
    levels:[{class:"Fighter"},{class:"Fighter",roll:4}] },entries:[] });
  expect(run(10).conditions.some(c => c.instance === "feature/bravery" && c.kind === "branch" && !c.result)).toBe(true);
  const on = run(12);
  expect(on.totals.svWill!.sources[0]!.conditions?.some(c => c.kind === "branch" && c.result)).toBe(true);
  expect(on.totals.svRef!.sources[0]!.conditions?.some(c => c.kind === "branch")).toBe(false);
  const off = api.evaluate({ build, entries:[{id:"pMind",fields:{pIsOn:0}}] });
  expect(off.conditions.some(c => c.kind === "stop" && c.result)).toBe(true);
});

// Advanced Player's Guide, Foresight is a Divination subschool. Foretell rounds equal wizard level.
test("specialty slots, scaled uses and spending survive previews without resetting the day", () => {
  const pc: Request = { build:wizard,entries:[],casters:[mage],spent:{foretell:5} };
  const before = JSON.stringify(pc);
  expect(api.spells(pc,mage).preparationIssues).toEqual([]);
  expect(api.spells(pc,{...mage,opposition:["divination","illusion"]}).preparationIssues).toHaveLength(1);
  expect(api.resolve(pc,"feature/foretell").change).toMatchObject({ before:5,after:6 });
  expect(api.evaluate(pc).resources).toContainEqual({ id:"prescience",maximum:6,spent:0,recovery:"rest" });
  const changed = api.preview(pc,{ ...wizard,levels:wizard.levels.slice(0,5) });
  expect(changed.conflicts.some(x => x.field === "eye")).toBe(true);
  expect(changed.conflicts.some(x => x.field === "pool")).toBe(true);
  expect(changed.casters[0]!.after.length).toBeLessThan(changed.casters[0]!.before.length);
  expect(changed.next.spent).toEqual({ foretell:5 });
  expect(JSON.stringify(pc)).toBe(before);
});

// Core Rulebook, Combat, Natural Healing and Healing Nonlethal Damage. A day is an explicit caller decision.
test("a night combines healing with expiry and pool refresh while retaining preparations", () => {
  const request: Request = { build:wizard,entries:[],casters:[{...mage,bondSpent:true}],
    health:{ hp:14,maximum:34,constitution:10,nonlethal:4 },spent:{foretell:7},
    timeline:{target:"pc",effects:[{id:"ward",instance:"one",targets:["pc"],remaining:20}]} };
  const night = api.rest(request,{newDay:true});
  expect(night).toMatchObject({ healed:8, nonlethal:4,ticks:4800,expired:["one"] });
  expect(night.next!.health!.hp).toBe(22);
  expect(night.next!.casters![0]).toMatchObject({ bondSpent:false,preparations:mage.preparations });
  expect(night.next!.spent).toEqual({ foretell:0 });
  expect(api.rest(request,{ hours:24 }).healed).toBe(16);
  expect(api.rest(request,{ interrupted:true })).toMatchObject({ healed:0,changes:[] });
  expect(request.health!.hp).toBe(14);
});
