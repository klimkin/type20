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
