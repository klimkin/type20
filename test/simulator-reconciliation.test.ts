import { expect, test } from "bun:test";
import { program as p } from "type20/core";
import { against, choose, hasFeat, hero, insight, pickOf, racialAbility, skillBonus, skillRanks, skills } from "type20/pf1";
import { abilityScore, add, adjustment, atLeast, catalog, checks, enhancement, feat, prerequisite, when } from "type20/pf1";
import { createSimulator, type Build, type Caster, type Request } from "type20/simulator";
import { coreProgression, coreSpells, corePools, corePowers } from "type20/simulator/core";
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

// Permanent Intelligence bonuses, Core Warrior skill ranks and the
// simulator's scores issue contract. Mind raises Int 10 to 14.
test("invalid permanent sources flag affected levels until corrected and replayed", () => {
  const valid = {id:"pMind",permanentFromLevel:1};
  const levels = Array.from({length:3},() => ({class:"Warrior",roll:4}));
  const run = (instance:string) => api.evaluate({build:{scores,speed:30,levels},entries:[
    valid,{id:"pDrill",instance:"one",permanentFromLevel:2},{id:"fAim",instance,permanentFromLevel:2},
  ]}).advancement!;
  const invalid = run("one");
  expect(invalid.issues.map(i => [i.level,i.field])).toEqual([[2,"scores"],[3,"scores"]]);
  expect(invalid.issues.every(i => i.message.includes("Duplicate instance ID"))).toBe(true);
  // Neither blocked record writes Intelligence. The independent +4
  // remains verified even though the overall replay is incomplete.
  expect(invalid.scoreStatus).toBe("unresolved");
  expect(invalid.history.map(h => h.intelligence)).toEqual([14,14,14]);
  expect(invalid.ranks).toBe(12);
  const fixed = run("two");
  expect(fixed.issues).toEqual([]);
  expect(fixed.history.map(h => h.intelligence)).toEqual([14,14,14]);
  expect(fixed.ranks).toBe(12);
});

// Core Rulebook, Intelligence, Ability Drain and Warrior. With Int 14
// a warrior earns four ranks per level. At Int 10 the budget is two.
test("lost Intelligence reduces open rank choices without deleting prior selections", () => {
  const drain = adjustment({id:"pDrain",name:"Drain",effects:[add(abilityScore("INT"),-4)]});
  const engine = createSimulator(buildRulesPackage({revision:"drain",progression:coreProgression},drain));
  const picks = ["skClimb","skSwim","skRide","skStealth"];
  for (const level of [3,5]) for (const count of [0,2,3,4]) {
    const levels = Array.from({length:level},(_,i) => ({class:"Warrior",roll:4,
      ranks:i + 1 === level ? [] : picks.slice(0,count)}));
    const entries = [{id:"pDrain",permanentFromLevel:level}];
    const result = engine.evaluate({build:{scores:{...scores,aINT:14},speed:30,levels},entries}).advancement!;
    const spent = count * (level - 1);
    expect(result.ranks).toBe(2 * level);
    if (result.ranks === undefined) throw Error("Expected a known rank budget");
    expect(result.issues.filter(i => i.field === "ranks")).toHaveLength(spent > result.ranks ? 1 : 0);
    expect(result.history.at(-1)!.ranks).toBe(Math.max(0,Math.min(2,result.ranks - spent)));
    for (const id of picks.slice(0,count)) expect(result.character.skills![id]!.ranks).toBe(level-1);
    const open = result.outstanding.filter(i => i.field === "ranks");
    expect(open.reduce((sum,i) => sum + i.remaining,0)).toBe(Math.max(0,result.ranks - spent));
    expect(open.every(i => i.remaining > 0)).toBe(true);
    if (!count) expect(open.map(i => i.remaining)).toEqual(Array(level).fill(2));
  }
  const replay = (counts:number[]) => engine.evaluate({entries:[{id:"pDrain",permanentFromLevel:5}],
    build:{scores:{...scores,aINT:14},speed:30,levels:counts.map(n =>
      ({class:"Warrior",roll:4,ranks:picks.slice(0,n)}))}}).advancement!;
  // Five ranks spent, five open. The remaining reduction comes out of
  // the most recent open choice (simulator rank reconciliation contract).
  const mixed = replay([0,0,3,2,0]);
  expect(mixed.outstanding.filter(i => i.field === "ranks").map(i => [i.level,i.remaining]))
    .toEqual([[1,2],[2,1],[5,2]]);
  // Sixteen prior selections consume all capacity through level eight.
  const debt = replay([4,4,4,4,0,0,0,0,0]);
  expect(debt.issues.filter(i => i.field === "ranks").map(i => i.level)).toEqual([5,6,7]);
  expect(debt.outstanding.filter(i => i.field === "ranks")).toEqual([{level:9,field:"ranks",remaining:2}]);
});

// Core Rogue and Warrior ranks, Intelligence minimum, Skilled and favored
// class benefits. Retroactive awards open at the increase (docs/simulator.md).
test("rank losses follow each Hit Die back to the level that awarded the ranks", () => {
  const change = (id:string,amount:number) => adjustment({id,name:id,effects:[add(abilityScore("INT"),amount)]});
  const engine = createSimulator(buildRulesPackage({revision:"awards",progression:coreProgression},
    change("pLoss",-6),change("pDrain",-4),change("pRise",4),change("pUp",2),change("pDown",-2)));
  const warrior = {class:"Warrior",roll:4};
  const open = (levels:Build["levels"],effects:string[],human = false) => {
    const build = {levels,scores,speed:30,...(human && {races:["rHuman"],favored:"Warrior"})};
    const entries = effects.flatMap((id,i) => id ? [{id,instance:"step"+i,permanentFromLevel:i+1}] : []);
    const result = engine.evaluate({build,entries}).advancement!;
    expect(result.issues).toEqual([]);
    return [result.ranks,...result.outstanding.filter(i => i.field === "ranks").map(i => [i.level,i.remaining])];
  };
  expect(open([{class:"Rogue"},warrior,warrior],["","","pLoss"])).toEqual([7,[1,5],[2,1],[3,1]]);
  const favored = {...warrior,benefit:"rank" as const};
  expect(open([favored,favored,favored],["","","pLoss"],true)).toEqual([9,[1,3],[2,3],[3,3]]);
  const spent = {...warrior,ranks:["skClimb","skSwim"]};
  const fourth = {...warrior,increase:"aSTR" as const};
  expect(open([spent,spent,spent,fourth,warrior],["","","pRise","","pDrain"])).toEqual([10,[4,2],[5,2]]);
  const levels = [warrior,warrior,warrior,fourth];
  // One loss reverses both increases for the first Hit Die.
  expect(open(levels,["","pUp","pUp","pDrain"])).toEqual([8,[1,2],[2,2],[3,2],[4,2]]);
  expect(open([...levels,warrior],["","pUp","pUp","","pDrain"])).toEqual([10,[1,2],[2,2],[3,2],[4,2],[5,2]]);
  expect(open(levels,["","pUp","pUp","pDown"])).toEqual([12,[1,2],[2,4],[3,3],[4,3]]);
  expect(open([...levels,warrior],["","pUp","pUp","pDown","pDown"])).toEqual([10,[1,2],[2,2],[3,2],[4,2],[5,2]]);
});

// Simulator contract. Only dated sources affect lasting scores, while
// all active instances must have unique IDs on the sheet.
test("preview preserves independent bonuses and detects blocked lasting scores", () => {
  for (const level of [3,5]) {
    const levels = Array.from({length:level},() => ({class:"Warrior",roll:4}));
    const entries = [{id:"pMind",permanentFromLevel:1},{id:"pDrill",instance:"one",permanentFromLevel:level},
      {id:"fAim",instance:"one",permanentFromLevel:level}];
    const result = api.evaluate({build:{scores,speed:30,levels},entries}).advancement!;
    expect(result.issues.map(i => [i.level,i.field])).toEqual([[level,"scores"]]);
    expect(result.history.at(-1)!.ranks).toBe(4);
    expect(result.ranks).toBe(4 * level);
  }
  for (const learned of [true,false]) {
    const levels = [{class:"Warrior",...(learned && {choices:{feat:["fAim"]}})},{class:"Warrior",roll:4}];
    const build = {scores:{...scores,aINT:14},speed:30,levels};
    const entries = [{id:"pMind",permanentFromLevel:2,instance:"fAim"},...learned ? [] : [{id:"fAim"}]];
    const preview = api.preview({build,entries},build);
    expect(preview.issues).toMatchObject([{level:2,field:"scores"}]);
    expect(preview.proposed.advancement!.permanentScores.aINT).toBeUndefined();
    expect(preview.proposed.advancement!.ranks).toBeUndefined();
    expect(preview.proposed.scores.aINT).toBeUndefined();
    expect(preview.conflicts.some(c => c.id === "fAim" && c.message === "Duplicate instance ID")).toBe(true);
  }
});

