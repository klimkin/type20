import { expect,test } from "bun:test";
import { createSimulator,type Build,type Caster } from "type20/simulator";
import { buildRulesPackage } from "type20/simulator/build";
import { coreProgression,coreSpells } from "type20/simulator/core";
import { add,catalog,checks,feat } from "type20/pf1";

const api = createSimulator(buildRulesPackage({revision:"history",progression:coreProgression,spells:coreSpells},
  catalog({name:"History",records:[feat({id:"fGuard",name:"Guard",toggle:true,effects:[add(checks.will,2)]})]})));
const scores = {aSTR:10,aCON:10,aDEX:10,aINT:18,aWIS:16,aCHA:14};
const build = (count:number,career = "Wizard"):Build => ({scores,speed:30,concentration:0,
  levels:Array.from({length:count},() => ({class:career,roll:4}))});
const book = {id:"source",spells:["protectionFromEvil"],pages:100,accessible:true};
const wizard:Caster = {id:"mage",class:"Wizard",preparations:[],books:[book,{...book,id:"empty",spells:[]}]};
const ward = {id:"ward",spell:"protectionFromEvil",slots:["1:1"]};
const cast = {instance:"ward",via:{kind:"prepared" as const,id:"ward"},targets:["pc"]};

// Core Wizard caster level, concentration, Protection from Evil (one minute/level).
test("saved proposals preserve overrides and new casts follow level changes in either direction", () => {
  for (const override of [undefined,2]) {
    const caster = override ? {...wizard,casterLevel:override} : wizard;
    const request = {build:build(1),entries:[],timeline:{target:"pc",effects:[]}};
    const study = api.spells(request,caster).prepare([ward],{mode:"later",minutes:60,quiet:true});
    const saved:Caster = JSON.parse(JSON.stringify(study.proposed));
    expect(saved.casterLevel).toBe(override);
    expect(saved.actor).toBeUndefined();
    const original = api.spells(request,saved).cast(cast);
    const raised = api.preview({...request,casters:[saved],timeline:{target:"pc",effects:original.effects}},build(3));
    const mage = api.spells(raised.next,raised.next.casters![0]!);
    expect(mage.cast(cast)).toMatchObject({available:true,casterLevel:override ?? 3,
      concentration:override ? 6 : 7,resistanceCheck:override ?? 3,duration:override ? 20 : 30});
    expect(raised.next.timeline!.effects[0]!.remaining).toBe(override ? 20 : 10);
    const replacement = mage.replace("empty","ward").proposed!;
    expect(replacement.casterLevel).toBe(override);
    expect(replacement.preparations[0]!.spent).toBe(true);
    const learned = mage.learn("source",{3:["scorchingRay","obscuringMist"]}).proposed!;
    expect(learned.casterLevel).toBe(override);
    const down = api.preview({...raised.next,casters:[learned]},build(1));
    expect(api.spells(down.next,learned).cast(cast).duration).toBe(override ? 20 : 10);
    expect(down.conflicts.some(c => c.field === "learned/3")).toBe(true);
    expect(down.next.casters![0]!.books![0]!.spells).toEqual([...book.spells,"scorchingRay","obscuringMist"]);
    expect(api.preview(down.next,build(3)).conflicts.filter(c => c.field.startsWith("learned/"))).toEqual([]);
  }
});

// Core Wizard, spellbooks. An earned spell must be eligible at the original wizard level.
test("preview checks missing levels, ability, duplicate claims and counts without removing independent spells", () => {
  const caster = {...wizard,learned:{3:["scorchingRay","obscuringMist"]}};
  const request = {entries:[],build:build(3),casters:[caster]};
  for (const next of [build(1,"Warrior"),{...build(3),scores:{...scores,aINT:11}}])
    expect(api.preview(request,next).conflicts.some(c => c.field === "learned/3")).toBe(true);
  const invalid = {...wizard,learned:{2:["light"],3:["light","scorchingRay"]}};
  expect(api.spells(request,invalid).learningIssues.map(i => i.level)).toEqual(["2","3"]);
});