// The simulator's unknown-information contract. Aim needs INT 13 and
// Read uses the same threshold. Neither may use the base 14 after a
// failed lasting Intelligence adjustment. Core Wizard 3 has 6+4+4 HP.
test("unknown lasting Intelligence reaches choices, pools, spell history and indirect sheet writes", () => {
  const reader = adjustment({id:"pRead",name:"Read",effects:[
    when(atLeast(abilityScore("INT"),13),add(checks.reflex,3))]});
  const engine = createSimulator(buildRulesPackage({revision:"unknown",progression:coreProgression,spells:coreSpells,
    pools:[{id:"mind",base:2,ability:"aINT",controls:[]}]},mind,reader,drill,catalog({name:"Training",records:[aim]})));
  const levels = [{class:"Wizard"},{class:"Wizard",roll:4},{class:"Wizard",roll:4,ranks:["skStealth"],choices:{feat:["fAim"]}}];
  const build = {scores:{...scores,aINT:14},levels,speed:30};
  const caster:Caster = {id:"wizard",class:"Wizard",school:"universalist",preparations:[],
    learned:{3:["scorchingRay","obscuringMist"]}};
  const entries = [{id:"pMind",instance:"x",permanentFromLevel:2},{id:"pDrill",instance:"x",permanentFromLevel:2},{id:"pRead"}];
  const request = {build,entries,casters:[caster],imported:{svRef:{value:4,includes:[]}}};
  const result = engine.evaluate(request);
  const advance = result.advancement!;
  expect(advance.scoreStatus).toBe("unresolved");
  expect(advance.history.map(h => h.unresolvedScores)).toEqual([[],["aINT"],["aINT"]]);
  expect(advance.history.map(h => h.intelligence)).toEqual([14,undefined,undefined]);
  expect(advance.hp).toBe(14);
  expect(advance.choices.feat).toBeUndefined();
  expect(advance.ranks).toBeUndefined();
  expect(advance.outstanding.some(c => c.field === "ranks")).toBe(false);
  expect(advance.unresolvedRanks).toEqual(["skStealth"]);
  expect(result.totals.skStealth!.status).toBe("unresolved");
  expect(result.abilities.aINT!.lasting).toBeUndefined();
  expect(result.totals.svRef).toMatchObject({status:"unresolved",lastKnown:4});
  expect(result.resources).toEqual([]);
  const magic = engine.spells(request,caster);
  expect(magic.capacityStatus).toBe("unresolved");
  expect(magic.learning[2]!.intelligence).toBeUndefined();
  const conflicts = engine.preview(request,build).conflicts.map(c => c.field);
  for (const field of ["pool","slots","learned/3"]) expect(conflicts).toContain(field);
  const fixed = engine.evaluate({...request,entries:[{...entries[0]!,instance:"mind"},...entries.slice(1)]});
  expect(fixed.advancement!.scoreStatus).toBe("calculated");
  expect(fixed.advancement!.ranks).toBe(18);
  expect(fixed.advancement!.choices.feat).toEqual(["fAim"]);
  expect(fixed.resources[0]!.maximum).toBe(6);
});

// Simulator contract. Active instance IDs must be unique. A daily reset
// clears expenditure independently of the Intelligence-based limit.
test("sheet collisions reach the latest level and unknown ranks cannot assert lack of training", () => {
  const plain = feat({id:"fPlain",name:"Plain"});
  const engine = createSimulator(buildRulesPackage({revision:"collisions",progression:coreProgression,spells:coreSpells,
    pools:[{id:"mind",base:2,ability:"aINT",recovery:"daily",controls:[]}]},mind,drill,
    catalog({name:"Selections",records:[plain]})));
  const step = {class:"Wizard",roll:4};
  const build = {scores:{...scores,aINT:14},speed:30,levels:[step,step,step]};
  const entry = {id:"pMind",instance:"fPlain",permanentFromLevel:2};
  const base = {build,entries:[entry],spent:{mind:1}};
  const effect = {instance:"fPlain",id:"effect",rule:"pDrill",targets:["hero"]};
  const pick = {...step,choices:{feat:["fPlain"]}};
  const cases:Request[] = [
    {...base,timeline:{target:"hero",effects:[effect]}},
    {...base,equipment:{size:"medium",items:[{instance:"fPlain",id:"ring",rule:"pDrill",location:"equipped",weight:0}]}},
    {...base,build:{...build,levels:[step,step,pick]}},
    {...base,build:{...build,levels:[step,step,pick,step]}},
  ];
  for (const input of cases) for (const compatibility of ["heroLab","pathfinder"] as const) {
    const request = {...input,compatibility};
    const result = engine.evaluate(request);
    expect(result.advancement!.history[2]!.unresolvedScores).toEqual(["aINT"]);
    expect(result.advancement!.ranks).toBeUndefined();
    expect(result.scores.aINT).toBeUndefined();
    expect(engine.spells(request,mage).capacityStatus).toBe("unresolved");
    expect(result.unresolvedPools).toEqual([{id:"mind",spent:1,recovery:"daily"}]);
    expect(result.diagnostics.filter(d => d.field === "pool").map(d => d.message)).toEqual(["Unresolved resource maximum"]);
  }
  const requested = ["skKnowArc","skSpellcr"];
  const input = {...base,build:{...build,levels:[{...step,ranks:requested},step,{...step,ranks:[...requested,"skFake"]}]},
    entries:[entry,{id:"pDrill",instance:"fPlain"}]};
  const result = engine.evaluate(input);
  expect(result.advancement!.unresolvedRanks).toEqual(requested);
  expect(result.advancement!.issues.some(i => i.id === "skFake" && i.message === "Unknown skill ability")).toBe(true);
  for (const id of requested) expect(engine.check(input,id,{dc:20}).reasons).toEqual(["Unresolved check modifier"]);
  expect(engine.rest(input).next!.spent!.mind).toBe(1);
  const next = engine.rest(input,{newDay:true}).next!;
  expect(next.spent!.mind).toBe(0);
  expect(engine.evaluate({...next,entries:[entry]}).resources[0]).toMatchObject({spent:0,maximum:6});
});

// Aim requires INT 13. It cannot qualify by displacing Mind, the
// source of the required bonus. Core Wizard with Int 14 gets 4 ranks
// per level including the retroactive increase for the first Hit Die.
test("a circular choice is rejected without keeping its instance reserved", () => {
  const levels = Array.from({length:5},(_,i) => ({class:"Wizard",roll:4,...(i===2 && {choices:{feat:["fAim"]}})}));
  const input = {build:{scores,speed:30,levels},entries:[{id:"pMind",instance:"fAim",permanentFromLevel:2}]};
  const result = api.evaluate(input);
  expect(result.advancement!.issues).toMatchObject([{level:3,field:"feat",id:"fAim"}]);
  expect(result.advancement!.choices.feat).toBeUndefined();
  expect(result.advancement!.history.map(h => h.intelligence)).toEqual([10,14,14,14,14]);
  expect(result.advancement!.ranks).toBe(20);
  expect(result.scores.aINT).toBe(14);
});

// Instance ownership contract. Only Aim displaces the Intelligence
// required by both feats. A Fighter exchange can free a source or
// displace one. Previously earned ranks survive an uncertain award.
test("colliding choices are reconciled individually using the final owners at each level", () => {
  const other = feat({id:"fOther",name:"Other",requirements:[prerequisite("INT 13",atLeast(abilityScore("INT"),13))]});
  const climb = feat({id:"fClimb",name:"Climb",requirements:[prerequisite("Climb",atLeast(skillRanks(skills.climb),1))]});
  const strong = feat({id:"fStrong",name:"Strong",requirements:[prerequisite("STR 13",atLeast(abilityScore("STR"),13))]});
  const might = adjustment({id:"pMight",name:"Might",effects:[add(abilityScore("STR"),4)]});
  const expert = feat({id:"fExpert",name:"Expert",requirements:[prerequisite("Climb 3",atLeast(skillRanks(skills.climb),3))]});
  const progression = {...coreProgression,featCategories:{wizardFeat:["fOther","fAim","fStrong"],
    combatFeat:["fAim","fOld","fSwap","fStrong","fClimb","fExpert"]}};
  const engine = createSimulator(buildRulesPackage({revision:"choices",progression},mind,drill,might,
    catalog({name:"Training",records:[aim,other,climb,strong,expert,feat({id:"fOld",name:"Old"}),feat({id:"fSwap",name:"Swap"})]})));
  const step = {class:"Wizard",roll:4};
  const run = (levels:Build["levels"],instance:string,extra:Request["entries"]=[]) =>
    engine.evaluate({build:{levels,scores,speed:30},entries:[{id:"pMind",instance,permanentFromLevel:2},...extra]});
  for (const reverse of [false,true]) {
    const pair = (id:string) => [step,step,step,step,{...step,choices:{
      feat:[reverse ? id : "fAim"],wizardFeat:[reverse ? "fAim" : id]}}];
    const result = run(pair("fOther"),"fAim",[{id:"pDrill",instance:"fOther",permanentFromLevel:2}]).advancement!;
    expect(Object.values(result.choices).flat()).toEqual(["fOther"]);
    expect(result.issues).toMatchObject([{level:5,id:"fAim"}]);
    expect(result.ranks).toBe(20);
    // Mutual displacement uses stable ID order. Aim reserves its ID
    // first, so Strong cannot use the displaced Strength adjustment.
    const mutual = run(pair("fStrong"),"fStrong",[{id:"pMight",instance:"fAim",permanentFromLevel:2}]);
    expect(Object.values(mutual.advancement!.choices).flat()).toEqual(["fAim"]);
  }
  const trained = {...step,ranks:["skClimb"]};
  const earned = run([trained,trained,{...trained,choices:{feat:["fClimb"]}}],"fClimb").advancement!;
  expect(earned.choices.feat).toEqual(["fClimb"]);
  expect(earned.unresolvedRanks).toEqual(["skClimb"]);
  const fighter = {class:"Fighter",roll:4};
  const swap = (to:string) => [{...fighter,choices:{combatFeat:["fOld"]}},fighter,fighter,
    {...fighter,replaceCombatFeat:{from:"fOld",to}}];
  for (const levels of [swap("fSwap"),[...swap("fSwap"),fighter]]) {
    const result = run(levels,"fOld");
    expect(result.advancement!.history[3]!.intelligence).toBe(14);
    expect(result.advancement!.ranks).toBeUndefined();
    expect(result.scores.aINT).toBe(14);
  }
  const circular = run(swap("fAim"),"fAim").advancement!;
  expect(circular.issues).toMatchObject([{level:4,field:"replaceCombatFeat",id:"fAim",
    message:"Choice would block a permanent source needed to qualify"}]);
  expect(circular.choices.combatFeat).toEqual(["fOld"]);
  expect(circular.ranks).toBe(16);
  // Retaking Old consumes the released instance, even on the last step.
  const retake = swap("fSwap");
  retake[3] = {...retake[3]!,choices:{combatFeat:["fOld"]}};
  for (const levels of [retake,[...retake,fighter]]) {
    const result = run(levels,"fOld").advancement!;
    expect(result.choices.combatFeat).toEqual(["fSwap","fOld"]);
    expect(result.history[3]!.unresolvedScores).toEqual(["aINT"]);
  }
  // A choice enabled by an exchange may not undo that exchange.
  const paired = swap("fStrong");
  paired[3] = {...paired[3]!,choices:{combatFeat:["fAim"]}};
  const later = run(paired,"fOld",[{id:"pMight",instance:"fAim",permanentFromLevel:2}]).advancement!;
  expect(later.choices.combatFeat).toEqual(["fStrong"]);
  expect(later.issues.filter(i => i.level === 4)).toMatchObject([{field:"combatFeat",id:"fAim"}]);
  // The replacement sorts after Aim but must reserve its own ID first.
  // Strong cannot qualify using that ID. Aim still has its slot.
  const self = run(paired,"separate",[{id:"pMight",instance:"fStrong",permanentFromLevel:2},
    {id:"pDrill",instance:"fAim",permanentFromLevel:2}]).advancement!;
  expect(self.choices.combatFeat).toEqual(["fOld","fAim"]);
  expect(self.issues.find(i => i.field === "replaceCombatFeat")?.message).toContain("permanent source");
  const fighterSpec = progression.classes.Fighter!;
  const guarded = createSimulator(buildRulesPackage({revision:"guard",progression:{...progression,
    classes:{...progression.classes,Fighter:{...fighterSpec,features:{...fighterSpec.features,guard:[4]}}},
    featureRules:{guard:"pMind"}}},mind,might,catalog({name:"Guard",records:[strong,feat({id:"fOld",name:"Old"})]})));
  const guard = guarded.evaluate({build:{levels:swap("fStrong"),scores,speed:30},
    entries:[{id:"pMight",instance:"feature/guard",permanentFromLevel:2}]}).advancement!;
  expect(guard.issues.find(i => i.field === "replaceCombatFeat")?.message).toContain("STR 13");
  for (const levels of [swap("pMind"),swap("fMissing"),[{...fighter,choices:{feat:["pMind"]}}]]) {
    const check = engine.evaluate({build:{levels,scores,speed:30},entries:[],requireComplete:true});
    expect(check.context.missing).toContain("rule definition");
  }
  // Exchange priority is independent of any unrelated source freed
  // by the exchange. Swap needs no Intelligence bonus to qualify.
  paired[3] = {...paired[3]!,choices:{combatFeat:["fSwap"]}};
  for (const instance of ["fOld","separate"]) {
    const result = run(paired,instance,[{id:"pMight",instance:"fSwap",permanentFromLevel:2}]).advancement!;
    expect(result.choices.combatFeat).toEqual(["fStrong"]);
    expect(result.permanentScores.aSTR).toBe(16);
    expect(result.issues.filter(i => i.level === 4)).toMatchObject([{field:"combatFeat",id:"fSwap"}]);
  }
  // Only two ranks are certain. The two further awards cannot be used
  // as evidence of a third rank, even for an exchange.
  for (const to of ["fClimb","fExpert"]) {
    const levels = swap(to).map(p => ({...p,ranks:["skClimb"]}));
    const result = engine.evaluate({build:{levels,scores,speed:30},entries:[
      {id:"pMind",instance:"x",permanentFromLevel:3},{id:"pDrill",instance:"x"}]}).advancement!;
    expect(result.choices.combatFeat).toEqual([to === "fClimb" ? to : "fOld"]);
  }
});

// Simulator completeness contract. Core Wizard, Foresight (Prescience).
// An incomplete progression cannot establish a daily pool or spell slots.
test("missing class, feature and learned grant definitions block even scoped pool and casting proposals", () => {
  const host = feat({id:"fHost",name:"Host",grants:["pGhost"]});
  const pkg = buildRulesPackage({revision:"missing",progression:coreProgression,pools:corePools,spells:coreSpells},
    catalog({name:"Host",records:[host]}));
  const step = {class:"Wizard",roll:4};
  const first = {...step,choices:{school:["foresight"],bond:["familiar"]}};
  const caster:Caster = {id:"w",class:"Wizard",preparations:[{id:"ward",spell:"protectionFromEvil",slots:["1:1"]}],
    opposition:["evocation","illusion"]};
  for (const [rule,levels] of [
    [false,[first,{class:"Monk",roll:4},step,step,step]],
    [true,[first,step]],
    [false,[{...first,choices:{...first.choices,feat:["fHost"]}},step]],
  ] as const) {
    const sim = createSimulator({...pkg,progression:rule ? {...coreProgression,featureRules:{cantrips:"pGone"}} : coreProgression});
    const input = {build:{levels,scores:{...scores,aINT:16},speed:30},entries:[]};
    const sheet = sim.evaluate(input);
    expect(sheet.advancement!.scoreStatus).toBe("unresolved");
    expect(sheet.abilities.aINT!.lasting).toBeUndefined();
    expect(sheet.advancement!.ranks).toBeUndefined();
    expect(sheet.advancement!.hp).toBeUndefined();
    expect(sheet.unresolvedPools.map(p => p.id)).toContain("prescience");
    expect(sim.resolve(input,"feature/prescience").change).toBeUndefined();
    const preview = sim.preview({...input,casters:[{...caster,learned:{3:["scorchingRay","obscuringMist"]}}]},input.build);
    expect(preview.conflicts.some(c => c.message === "Unresolved casting progression")).toBe(true);
    expect(preview.conflicts.some(c => c.field === "learned/3")).toBe(false);
    for (const saved of [caster,{...caster,capacityScores:{aINT:18}}]) {
      const book = sim.spells(input,saved);
      expect(book).toMatchObject({capacityStatus:"unresolved",daily:[],slots:[],casterLevelSource:"unresolved"});
      // Core Familiar Basics. The class level is known only if replay finished.
      expect(!!book.familiarStats).toBe(levels.length === 2);
      expect(book.casterLevel).toBeUndefined();
      const cast = book.cast({instance:"ward",via:{kind:"prepared",id:"ward"},targets:["pc"]});
      expect(cast).toMatchObject({available:false,costs:[]});
      expect(cast.duration).toBeUndefined();
    }
  }
});

// Core Fighter, Bonus Feats. The closing prerequisite check must see
// missing grants on the exchange level, even on the final step.
test("exchange validation uses the completed step and automatic features precede selection", () => {
  const old = feat({id:"fOld",name:"Old"});
  const host = feat({id:"fHost",name:"Host",grants:["pGhost"]});
  const kept = feat({id:"fKept",name:"Kept",requirements:[prerequisite("Requires Old",hasFeat(old)),
    prerequisite("STR 13",atLeast(abilityScore("STR"),13))]});
  const climb = feat({id:"fClimb",name:"Climb",requirements:[prerequisite("Climb 1",atLeast(skillRanks(skills.climb),1))]});
  const progression = {...coreProgression,featCategories:{combatFeat:["fHost","fClimb","fOld","fSwap"]}};
  const pkg = buildRulesPackage({revision:"final",progression},
    catalog({name:"Final",records:[old,host,kept,climb,feat({id:"fSwap",name:"Swap"})]}));
  const sim = createSimulator(pkg);
  const fighter = {class:"Fighter",roll:5};
  const start = {...fighter,choices:{combatFeat:["fOld"]}};
  for (const tail of [[],[fighter]]) for (const to of ["fSwap","fHost"]) {
    const step = {...fighter,increase:"aINT" as const,replaceCombatFeat:{from:"fOld",to},
      ...(to === "fSwap" && {choices:{combatFeat:["fHost"]}})};
    const levels = [start,fighter,fighter,step,...tail];
    const sheet = sim.evaluate({build:{levels,scores,speed:30},entries:[{id:"fKept"}]});
    const result = sheet.advancement!;
    expect(result.choices.combatFeat![0]).toBe("fOld");
    expect(result.issues).toContainEqual({level:4,field:"replaceCombatFeat",id:to,message:"Cannot verify exchange with missing grants"});
    expect(result.missingPermanentDefinitions).toEqual(["pGhost"]);
    expect(sheet.incompleteProgression).toBe(true);
    expect(sheet.limits).toContain("Unresolved rule definition");
  }
  const missing = createSimulator({...pkg,progression:{...progression,featureRules:{bravery:"pGone"}}});
  const levels = [fighter,{...fighter,ranks:["skClimb"],choices:{combatFeat:["fClimb"]}}];
  const request = {build:{levels,scores,speed:30},entries:[]};
  expect(sim.evaluate(request).advancement!.choices.combatFeat).toEqual(["fClimb"]);
  expect(missing.evaluate(request).advancement!.choices.combatFeat).toBeUndefined();
});