// Core Wizard, Spells and Spellbooks. Scorching Ray needs Int 12 at
// Wizard 3. The character's fourth level raises Intelligence from 11 to 12.
test("free spell choices follow the wizard level in a multiclass history", () => {
  const picks = {3:["scorchingRay","obscuringMist"]};
  const plan = (classes:string[]):Build => ({
    ...build(7),scores:{...scores,aINT:11},
    levels:classes.map((id,i) => ({class:id,roll:4,...(i === 3 && {increase:"aINT" as const})})),
  });
  const early = plan(["Wizard","Wizard","Wizard","Warrior","Warrior","Warrior","Warrior"]);
  const late = plan(["Warrior","Warrior","Warrior","Warrior","Wizard","Wizard","Wizard"]);
  const mixed = plan(["Wizard","Warrior","Wizard","Wizard","Warrior","Warrior","Warrior"]);
  const initial = {entries:[],build:late};
  const saved = api.spells(initial,wizard).learn("source",picks).proposed!;
  expect(saved.learned).toEqual(picks);
  for (const next of [late,mixed,early]) {
    const preview = api.preview({...initial,casters:[saved]},next);
    expect(preview.conflicts.filter(c => c.field === "learned/3")).toHaveLength(next === early ? 1 : 0);
    expect(api.spells(preview.next,saved).learning[2]!.intelligence).toBe(next === early ? 11 : 12);
  }
});

// Core Cleric, Spontaneous Casting. An orison in a higher slot is still an orison.
test("only non-orison, non-domain preparations can be converted", () => {
  for (const [spell,slot,legal] of [["light","0:1",false],["light","1:1",false],
    [ward.spell,"1:domain",false],[ward.spell,"1:1",true]] as const) {
    const priest = api.spells({build:build(1,"Cleric"),entries:[]},{id:"c",class:"Cleric",domains:["good"],
      polarity:"positive",preparations:[{...ward,spell,slots:[slot]}]});
    expect(priest.preparationIssues).toEqual([]);
    const result = priest.cast({...cast,via:{...cast.via,convert:"cureLightWounds"}});
    expect(result.available).toBe(legal);
    expect(result.costs).toHaveLength(Number(legal));
  }
});

// Guard grants Will +2 when active. Core Warrior 1 has base Will 0 and Wisdom 16 adds 3.
test("learned switches attach to the accepted feat only", () => {
  const pc:Build = {...build(1),levels:[{class:"Warrior",choices:{feat:["fGuard"]}}]};
  for (const on of [true,false]) {
    const request = {build:{...pc,featSwitches:{fGuard:on}},entries:[]};
    const result = api.evaluate(JSON.parse(JSON.stringify(request)));
    expect(result.advancement!.issues).toEqual([]);
    expect(result.totals.svWill!.value).toBe(on ? 5 : 3);
    expect(result.entries.fGuard!.abilActive).toBe(Number(on));
    expect(api.preview(request,{...build(1),races:["rUnknown"],featSwitches:{fGuard:on}})
      .issues.map(i => i.field)).toEqual(["race","featSwitches"]);
  }
});

// Core Wizard, Spells Gained at a New Level. A level 2 spell needs
// Intelligence 12 at the time of the choice. A later level cannot revoke it.
test("only explicitly overridden learning scores persist with the claim", () => {
  const low = {...build(3),scores:{...scores,aINT:11}};
  const pc = {build:low,entries:[]};
  const saved = api.spells(pc,{...wizard,capacityScores:{aINT:14}})
    .learn("source",{3:["scorchingRay","obscuringMist"]}).proposed!;
  expect(saved.learningOverrides).toEqual({3:14});
  const caster:Caster = JSON.parse(JSON.stringify({...saved,capacityScores:undefined}));
  for (const career of ["Wizard","Warrior"]) {
    const next = {...low,levels:[...low.levels,{class:career,roll:4}]};
    expect(api.preview({...pc,casters:[caster]},next).conflicts.filter(c => c.field === "learned/3")).toEqual([]);
    expect(api.spells({build:next,entries:[]},caster).learning[2]!.intelligence).toBe(14);
  }
});