// Core Fighter, Bonus Feats and the simulator's incomplete progression
// contract. An absent child can supply a prerequisite through its own grants.
test("exchange retries retain missing grants from dependent choices", () => {
  const old = feat({id:"fOld",name:"Old"}), swap = feat({id:"fSwap",name:"Swap"});
  const host = feat({id:"fHost",name:"Host",grants:["pGhost"]});
  const dep = feat({id:"fDep",name:"Dep",grants:["pGhost"],requirements:[prerequisite("Swap",hasFeat(swap))]});
  const need = prerequisite("Old",hasFeat(old));
  const kept = feat({id:"fKept",name:"Kept",requirements:[need,prerequisite("STR 13",atLeast(abilityScore("STR"),13))]});
  const certain = feat({id:"fNeed",name:"Need",requirements:[need]});
  const pools = [{id:"brave",class:"Fighter",feature:"bravery",base:3,controls:[]}];
  const progression = {...coreProgression,featCategories:{combatFeat:["fHost","fOld","fSwap"]}};
  const sim = createSimulator(buildRulesPackage({revision:"retry",progression,pools},
    catalog({name:"Retry",records:[old,swap,host,dep,kept,certain]})));
  const f = {class:"Fighter",roll:5};
  const start = [{...f,choices:{combatFeat:["fOld"]}},f,f];
  const trade = (from:string,to:string) => ({...f,increase:"aINT" as const,replaceCombatFeat:{from,to}});
  for (const tail of [[{...f,choices:{feat:["fDep"]}}],[f,f,f,trade("fSwap","fHost")]]) {
    const levels = [...start,trade("fOld","fSwap"),...tail];
    const input = {build:{levels,scores,speed:30},entries:[{id:"fKept"}],spent:{brave:1}};
    const sheet = sim.evaluate(input);
    expect(sheet.advancement!.missingPermanentDefinitions).toEqual(["pGhost"]);
    expect(sheet.advancement!.history.filter(h => h.scoreStatus === "unresolved").map(h => h.level)).toEqual([levels.length]);
    expect(sheet.incompleteProgression).toBe(true);
    expect(sim.resolve(input,"feature/bravery").change).toBeUndefined();
  }
  for (const permanentFromLevel of [4,5]) for (const to of ["fHost","fSwap"]) {
    const levels = [...start,trade("fOld",to),f];
    const input = {build:{levels,scores,speed:30},entries:[{id:"fNeed",permanentFromLevel}],spent:{brave:1}};
    const sheet = sim.evaluate(input);
    const missing = to === "fHost";
    expect(sheet.advancement!.issues).toContainEqual({level:4,field:"replaceCombatFeat",id:to,
      message:missing ? "Cannot verify exchange with missing grants" : "Cannot replace a prerequisite feat"});
    expect(sheet.incompleteProgression).toBe(missing);
    expect(!!sim.resolve(input,"feature/bravery").change).toBe(!missing);
  }
});

// Advancement contract. All choices at a level share their starting
// scores and purchased ranks. A failed grant blocks the final result.
test("a missing grant cannot change another choice by moving between same-level slots", () => {
  const host = feat({id:"fHost",name:"Host",grants:["pGhost"]});
  const climb = feat({id:"fClimb",name:"Climb",requirements:[prerequisite("Climb 1",atLeast(skillRanks(skills.climb),1))]});
  const sim = createSimulator(buildRulesPackage({revision:"order",
    progression:{...coreProgression,featCategories:{combatFeat:["fHost","fClimb","fAim"]}}},
    catalog({name:"Choices",records:[aim,host,climb]})));
  for (const id of ["fAim","fClimb"]) for (const order of [["fHost",id],[id,"fHost"]]) {
    for (const choices of [{feat:order},{feat:order.slice(0,1),combatFeat:order.slice(1)}]) {
      const levels = [{class:"Fighter",choices,ranks:["skClimb"]}];
      const result = sim.evaluate({build:{scores:{...scores,aINT:16},speed:30,races:["rHuman"],levels},entries:[]});
      const replay = result.advancement!;
      expect(Object.values(replay.choices).flat().sort()).toEqual([id,"fHost"].sort());
      expect(replay.issues).toEqual([]);
      expect(replay.missingPermanentDefinitions).toEqual(["pGhost"]);
      expect(replay.ranks).toBeUndefined();
      expect(replay.unresolvedRanks).toContain("skClimb");
      expect(replay.permanentScores).toEqual({});
    }
  }
});

// Simulator recovery contract and docs/simulator-calibration.md, Foresight resource eligibility. Foretell is
// earned at Wizard 8. Both pools refresh daily even if capacity is unknown.
test("a missing class preserves spending, recovery and uncertainty about later purchases", () => {
  const wizardLevel = {class:"Wizard",roll:4};
  const first = {...wizardLevel,choices:{school:["foresight"]}};
  const levels = [first,...Array.from({length:7},() => wizardLevel)];
  const whole = {build:{scores:{...scores,aINT:16},speed:30,levels},entries:[],spent:{prescience:1,foretell:1}};
  for (const index of [0,1,8]) {
    const steps = [...levels.slice(0,index),{class:"Monk",roll:4},...levels.slice(index)];
    const input = {...whole,build:{...whole.build,levels:steps}};
    const sheet = api.evaluate(input);
    expect(sheet.unresolvedPools.map(p => p.id).sort()).toEqual(["foretell","prescience"]);
    expect(sheet.diagnostics.some(d => d.message.includes("no longer available"))).toBe(false);
    expect(api.preview(whole,input.build).conflicts.some(c => c.message.includes("would disappear"))).toBe(false);
    for (const id of ["foretell","prescience"]) expect(api.resolve(input,"feature/"+id).change).toBeUndefined();
    expect(api.rest(input,{newDay:true}).next!.spent).toEqual({prescience:0,foretell:0});
    const sick = api.rest({...input,health:{hp:10,maximum:14,constitution:10}},{newDay:true});
    expect(sick.reasons).toContain("Missing health or level");
    expect(sick.changes).toEqual([]);
    if (index < 8) {
      const unspent = api.evaluate({...input,spent:{prescience:1}});
      expect(unspent.unresolvedPools.map(p => p.id)).toEqual(["prescience"]);
      expect(unspent.diagnostics.some(d => d.id === "foretell")).toBe(false);
    }
    expect(api.spells(input,mage).capacityStatus).toBe("unresolved");
  }
  for (const purchases of [[0],[1],[2],[0,2]]) {
    const steps = [first,{class:"Monk",roll:4},wizardLevel].map((s,i) =>
      ({...s,ranks:purchases.includes(i) ? ["skSpellcr"] : []}));
    const result = api.evaluate({...whole,build:{...whole.build,levels:steps}});
    const known = purchases.every(i => i < 1);
    expect(result.advancement!.unresolvedRanks.includes("skSpellcr")).toBe(!known);
    expect(result.checks.skSpellcr!.ranks).toBe(known ? 1 : undefined);
    expect(result.checks.skSpellcr!.reasons).not.toContain("Training required");
  }
  const dated = {...whole,entries:[{id:"pMissing",permanentFromLevel:2}]};
  expect(api.resolve(dated,"feature/foretell").change).toBeUndefined();
  expect(api.spells(dated,{...mage,capacityScores:{aINT:18}}).capacityStatus).toBe("unresolved");
  const fighter = {class:"Fighter",roll:5};
  const monk = {class:"Monk",roll:4};
  for (const steps of [levels.slice(0,5),[fighter,fighter],[fighter,monk],[first,monk,wizardLevel]]) {
    const entries = steps.includes(monk) ? [] : dated.entries;
    const build = {...whole.build,levels:steps};
    const input = {...whole,entries,build};
    const lost = steps.includes(fighter) ? ["prescience","foretell"] : ["foretell"];
    const problems = api.preview({...whole,entries},build).conflicts;
    for (const id of lost) {
      expect(problems.some(c => c.id === id && c.message === "Spent pool would disappear")).toBe(true);
      expect(api.rest(input,{newDay:true}).next!.spent![id]).toBe(1);
    }
  }
});

// Core Rogue, Minor Magic requires INT 10. The package sets the pool
// amount and daily recovery. An unknown qualification cannot authorize use.
test("an uncertain option preserves daily spending even if replay finishes", () => {
  const pools = [{id:"minor",class:"Rogue",feature:"minorMagic",base:3,recovery:"daily" as const,controls:[]}];
  const pkg = buildRulesPackage({revision:"talent",progression:coreProgression,pools},mind);
  const sim = createSimulator(pkg);
  const absent = createSimulator({...pkg,progression:{...coreProgression,featureRules:{sneakAttack:"pGone"}}});
  const rogue = {class:"Rogue",roll:4};
  const levels = [rogue,{...rogue,choices:{rogueTalent:["minorMagic"]}}];
  const input = {build:{scores,speed:30,levels},entries:[],spent:{minor:1}};
  expect(sim.evaluate(input).resources).toContainEqual({id:"minor",spent:1,maximum:3,recovery:"daily"});
  for (const engine of [sim,absent]) for (const tail of [[],[{class:"Monk",roll:4}]]) {
    const request = {...input,build:{...input.build,levels:[...levels,...tail]},
      entries:engine === sim ? [{id:"pGone",permanentFromLevel:1}] : []};
    const sheet = engine.evaluate(request);
    expect(sheet.advancement!.unresolvedFeatures).toContain("minorMagic");
    expect(sheet.unresolvedPools).toContainEqual({id:"minor",spent:1,recovery:"daily"});
    expect(engine.resolve(request,"feature/minorMagic").change).toBeUndefined();
    expect(engine.rest(request,{newDay:true}).next!.spent).toEqual({minor:0});
  }
  const low = {...input,build:{...input.build,scores:{...scores,aINT:9}}};
  expect(sim.evaluate(low).diagnostics.some(d => d.message === "Spent resource no longer available")).toBe(true);
  expect(sim.rest(low,{newDay:true}).next!.spent).toEqual({minor:1});
});

// PoolRule requires both a class level and a feature. Core Rogue 1
// grants trapfinding independently of the Wizard level used for scaling.
test("interrupted replay checks each pool requirement across classes and ignores inherited keys", () => {
  const pools = [{id:"cross",class:"Wizard",feature:"trapfinding",base:3,recovery:"daily" as const,controls:[]}];
  const sim = createSimulator(buildRulesPackage({revision:"cross",progression:coreProgression,pools},mind));
  const w = {class:"Wizard",roll:4}, m = {class:"Monk",roll:4}, r = {class:"Rogue",roll:4};
  const sheet = (levels:Build["levels"]) => sim.evaluate({build:{scores,speed:30,levels},entries:[],spent:{cross:1}});
  expect(sheet([w,r]).resources[0]?.maximum).toBe(3);
  const pending = [{id:"cross",spent:1,recovery:"daily" as const}];
  for (const steps of [[w,m,r],[r,m,w],[m,r,w],[w,m]]) expect(sheet(steps).unresolvedPools).toEqual(pending);
  expect(sheet([m,r]).unresolvedPools).toEqual([]);
  const {Rogue:_rogue,...classes} = coreProgression.classes;
  const partial = createSimulator(buildRulesPackage({revision:"partial",progression:{...coreProgression,classes},pools},mind));
  const input = {build:{scores,speed:30,levels:[w,r]},entries:[],spent:{cross:1}};
  expect(partial.evaluate(input).unresolvedPools).toEqual(pending);
  expect(partial.rest(input,{newDay:true}).next!.spent).toEqual({cross:0});
  // A package can independently require two levels in its scaling class.
  const gated = (minimumClassLevel:number) => createSimulator(buildRulesPackage({revision:"gate",progression:coreProgression,
    pools:[{...pools[0]!,minimumClassLevel}]},mind));
  expect(() => buildRulesPackage({revision:"gate",pools:[{id:"noClass",minimumClassLevel:2,controls:[]}]},mind))
    .toThrow("Invalid minimum class level");
  expect(() => gated(0)).toThrow("Invalid minimum class level");
  expect(() => gated(1.5)).toThrow("Invalid minimum class level");
  expect(gated(2).evaluate(input).resources).toEqual([]);
  expect(gated(2).evaluate({...input,build:{...input.build,levels:[w,w,r]}}).resources[0]?.maximum).toBe(3);
  // Package contract. A missing class may grant a feature independently
  // of the chosen school. The pool's class minimum still applies.
  for (const school of ["universalist","evocation"]) {
    const levels = [{...w,choices:{school:[school]}},...wizard.levels.slice(1),m];
    const spent = {foretell:1,prescience:1};
    const request = {build:{...wizard,levels},entries:[],spent};
    expect(api.evaluate(request).unresolvedPools.map(p => p.id).sort()).toEqual(["foretell","prescience"]);
    expect(api.rest(request,{newDay:true}).next!.spent).toEqual({foretell:0,prescience:0});
    expect(api.evaluate({...request,build:{...request.build,levels:levels.slice(0,-1)}}).unresolvedPools).toEqual([]);
  }
  for (const field of ["constructor","toString"]) for (const before of [true,false]) {
    const first = {...w,choices:{[field]:["x"],school:["foresight"]}};
    const levels = [...(before ? [first,m] : [m,first]),...wizard.levels.slice(1)];
    const result = api.evaluate({build:{...wizard,levels},entries:[],spent:{foretell:1}});
    expect(result.unresolvedPools.map(p => p.id)).toContain("foretell");
    if (before) expect(result.advancement!.issues.some(i => i.field === field)).toBe(true);
  }
});

// Core Wizard, Familiar Basics. The familiar uses the greater rank
// count. Neither an unresolved comparison nor a missing dated rule
// supplies an upper bound (simulator unknown-information contract).
test("unresolved ranks reach familiars and missing permanent rules cannot restore raw scores", () => {
  const reader = adjustment({id:"pClimb",name:"Climb",effects:[
    when(atLeast(skillRanks(skills.climb),1),add(checks.will,2))]});
  const engine = createSimulator(buildRulesPackage({revision:"familiar",progression:coreProgression,
    spells:coreSpells},mind,drill,reader));
  const level = {class:"Wizard",roll:4,ranks:["skClimb"]};
  const build = {scores:{...scores,aINT:16},levels:[level,level],speed:30};
  const caster:Caster = {id:"w",class:"Wizard",bond:"familiar",preparations:[],
    familiar:{kind:"cat",inReach:true,withinMile:true,base:{dice:1,naturalArmor:0,sizeAttack:2,
      strength:3,dexterity:15,constitution:10,wisdom:12,ranks:{skClimb:1,skStealth:2}}}};
  const conflict = [{id:"pMind",permanentFromLevel:2,instance:"x"},{id:"pDrill",instance:"x"}];
  for (const entries of [conflict,[{id:"pMissing",permanentFromLevel:2}]]) {
    const request = {build,entries:[...entries,{id:"pClimb"}]};
    const result = engine.evaluate(request);
    expect(result.scores.aINT).toBeUndefined();
    expect(result.totals.svWill!.status).toBe("unresolved");
    const stats = engine.spells(request,caster).familiarStats!;
    expect(stats).toMatchObject({unresolvedRanks:["skClimb"],ranks:{skStealth:2}});
    expect(stats).not.toHaveProperty("ranks.skClimb");
  }
  expect(engine.spells({build,entries:[]},caster).familiarStats).toMatchObject({ranks:{skClimb:2,skStealth:2}});
});

// Simulator input contract. JSON null and nonfinite values are invalid
// numbers. An omitted character ability remains supported.
test("invalid numeric inputs cannot become script defaults, imports or capacities", () => {
  const entries = [{id:"pMind"}];
  for (const value of [JSON.parse("null"),NaN,Infinity]) {
    expect(() => api.evaluate({character:{scores:{aINT:value}},entries})).toThrow("Invalid numeric fact: aINT");
    expect(() => api.evaluate({build,entries,imported:{svWill:{value,includes:[]}}})).toThrow("Invalid numeric fact: svWill");
    expect(() => api.evaluate({build,entries,health:{hp:value,maximum:10,constitution:10}})).toThrow("Invalid numeric fact: hp");
    expect(() => api.spells({build:wizard,entries},{...mage,capacityScores:{aINT:value}})).toThrow("Invalid numeric fact: aINT");
    expect(() => api.resolve({build:wizard,entries,spent:{foretell:value}},"feature/foretell")).toThrow("Invalid numeric fact: foretell");
    for (const facts of [{channelSpent:value},{domainSpent:{air:value}},{learningOverrides:{2:value}},
      {familiar:{kind:"cat",inReach:true,withinMile:true,base:{dice:1,naturalArmor:0,sizeAttack:1,
        constitution:value,dexterity:14,strength:5,wisdom:12}}}])
      expect(() => api.spells({build:wizard,entries},{...mage,...facts})).toThrow("Invalid numeric fact");
    for (const character of [{saves:{svRef:value}},{classes:{Wizard:value}},{speed:value},{concentration:value},{weaponTraining:{axes:value}},
      {skills:{skClimb:{base:0,ranks:value}}},{weapons:{blade:{attack:value,damage:0,attackAbility:null,damageAbility:null}}}])
      expect(() => api.evaluate({character,entries})).toThrow("Invalid numeric fact");
  }
  expect(api.evaluate({character:{},entries}).scores.aINT).toBeUndefined();
});