// Core Wizard, Spells Gained at a New Level. Today's headband cannot
// change a past choice or excuse an invalid choice in the replayed build.
test("ordinary claims ignore later capacity overrides and supplied characters keep their learning score", () => {
  const picks = {3:["scorchingRay","obscuringMist"]};
  const normal = api.spells({entries:[],build:build(3)},wizard).learn("source",picks).proposed!;
  expect(normal.learningOverrides).toBeUndefined();
  for (const n of [3,4]) {
    const pc = {entries:[],build:build(n)};
    expect(api.spells(pc,{...normal,capacityScores:{aINT:11}}).learningIssues).toEqual([]);
    const low = {...pc,build:{...pc.build,scores:{...scores,aINT:11}}};
    expect(api.spells(low,{...normal,capacityScores:{aINT:14}}).learningIssues).toHaveLength(1);
  }
  const request = {entries:[],character:{scores,classes:{Wizard:3}}};
  for (const caster of [wizard,{...wizard,capacityScores:{aINT:14}}]) {
    const saved = api.spells(request,caster).learn("source",picks).proposed!;
    expect(saved.learningOverrides).toEqual({3:caster.capacityScores?.aINT ?? scores.aINT});
    expect(api.spells(request,{...saved,capacityScores:{aINT:11}}).learningIssues).toEqual([]);
  }
});

// Core Wizard, a third-level spell requires Intelligence 13. A supplied
// hero's starting Intelligence applies only to the initial choice.
test("older claims use the supplied score and a missing later score stays unknown", () => {
  const pc = {entries:[],character:{scores,classes:{Wizard:5}}};
  const learned = {5:["haste","slow"]};
  const legacy = {...wizard,startingIntelligence:12,learned};
  expect(api.spells(pc,legacy).learningIssues).toEqual([]);
  const missing = {entries:[],character:{classes:{Wizard:5}}};
  expect(api.spells(missing,{...wizard,startingIntelligence:18}).learn("source",learned).proposed).toBeUndefined();
  expect(api.spells(missing,legacy).learningIssues).toHaveLength(1);
});

// Core Wizard, Spellbooks. Starting cantrips exclude opposition schools.
test("automatic cantrips cannot be claimed again even after book loss", () => {
  const picks = {2:["light","obscuringMist"]};
  const pc = {build:build(2),entries:[]};
  expect(api.spells(pc,wizard).learn("source",picks).reasons).toContain("Already learned light");
  expect(api.spells(pc,{...wizard,learned:picks}).learningIssues).toEqual([{level:"2",message:"Already learned light"}]);
  const specialist = {...wizard,school:"divination",opposition:["evocation","illusion"]};
  const saved = api.spells(pc,specialist).learn("source",picks).proposed!;
  expect(saved.learned).toEqual(picks);
  expect(api.spells(pc,saved).learningIssues).toEqual([]);
});

// Simulator save contract. Derived build choices belong to the build.
test("preparation keeps derived school, bond and domains out of the saved caster", () => {
  const study = {mode:"later",minutes:60,quiet:true} as const;
  const choices = {school:["universalist"],bond:["object"]};
  const mage = api.spells({entries:[],build:{...build(1),levels:[{class:"Wizard",choices}]}},wizard);
  expect(mage.prepare([ward],study).proposed).toEqual({...wizard,preparations:[ward]});
  const cleric:Caster = {id:"c",class:"Cleric",preparations:[]};
  const priest = api.spells({entries:[],build:{...build(1),
    levels:[{class:"Cleric",choices:{domain:["air","knowledge"]}}]}},cleric);
  expect(priest.prepare([ward],study).proposed).toEqual({...cleric,preparations:[ward]});
});

// Guard is off by default. The switch must not change worn-feat sharing when off.
test("explicitly switching off a learned feat is equivalent to its default", () => {
  const pc:Build = {...build(1),levels:[{class:"Warrior",choices:{feat:["fGuard"]}}]};
  const request = {entries:[],equipment:{size:"medium",items:[
    {id:"ring",instance:"ring",location:"equipped",weight:1,rule:"fGuard"}]}} as const;
  const off = api.evaluate({...request,build:{...pc,featSwitches:{fGuard:false}}});
  expect(off.diagnostics).toEqual(api.evaluate({...request,build:pc}).diagnostics);
  expect(off.totals.svWill!.value).toBe(3);
});