// Core Cleric, Hit Points, Channel Energy and Air Domain. Unknown
// Constitution, Wisdom and Charisma cannot supply their dependent limits.
test("lost ability sources withhold HP and cleric capacities independently of caster level", () => {
  const spell = adjustment({id:"pThree",name:"Three",effects:[add(abilityScore("CON"),2),
    add(abilityScore("WIS"),2),add(abilityScore("CHA"),2)]});
  const engine = createSimulator(buildRulesPackage({revision:"cleric",progression:coreProgression,
    spells:coreSpells,powers:corePowers},spell,drill));
  const cleric:Caster = {class:"Cleric",id:"cleric",preparations:[],domains:["air"],polarity:"positive",
    channelSpent:1,domainSpent:{air:1}};
  const build = {speed:30,scores,levels:[{class:"Cleric"}]};
  const request = {build,casters:[cleric],health:{hp:5,maximum:8,constitution:10},entries:[
    {id:"pThree",permanentFromLevel:1,instance:"x"},{id:"pDrill",instance:"x"}]};
  const result = engine.evaluate(request);
  expect(result.advancement!.hp).toBeUndefined();
  expect(result.maximumHP).toBeUndefined();
  expect(result.context.health).toBe("unresolved");
  const magic = engine.spells(request,cleric);
  expect(magic.casterLevelSource).toBe("class");
  expect(magic.capacitySource).toBe("unresolved");
  expect(magic.channel("heal").maximum).toBeUndefined();
  expect(magic.domainPower("air").maximum).toBeUndefined();
  const conflicts = engine.preview(request,build).conflicts.map(c => c.field);
  for (const field of ["slots","channel","air"]) expect(conflicts).toContain(field);
  const override = engine.spells(request,{...cleric,casterLevel:2,capacityScores:{aWIS:14}});
  expect(override.casterLevelSource).toBe("caster");
  expect(override.capacitySource).toBe("caster");
  expect(override.domainPower("air").costs).toEqual([]);
});

// Core Fighter, Bonus Feats. Unallocated increases and skill ranks
// may still qualify a supplied feat when its rank budget is unknown.
test("a failed Intelligence adjustment cannot authorize a prerequisite exchange", () => {
  const old = feat({id:"fOld",name:"Old"}), swap = feat({id:"fSwap",name:"Swap"});
  const needs = prerequisite("Requires Old",hasFeat(old));
  const strong = feat({id:"fStrong",name:"Strong",requirements:[needs,prerequisite("STR 13",atLeast(abilityScore("STR"),13))]});
  const climb = feat({id:"fClimb",name:"Climb",requirements:[needs,prerequisite("Climb",atLeast(skillRanks(skills.climb),1))]});
  const engine = createSimulator(buildRulesPackage({revision:"exchange",
    progression:{...coreProgression,featCategories:{combatFeat:["fOld","fSwap"]}}},mind,drill,
    catalog({name:"Selections",records:[old,swap,strong,climb]})));
  const step = {class:"Fighter",roll:5};
  const levels = [{...step,choices:{combatFeat:["fOld"]}},step,step,{...step,replaceCombatFeat:{from:"fOld",to:"fSwap"}}];
  for (const id of ["fStrong","fClimb"]) for (const instance of ["x","y"]) {
    const result = engine.evaluate({build:{scores,speed:30,levels},entries:[{id},
      {id:"pMind",instance:"x",permanentFromLevel:2},{id:"pDrill",instance,permanentFromLevel:2}]});
    expect(result.advancement!.choices.combatFeat).toEqual(["fOld"]);
    expect(result.advancement!.issues.some(i => i.field === "replaceCombatFeat")).toBe(true);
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
  expect(api.evaluate(pc).resources).toContainEqual({ id:"prescience",maximum:6,spent:0,recovery:"daily" });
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

// Permanent Intelligence bonuses apply retroactively. The second effect
// in each trial is allowed to target an unranked skill (Core, Skills).
test("lasting score replay has the same unranked skills and menu picks as the sheet", () => {
  const pick = choose(hero.skills);
  const fixed = adjustment({ id:"pFixed",name:"Fixed",effects:[
    add(abilityScore("INT"),enhancement(4)),add(skillBonus(pickOf(skills.stealth)),2),
  ] });
  const chosen = feat({ id:"fMenu",name:"Menu",inputs:[pick],effects:[
    add(abilityScore("INT"),enhancement(4)),add(skillBonus(pick),2),
  ] });
  const engine = createSimulator(buildRulesPackage({ revision:"lasting",progression:coreProgression },
    fixed,catalog({ name:"Training",records:[chosen,aim] })));
  for (const entry of [{ id:"pFixed" },{ id:"fMenu",menus:["skStealth"] }]) {
    const sheet = engine.evaluate({ build,entries:[{ ...entry,permanentFromLevel:1 }] });
    expect(sheet.advancement).toMatchObject({ permanentScores:{ aINT:14 },ranks:8,issues:[] });
    expect(sheet.totals.skStealth!.value).toBe(2);
  }
});

// Core Rulebook, Warrior 3 has Will +1. Guard grants +2 while active.
// Simulator contract for explicit entries and feat history (docs/simulator.md).
test("a learned toggle starts off and explicit entries count from their start level", () => {
  const engine = createSimulator(buildRulesPackage({revision:"guard",progression:coreProgression},
    catalog({name:"Training",records:[feat({id:"fGuard",name:"Guard",toggle:true,effects:[add(checks.will,2)]})]})));
  const entry = {id:"fGuard",instance:"guard",fields:{gIsEquip:1,abilActive:1}};
  function sheet(level:number,entries:Request["entries"],compatibility:Request["compatibility"] = "pathfinder") {
    const levels = [1,2,3].map(n => ({class:"Warrior",roll:4,...(level === n && {choices:{feat:["fGuard"]}})}));
    return engine.evaluate({build:{scores,speed:30,levels},entries,compatibility});
  }
  const learned = sheet(1,[]);
  const pending = engine.evaluate({build:{scores,speed:30,featSwitches:{fGuard:true},
    levels:[{class:"Warrior"},{class:"Monk",roll:4},{class:"Warrior",roll:4,choices:{feat:["fGuard"]}}]},entries:[]});
  expect(pending.advancement!.issues.map(i => i.field)).toEqual(["class"]);
  expect(pending.entries.fGuard).toBeUndefined();
  expect(learned.advancement!.issues).toEqual([]);
  expect(learned.entries.fGuard!.abilActive).toBe(0);
  expect(learned.totals.svWill!.value).toBe(1);
  const supplied = sheet(0,[entry]);
  expect(supplied.advancement!.issues).toEqual([]);
  expect(supplied.totals.svWill!.value).toBe(3);
  for (const pick of [entry,{...entry,permanentFromLevel:2},{...entry,permanentFromLevel:3}]) {
    const result = sheet(3,[pick]);
    expect(result.advancement!.issues).toContainEqual({level:3,field:"feat",id:"fGuard",message:"Missing, automatic or duplicate feat"});
  }
  for (const mode of ["pathfinder","heroLab"] as const) {
    const future = sheet(1,[{...entry,permanentFromLevel:4}],mode);
    expect(future.totals.svWill!.value).toBe(1);
    expect(future.entries.guard).toBeUndefined();
    expect(future.diagnostics.some(d => d.message === "Duplicate feat")).toBe(false);
    for (const permanentFromLevel of [2,3]) for (const abilActive of [0,1]) {
      const fields = {...entry.fields,abilActive};
      const later = sheet(1,[{...entry,fields,permanentFromLevel}],mode);
      expect(later.advancement!.issues).toEqual([]);
      expect(later.diagnostics.some(d => d.id === "fGuard" && d.message === "Duplicate feat")).toBe(mode === "pathfinder");
      expect(later.entries.guard!.abilActive).toBe(abilActive);
      expect(later.entries.fGuard !== undefined).toBe(mode === "heroLab");
      expect(later.totals.svWill!.value).toBe(abilActive ? 3 : 1);
    }
    const collision = sheet(1,[{id:entry.id,fields:entry.fields,permanentFromLevel:2}],mode);
    expect(collision.diagnostics.some(d => d.message === "Duplicate instance ID")).toBe(true);
    expect(collision.entries.fGuard).toBeUndefined();
    expect(collision.totals.svWill!.status).toBe("unresolved");
  }
});

// Core Rogue, Combat Trick and Advanced Talents (Feat). Next requires Base.
test("talents supply slots and current gear cannot rewrite feat history", () => {
  const first = feat({ id:"fBase",name:"Base" });
  const next = feat({ id:"fNext",name:"Next",requirements:[prerequisite("Need Base",hasFeat(first))] });
  const engine = createSimulator(buildRulesPackage({revision:"feats",progression:{...coreProgression,
    featCategories:{ combatFeat:["fBase"] }}},catalog({ name:"Training",records:[
      first,next,feat({ id:"fPack",name:"Pack",grants:["fBase"] }),
    ] })));
  const item = { id:"amulet",instance:"worn",rule:"fPack",weight:0,location:"equipped" } as const;
  for (const items of [[],[item]]) for (const id of ["fBase","fNext"]) {
    const gear = { build:{ ...build,levels:[{ class:"Warrior",choices:{ feat:[id] } }] },
      equipment:{ size:"medium" as const,items },entries:[] };
    expect(engine.evaluate(gear).advancement!.issues.length).toBe(id === "fBase" ? 0 : 1);
  }
  // The ring can supply a prerequisite without preventing independent acquisition.
  for (const rule of ["fPack","fBase"]) for (const permanentFromLevel of [1,3]) {
    const equipment = {size:"medium" as const,items:[{...item,rule,permanentFromLevel}]};
    const train = (first:string,last:string) => engine.evaluate({equipment,entries:[],build:{...build,levels:[
      {class:"Warrior",choices:{feat:[first]}},{class:"Warrior",roll:4},{class:"Warrior",roll:4,choices:{feat:[last]}},
    ]}}).advancement!;
    expect(train("fBase","fNext").issues).toEqual([]);
    expect(train("fNext","fBase").issues.length).toBe(permanentFromLevel === 1 ? 0 : 1);
    expect(train("fBase","fBase").issues).toHaveLength(1);
  }
  const levels = Array.from({length:10},(_,i) => ({class:"Rogue",roll:4,
    ...(i === 1 && { choices:{combatFeat:["fBase"],rogueTalent:["combatTrick"]} }),
    ...(i === 9 && { choices:{feat:["fNext"],rogueTalent:["feat"]} }) }));
  const trained = engine.evaluate({build:{ ...build,levels },entries:[]}).advancement!;
  expect(trained.issues).toEqual([]);
  expect(trained.choices.combatFeat).toEqual(["fBase"]);
  expect(trained.choices.feat).toEqual(["fNext"]);
});

// Companion control contract. Restoring corrects a receipt, spending is an action.
test("unresolved health blocks actions and failed sources cannot spend charges", () => {
  const request = { build:{...wizard,levels:[...wizard.levels,{class:"Wizard"}]},spent:{foretell:2},
    entries:[],health:{hp:-3,maximum:34,constitution:10},timeline:{target:"pc",effects:[]} };
  expect(api.evaluate(request).turn!.every(a => !a.available)).toBe(true);
  expect(api.resolve(request,"feature/foretell").change).toBeUndefined();
  expect(api.resolve(request,"feature/foretell","restore").change).toMatchObject({before:2,after:1});
  const spell = api.spells(request,mage).cast({ instance:"eye",via:{kind:"prepared",id:"eye"},targets:["pc"] });
  expect(spell.reasons).toContain("Unresolved health");
  const item = { id:"token",rule:"pAbsent",location:"equipped",instance:"token",weight:0,
    charges:{maximum:2,cost:1} } as const;
  expect(api.resolve({build,entries:[],equipment:{size:"medium",items:[item]}},"token").change).toBeUndefined();
});

// Foretell and Prescience have daily limits. The caller identifies whose concentration ends.
test("only advancing the day resets daily uses, and rest honors concentration release", () => {
  const request = { build:wizard,entries:[],spent:{foretell:2},timeline:{target:"pc",effects:[
    {id:"watch",instance:"a",targets:["pc"],concentration:"mine"},
    {id:"watch",instance:"b",targets:["ally"],concentration:"theirs"},
  ]} };
  const result = api.rest(request,{release:["mine"]});
  expect(result.expired).toEqual(["a"]);
  expect(result.next!.spent).toEqual({foretell:2});
  expect(api.rest(request,{newDay:true}).next!.spent).toEqual({foretell:0});
});

// Core Rulebook, Divination School. Forewarned grants half the wizard level,
// with no bonus type specified. A feature rule replaces the sample calculation.
test("Forewarned has a single initiative source even with a compiled replacement", () => {
  const extra = adjustment({ id:"pFast",name:"Quick",effects:[add(checks.initiative,insight(2))] });
  const other = adjustment({ id:"pQuick",name:"Quick",effects:[add(checks.initiative,insight(5))] });
  for (const replacement of [false,true]) {
    const progression = { ...coreProgression,...(replacement && {featureRules:{forewarned:"pQuick"}}) };
    const engine = createSimulator(buildRulesPackage({ revision:"initiative",progression },extra,other));
    const sheet = engine.evaluate({ build:wizard,entries:[{id:"pFast"}] });
    const result = sheet.totals.Initiative!;
    expect(result.sources.filter(s => s.instance === "feature/forewarned")).toHaveLength(1);
    expect(result.value).toBe(replacement ? 5 : 6);
    for (const includes of [[],["feature/forewarned"]]) {
      const imported = { Initiative:{value:result.value!,includes:["pFast",...includes]} };
      const replay = engine.evaluate({build:wizard,entries:[{id:"pFast"}],imported});
      expect(replay.totals.Initiative!.status).toBe(includes.length ? "imported" : "unresolved");
    }
  }
});

// Test catalog terms. Mind and Drill draw two and one uses from the same three-use pool.
test("shared pool formulas validate their controls and preserve saved expenditures", () => {
  const pool = { id:"training",base:1,perLevel:1,controls:[{rule:"pMind",cost:2},{rule:"pDrill",cost:1}] };
  const make = (pools: typeof pool[]) =>
    createSimulator(buildRulesPackage({ revision:"training",progression:coreProgression,pools },mind,drill));
  const engine = make([pool]);
  const request = { build,entries:[{id:"pMind"},{id:"pDrill"}],spent:{training:2} };
  expect(engine.resolve(request,"pMind").change).toBeUndefined();
  expect(engine.resolve(request,"pDrill").change).toMatchObject({ before:2,after:3 });
  expect(() => make([pool,pool])).toThrow(/duplicate pool/);
  expect(() => make([{...pool,controls:[{rule:"missing",cost:1}]}])).toThrow(/Invalid control/);
});

// Pack grants a situational Knowledge bonus. Each ring has its own daily charge.
test("shared feat effects preserve physical charges and situational skill notes", () => {
  const pack = feat({id:"fPack",name:"Pack",effects:[against("dragons",add(checks.knowledge,insight(2)))]});
  const engine = createSimulator(buildRulesPackage({revision:"rings",progression:coreProgression},
    catalog({name:"Test",records:[pack]})));
  const items = ["a","b"].map(instance => ({instance,location:"equipped" as const,rule:"fPack",id:"ring",weight:0,
    charges:{maximum:1,cost:1,recovery:"daily" as const}}));
  for (const feat of [[],["fPack"]]) for (const order of [items,[...items].reverse()]) {
    const request = {build:{...build,levels:[{class:"Warrior",choices:{feat}}]},entries:[],
      equipment:{size:"medium" as const,items:order},spent:{a:1,b:0}};
    const result = engine.evaluate(request);
    expect(result.diagnostics.some(d => d.message === "Duplicate feat")).toBe(false);
    expect(result.entries[feat[0] ?? "a"]?.id).toBe("fPack");
    expect(engine.resolve(request,"a").reasons).toEqual(["Insufficient uses"]);
    expect(engine.resolve(request,"b").change).toMatchObject({pool:"b",before:0,after:1});
    expect(engine.rest(request).next!.spent!.a).toBe(1);
    expect(engine.rest(request,{newDay:true,interrupted:true}).next!.spent!.a).toBe(0);
    expect(engine.check(request,"skKnowLoc",{dc:10}).notes.map(n => n.target)).toEqual(["AllKnow"]);
    expect(engine.check(request,"skPercep").notes).toEqual([]);
    const hurt = {...request,health:{hp:-3,maximum:8,constitution:10}};
    expect(engine.evaluate(hurt).checks.skPercep!.available).toBe(false);
    expect(engine.check(hurt,"skPercep").reasons).toEqual(["Cannot act while dying"]);
  }
  const classic = engine.evaluate({character:{scores},entries:[],compatibility:"heroLab",equipment:{size:"medium",items}});
  expect(classic.entries.a?.id).toBe("fPack");
  expect(classic.entries.b?.id).toBe("fPack");
});

// Companion import contract. Only equivalent, active copies can share the ring's +2 bonus.
test("worn feat aliases apply to imports and custom controls, never to different choices", () => {
  const choice = choose(hero.skills);
  const engine = createSimulator(buildRulesPackage({revision:"aliases",progression:coreProgression},mind,catalog({name:"Rings",records:[
    feat({id:"fPack",name:"Pack",grants:["pMind"]}),
    feat({id:"fRing",name:"Ring",effects:[add(checks.will,insight(2))]}),
    feat({id:"fMenu",name:"Menu",inputs:[choice],effects:[add(skillBonus(choice),3)]}),
  ]})));
  const ring = (instance:string,rule="fRing") => ({instance,rule,id:"ring",location:"equipped" as const,weight:0});
  const character = {scores,saves:{svWill:0},skills:{skStealth:{base:0}}};
  const imported = {svWill:{value:2,includes:["b"]}};
  for (const items of [[ring("b"),ring("a")],[ring("b"),ring("c")],[ring("b")]]) {
    const request = {character,entries:items.length === 1 ? [{id:"fRing"}] : [],imported,
      equipment:{size:"medium" as const,items},resources:[{id:"staff",maximum:3,spent:0}],
      controls:[{instance:"b",pool:"staff",cost:1}]};
    expect(engine.evaluate(request).totals.svWill!.status).toBe("imported");
    expect(engine.resolve(request,"b").change?.after).toBe(1);
  }
  const equipment = {size:"medium" as const,items:[ring("a")]};
  expect(engine.evaluate({character,entries:[],equipment,imported}).totals.svWill!.status).toBe("unresolved");
  const disabled = {id:"fRing",tags:["Helper.FtDisable"]};
  expect(engine.evaluate({character,entries:[disabled],equipment}).totals.svWill!.value).toBe(2);
  const selected = engine.evaluate({character,entries:[{id:"fMenu",menus:["skStealth"]}],
    equipment:{size:"medium",items:[ring("a","fMenu")]}});
  expect(selected.diagnostics.some(d => d.message === "Duplicate feat")).toBe(true);
  // Menu picks can conflict, but the charge is physical and Mind still grants +4 INT.
  for (const entry of [{id:"fMenu",menus:["skStealth"]},{id:"fRing",fields:{pIsOn:1}}]) {
    const item = {...ring("a",entry.id),permanentFromLevel:1,charges:{maximum:3,cost:1}};
    const request = {build:{scores,speed:30,levels:[{class:"Wizard"}]},equipment:{size:"medium" as const,items:[item]},
      entries:[{...entry,permanentFromLevel:1},{id:"pMind",permanentFromLevel:1}]};
    expect(engine.resolve(request,"a").change?.after).toBe(1);
    const sheet = engine.evaluate(request);
    expect(sheet.advancement).toMatchObject({permanentScores:{aINT:14},ranks:4,issues:[]});
    expect(sheet.diagnostics.some(d => d.message === "Duplicate feat")).toBe(entry.id === "fMenu");
    const classic = engine.evaluate({...request,compatibility:"heroLab"});
    expect(classic.advancement).toMatchObject({permanentScores:{aINT:14},ranks:4,issues:[]});
    expect(classic.entries.a?.id).toBe(entry.id);
  }
  for (const id of ["a","c"]) {
    const items = [ring("b","fPack"),ring(id,"fPack")];
    const request = {character:{scores,skills:{skKnowArc:{base:0,ability:"aINT" as const}}},entries:[],
      equipment:{size:"medium" as const,items},imported:{skKnowArc:{value:2,includes:["b/pMind"]}}};
    expect(engine.evaluate(request).totals.skKnowArc!.status).toBe("imported");
    expect(engine.evaluate({...request,equipment:{...request.equipment,items:items.slice(1)}})
      .totals.skKnowArc!.status).toBe("unresolved");
  }
});

// Companion import and payment contract. A physical charge does not prove the
// item supplied the bonus when the character already has a different selection.
test("only equivalent worn picks can support saved totals", () => {
  const choice = choose(hero.skills);
  const engine = createSimulator(buildRulesPackage({revision:"custom"},catalog({name:"Rings",records:[
    feat({id:"fRing",name:"Ring",effects:[add(checks.will,2)]}),
    feat({id:"fMenu",name:"Menu",inputs:[choice],effects:[add(skillBonus(choice),3)]}),
  ]})));
  const character = {scores,saves:{svWill:0},skills:{skStealth:{base:0},skClimb:{base:0}}};
  const ring = {id:"ring",instance:"a",weight:0,location:"equipped" as const,charges:{maximum:1,cost:1}};
  const saved = {value:3,includes:["a"]};
  const request = {character,imported:{skClimb:saved},equipment:{size:"medium" as const,items:[{...ring,rule:"fMenu"}]}};
  for (const menus of [["skStealth"],["skMissing"]]) {
    const user = {...request,entries:[{id:"fMenu",menus}]};
    expect(engine.evaluate(user).totals.skClimb).toMatchObject({status:"unresolved",lastKnown:3});
    expect(engine.resolve(user,"a").change?.after).toBe(1);
  }
  expect(engine.evaluate({...request,entries:[],equipment:{size:"medium",items:[ring]}}).totals.skClimb!.status)
    .toBe("imported");
  for (const extra of [{fields:{abilActive:1}},{fields:{gIsEquip:0}},{tags:["Helper.ShowSpec"]}]) {
    const result = engine.evaluate({character,entries:[{id:"fRing",...extra}],imported:{svWill:saved},
      equipment:{size:"medium",items:[{...ring,rule:"fRing"}]}});
    expect(result.diagnostics.some(d => d.message === "Duplicate feat")).toBe(true);
    expect(result.totals.svWill!.status).toBe("unresolved");
  }
});

// Grant paths follow the two links in this catalog. A real entry with the
// same path still has its own independent identity.
test("nested worn grants share imports without overwriting actual picks", () => {
  const engine = createSimulator(buildRulesPackage({revision:"child"},catalog({name:"Chain",records:[
    feat({id:"fPack",name:"Grant",grants:["raFirst"]}),
    racialAbility({id:"raFirst",name:"First",grants:["pSecond"]}),
  ]}),adjustment({id:"pSecond",name:"Child",effects:[add(checks.will,2)]}),mind));
  const items = ["a","b"].map(instance => ({id:"ring",instance,rule:"fPack",location:"equipped" as const,weight:0}));
  const instance = "b/raFirst/pSecond";
  const request = {character:{scores,saves:{svWill:0},skills:{skKnowArc:{base:0,ability:"aINT" as const}}},
    equipment:{size:"medium" as const,items}};
  const saved = {value:2,includes:[instance]};
  expect(engine.evaluate({...request,entries:[],imported:{svWill:saved}}).totals.svWill!.status).toBe("imported");
  const entries = [{id:"pMind",instance}];
  const result = engine.evaluate({...request,entries,imported:{skKnowArc:saved,svWill:saved}});
  expect(result.totals.skKnowArc!.status).toBe("imported");
  expect(result.totals.svWill!.status).toBe("unresolved");
});

// Core Rulebook, Fighter bravery and armor mastery, Rogue advanced talents.
test("class levels supply automatic defenses but improved evasion requires a choice", () => {
  const armor = {id:"mail",instance:"mail",location:"equipped" as const,weight:0,
    defense:{kind:"light" as const,bonus:3,checkPenalty:0,failure:0}};
  const equipment = {size:"medium" as const,items:[armor]};
  const supplied = api.evaluate({character:{scores,classes:{Fighter:19}},entries:[],equipment});
  expect(supplied.defenses).toMatchObject({bravery:5,armorMastery:5});
  const levels = Array.from({length:19},() => ({class:"Fighter",roll:4}));
  expect(api.evaluate({build:{...build,levels},entries:[],equipment}).defenses).toMatchObject({bravery:5,armorMastery:5});
  const rogue = Array.from({length:10},(_,i) => ({class:"Rogue",roll:4,
    ...(i===9 && {choices:{rogueTalent:["improvedEvasion"]}})}));
  expect(api.evaluate({build:{...build,levels:rogue},entries:[]}).defenses.improvedEvasion).toBeUndefined();
  expect(api.evaluate({build:{...build,levels:rogue},entries:[],equipment}).defenses.improvedEvasion).toBe(true);
  expect(api.evaluate({character:{scores,classes:{Rogue:10}},entries:[]}).defenses.improvedEvasion).toBeUndefined();
  const plate = {...armor,defense:{...armor.defense,kind:"heavy" as const}};
  for (const stats of [scores,{aDEX:10}]) {
    const user = {character:{scores:stats,classes:{Rogue:10}},entries:[]};
    expect(api.evaluate({...user,equipment:{size:"medium",items:[plate]}}).defenses.improvedEvasion).toBe(false);
    expect(api.evaluate({...user,equipment:{size:"medium",items:[]}}).defenses.improvedEvasion).toBeUndefined();
    const medium = {...armor,defense:{...armor.defense,kind:"medium" as const}};
    expect(api.evaluate({...user,equipment:{size:"medium",items:[medium]}}).defenses.improvedEvasion).toBe(false);
  }
  const user = {character:{scores,classes:{Rogue:10}},entries:[]};
  for (const weight of [1,500]) {
    const stowed = {...plate,weight,location:"stowed" as const};
    const result = api.evaluate({...user,equipment:{size:"medium",items:[stowed]}});
    expect(result.defenses.improvedEvasion).toBe(weight === 1 ? undefined : false);
  }
});

// Each iteration in this program tests one independent stop condition before the write.
test("range and pick iterations retain only their own guard", () => {
  const ix = p.local("ix");
  const body = [p.stopIf(p.lt(1,0)),p.bonus("resistance",p.child("svWill"),1)];
  const loop = feat({id:"fLoop",name:"Loop",programs:[
    p.on("display",[p.declare(ix),p.range(ix,1,2,body),p.forEachPick("BaseAttr",body)]),
  ]});
  const engine = createSimulator(buildRulesPackage({revision:"loop"},catalog({name:"Test",records:[loop]})));
  const sheet = engine.evaluate({character:{scores,saves:{svWill:0}},entries:[{id:"fLoop"}]});
  expect(sheet.totals.svWill!.sources.map(s => s.conditions?.length)).toEqual([1,1,1,1,1,1,1,1]);
});
