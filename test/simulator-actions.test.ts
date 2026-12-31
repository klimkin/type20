import {expect,test} from "bun:test";
import {baseAttack,classLevels,hasRecord,skillRanks,skills} from "type20/pf1";
import { createSimulator, deliver, dismiss, elapse, interrupt, type Cast, type Caster, type Request, type Level } from "type20/simulator";
import { buildRulesPackage } from "type20/simulator/build";
import { coreProgression, coreSpells } from "type20/simulator/core";
import {abilityScore,above,add,all,any,atLeast,catalog,checks,feat,hasFeat,prerequisite,metamagicFeat,totalOf} from "type20/pf1";

const old = feat({id:"fOld",name:"Old"});
const spells = { ...coreSpells,
  costly:{school:"abjuration",levels:{Wizard:1},components:{somatic:true,materialGP:25,focusGP:50}} };
const api = createSimulator(buildRulesPackage({revision:"actions",spells,
  metamagicEffects:{mmStill:"still",mmSilent:"silent",mmFast:"quicken",mmHigh:"heighten"},
  progression:{...coreProgression,featCategories:{combatFeat:["fOld","fNew","fNeeds"]}}},
  catalog({name:"Training",records:[old,feat({id:"fNew",name:"New"}),
    feat({id:"fNeeds",name:"Needs",requirements:[prerequisite("Requires Old",hasFeat(old))]}),
    ...["Still","Silent","Fast","High"].map(name => metamagicFeat({id:"f"+name,name,
      modifier:{id:"mm"+name,label:name,slotIncrease:name === "Fast" ? 4 : 1}}))]})));
const scores = {aSTR:10,aDEX:10,aCON:10,aINT:18,aWIS:16,aCHA:14};
const pc:Request = {character:{scores,classes:{Wizard:9,Cleric:3}},entries:[]};
const armor:Request = {...pc,equipment:{size:"medium",items:[{id:"mail",instance:"mail",weight:2,
  location:"equipped",defense:{kind:"heavy",failure:35,bonus:8,checkPenalty:-6,proficient:true}}]}};
const via = {kind:"prepared",id:"test"} as const;
function use(spell:string, slot=1, request=pc, metamagic:string[]=[]) {
  return api.spells(request,{id:"w",class:"Wizard",preparations:[{id:"test",spell,slots:[slot+":1"],metamagic}]}).cast;
}
const ward:Cast = {instance:"ward",via,targets:["pc"]};
const cleric:Caster = {id:"c",class:"Cleric",polarity:"positive",preparations:[],selectiveChannel:true};
function train(from:string,to:string,other?:string,last="Fighter") {
  const levels:Level[] = [{class:"Fighter",choices:{combatFeat:["fOld"]}},{class:"Fighter"},
    {class:"Fighter",...(other && {choices:{feat:[other]}})},{class:last,replaceCombatFeat:{from,to}}];
  return api.evaluate({build:{levels,scores,speed:30},entries:[]}).advancement!;
}

// Simulator input contract. Wizard 1 and Rogue 2 with Con 10 have
// 6+4+4 maximum HP. Protection from Evil needs V, S and M for a wizard.
test("omitted gear and health stay unknown and complete play requires confirmation", () => {
  const request:Request = {build:{scores,speed:30,levels:[{class:"Wizard"},{class:"Rogue",roll:4},
    {class:"Rogue",roll:4}]},entries:[]};
  const preview = api.evaluate(request);
  expect(preview.context.missing).toEqual(["equipment","health"]);
  expect(preview.health).toBeUndefined();
  expect(preview.maximumHP).toBe(14);
  expect(preview.defenses.evasion).toBeUndefined();
  expect(preview.totals.ac!.equipmentOmitted).toBe(true);
  expect(use("protectionFromEvil",1,request)(ward).unconfirmed).toContain("free hand");
  expect(api.rest(request).next!.health).toBeUndefined();
  const equipment = {size:"medium" as const,items:[]};
  const strict = {...request,requireComplete:true};
  expect(api.evaluate(strict).totals.ac!.status).toBe("unresolved");
  // An unknown loadout can also change saves, damage or mental skills
  // through an item rule, including on a saved snapshot.
  for (const id of ["svWill","Damage","skSpellcr"]) {
    expect(preview.totals[id]!.equipmentOmitted).toBe(true);
    expect(api.evaluate(strict).totals[id]!.status).toBe("unresolved");
    const imported = {[id]:{value:5,includes:[]}};
    expect(api.evaluate({...request,imported}).totals[id]!.status).toBe("imported");
    expect(api.evaluate({...strict,imported}).totals[id]).toMatchObject({status:"unresolved",lastKnown:5});
    expect(api.evaluate({...strict,equipment,imported}).totals[id]!.status).toBe("imported");
  }
  for (const incomplete of [strict,{...strict,equipment},{...strict,healthUnrestricted:true as const}]) {
    expect(use("protectionFromEvil",1,incomplete)(ward)).toMatchObject({available:false,costs:[],effects:[]});
    expect(api.check(incomplete,"skStealth",{die:12}).total).toBeUndefined();
    expect(api.rest(incomplete).next).toBeUndefined();
  }
  const ready = {...strict,equipment,healthUnrestricted:true as const};
  expect(api.evaluate(ready).defenses.evasion).toBe(true);
  const cast = use("protectionFromEvil",1,ready);
  expect(cast(ward)).toMatchObject({unconfirmed:["speech","component pouch"],available:false,costs:[]});
  const attempt = {...ward,components:{speech:true,pouch:true}};
  expect(cast(attempt)).toMatchObject({available:true,context:{missing:[],health:"unrestricted"}});
  const hurt = {...ready,health:{hp:-2,maximum:14,constitution:10}};
  expect(use("protectionFromEvil",1,hurt)(attempt).costs).toEqual([]);
  expect(api.evaluate(hurt).context.health).toBe("supplied");
});

// Core Magic, Concentration and Components. Core Equipment, Arcane Spell Failure.
// Wizard 9, Int 18 has +13. The ward needs DC 17 and the mail fails on 01–35.
test("unanswered checks preserve the preparation and failed attempts lose it", () => {
  const cast = use("protectionFromEvil",1,armor);
  const cost = [{source:"w",kind:"slot",id:"test"}];
  expect(cast(ward)).toMatchObject({available:false,costs:[],effects:[],checks:[{dc:36}]});
  expect(cast({...ward,failureRoll:35})).toMatchObject({failed:"arcane spell failure",costs:cost,effects:[]});
  expect(cast({...ward,failureRoll:36}).effects).toHaveLength(1);
  expect(cast({...ward,defensive:true})).toMatchObject({costs:[],checks:[{dc:17,modifier:13}]});
  expect(cast({...ward,defensive:true,concentrationRoll:3})).toMatchObject({failed:"defensive casting",costs:cost,effects:[]});
  expect(cast({...ward,defensive:true,concentrationRoll:4,failureRoll:36}).available).toBe(true);
  expect(cast({...ward,failureRoll:101}).costs).toEqual([]);
  for (const components of [{speech:false},{pouch:false},{freeHand:false}])
    expect(cast({...ward,components,failureRoll:36}).costs).toEqual([]);
  expect(use("light",0,armor)(ward).available).toBe(true);
  const divine = api.spells(armor,{...cleric,preparations:[{id:"test",slots:["1:1"],spell:"protectionFromEvil"}]});
  expect(divine.cast(ward).available).toBe(true);
  expect(divine.cast({...ward,components:{divineFocus:false}}).available).toBe(false);
});

// Core Magic, Materials and Focus. The sample costs 25 gp plus a reusable 50 gp focus.
test("priced components require confirmation and only the material is consumed", () => {
  const cast = use("costly");
  expect(cast(ward).decisions).toHaveLength(2);
  expect(cast({...ward,components:{materialGP:24,focusGP:50}}).costs).toEqual([]);
  expect(cast({...ward,components:{materialGP:25,focusGP:49}}).costs).toEqual([]);
  expect(cast({...ward,components:{materialGP:25,focusGP:50}}).costs).toMatchObject([
    {kind:"slot"},{kind:"material",amount:25}]);
  expect(() => buildRulesPackage({revision:"bad",spells:{costly:{...spells.costly,components:{focusGP:-1}}}}))
    .toThrow(/component/);
});

// Core feats Still Spell, Silent Spell and Quicken Spell.
test("prepared modifiers remove individual requirements and use the swift action", () => {
  const modify = (name:string,slot:number) => use("protectionFromEvil",slot,
    {...armor,entries:[{id:"f"+name}]},["mm"+name]);
  expect(modify("Still",2)({...ward,components:{freeHand:false}}).available).toBe(true);
  expect(modify("Silent",2)({...ward,components:{speech:false},failureRoll:36}).available).toBe(true);
  expect(modify("Fast",5)({...ward,failureRoll:36})).toMatchObject({available:true,action:"swift"});
  // Heighten to level two sets DC 19 even in a third-level slot.
  expect(modify("High",3)({...ward,defensive:true}).checks).toMatchObject([{dc:19}]);
});

// Core Magic, Casting Time. The simulator reserves the 25 gp material
// and slot until the caller completes or interrupts this two-round spell.
test("long casting reserves materials with the preparation", () => {
  const rules = buildRulesPackage({revision:"long",spells:{ritual:{...spells.costly,castingTicks:2}}});
  const cast = createSimulator(rules).spells(pc,{id:"w",class:"Wizard",
    preparations:[{id:"test",spell:"ritual",slots:["1:1"]}]}).cast;
  const input = {instance:"ritual",via,components:{materialGP:25,focusGP:50}};
  const costs:import("type20/simulator").Cost[] = [
    {source:"w",kind:"slot",id:"test"},{source:"w",kind:"material",amount:25,id:"ritual"}];
  const started = cast(input);
  expect(started.costs).toEqual([]);
  expect(started.pending?.costs).toEqual(costs);
  const state = {effects:[],pending:started.pending!};
  expect(elapse(state,2).costs).toEqual(costs);
  expect(interrupt(state,"spend").costs).toEqual(costs);
  expect(interrupt(state,"release").costs).toEqual([]);
  expect(cast({...input,defensive:true,concentrationRoll:1})).toMatchObject({available:false,costs});
});

// Core Combat, Holding the Charge. Obscuring Mist has a dismissible duration.
test("a held touch survives a miss and the caster can dismiss only eligible effects", () => {
  const held = use("protectionFromEvil")({instance:"touch",via,hold:true}).held!;
  expect(deliver(held,"ally",false)).toMatchObject({held,effects:[],discharged:false});
  const hit = deliver(held,"ally",true);
  expect(hit.effects).toMatchObject([{instance:"touch",targets:["ally"],remaining:90}]);
  expect(dismiss(hit,"touch","w").proposed).toBeUndefined();
  const mist = use("obscuringMist")({...ward,held});
  expect(mist.releaseHeld).toBe("touch");
  expect(dismiss(mist,"ward","other").proposed).toBeUndefined();
  expect(dismiss(mist,"ward","w").proposed?.effects).toEqual([]);
});

// Core Magic, Counterspells. Haste counters Slow. Dispel Magic checks 11 + opposing CL.
test("countering consumes a spell without applying it, targeted dispels check ownership and level", () => {
  const counter = {spell:"slow",level:3,inRange:true,readied:true};
  const cast = use("haste",3);
  const input = {instance:"counter",via};
  expect(cast({...input,counter})).toMatchObject({checks:[{dc:18}],costs:[]});
  expect(cast({...input,counter:{...counter,identified:true}})).toMatchObject({countered:true,effects:[],costs:[{kind:"slot"}]});
  expect(cast({...input,counter:{...counter,identified:true,readied:false}}).costs).toEqual([]);
  const dispel = use("dispelMagic",3);
  const effect = {instance:"enemy",id:"ward",casterLevel:4,targets:["hero"]};
  expect(dispel({...input,dispel:{effect}})).toMatchObject({checks:[{dc:15,modifier:9}],costs:[]});
  expect(dispel({...input,dispel:{effect,roll:5}})).toMatchObject({dispelled:[],costs:[{kind:"slot"}]});
  expect(dispel({...input,dispel:{effect,roll:6}}).dispelled).toEqual(["enemy"]);
  expect(dispel({...input,dispel:{effect:{...effect,source:"w"}}}).dispelled).toEqual(["enemy"]);
  expect(dispel({...input,counter:{...counter,casterLevel:4,roll:6}}).countered).toBe(true);
});

// Core Cleric, Channel Energy and Selective Channeling. Cleric 3 rolls 2d6.
// A positive burst heals living targets or harms undead within 30 feet.
test("channel applies one burst to the requested recipients", () => {
  const priest = api.spells(pc,cleric);
  const self = {id:"c",kind:"living",distance:0,health:{hp:3,maximum:12,constitution:10}} as const;
  const area = {self:"c",includeSelf:true,holySymbol:true,amount:7,targets:[self,
    {...self,id:"ally",distance:30},{...self,id:"far",distance:31},
    {...self,id:"enemy",kind:"undead" as const,distance:10,saved:true}]};
  expect(priest.channel("heal",{...area,exclude:["ally"]}).targets).toMatchObject([{id:"c",amount:7,health:{hp:10}}]);
  expect(priest.channel("heal",{...area,includeSelf:false}).targets).toMatchObject([{id:"ally"}]);
  // Undead traits: destruction at zero or fewer hit points.
  expect(priest.channel("damage",area).targets).toMatchObject([{id:"enemy",amount:3,condition:"destroyed"}]);
  const enemy = {...self,id:"enemy",kind:"undead" as const,saved:false};
  expect(priest.channel("damage",{...area,includeSelf:false,targets:[enemy]}).targets)
    .toMatchObject([{amount:7,condition:"destroyed",health:{hp:-4}}]);
  const negative = api.spells(pc,{...cleric,polarity:"negative"});
  expect(negative.channel("heal",{...area,includeSelf:false,targets:[{...enemy,health:{...enemy.health,hp:-4}}]})
    .targets).toMatchObject([{amount:0,condition:"destroyed",health:{hp:-4}}]);
  expect(negative.channel("damage",{...area,targets:[{...self,saved:false}]}).targets)
    .toMatchObject([{amount:7,condition:"dying",health:{hp:-4}}]);
  expect(priest.channel("heal",{...area,holySymbol:false}).costs).toEqual([]);
  expect(api.spells(pc,{...cleric,selectiveChannel:false}).channel("heal",{...area,exclude:["ally"]}).costs).toEqual([]);
});

// Core Wizard, Familiar Basics. Use all 14 master HD, Wizard 11 benefits,
// half of 49 maximum hp, master BAB + size + Dex, and the better ranks.
test("familiar abilities use wizard levels while combat statistics use the whole master", () => {
  const character = {scores,bab:6,classes:{Wizard:11,Cleric:3},saves:{svFort:6,svRef:4,svWill:10},
    skills:{skStealth:{ranks:5,base:0}}};
  const stats = api.spells({entries:[],character,health:{maximum:49,hp:9,constitution:10}},
    {id:"w",class:"Wizard",preparations:[],bond:"familiar",familiar:{kind:"cat",withinMile:true,inReach:true,
      base:{dice:1,naturalArmor:1,sizeAttack:2,strength:6,dexterity:16,constitution:10,wisdom:12,ranks:{skClimb:1}}}});
  expect(stats.familiarStats).toMatchObject({effectiveDice:14,intelligence:11,spellResistance:16,scry:false,
    hp:24,melee:11,naturalArmor:7,saves:{svFort:6,svRef:7,svWill:11},ranks:{skClimb:1,skStealth:5}});
  for (const level of [1,2,3,10,11,13,20]) {
    const request = {entries:[],character:{scores,classes:{Wizard:level}}};
    const familiar = api.spells(request,{id:"w",class:"Wizard",bond:"familiar",preparations:[]}).familiarStats!;
    expect(familiar.deliverTouch).toBe(level >= 3);
    expect(familiar.scry).toBe(level >= 13);
    expect(familiar.spellResistance).toBe(level >= 11 ? level+5 : undefined);
  }
});

// Core Fighter, Bonus Feats. Exchange at fighter level four, never trade a prerequisite.
test("fighter exchanges preserve earlier choices on rejection and consume no new feat slot", () => {
  const accepted = train("fOld","fNew");
  expect(accepted.choices.combatFeat).toEqual(["fNew"]);
  expect(accepted.entries).toEqual([{id:"fNew"}]);
  expect(accepted.outstanding).toContainEqual({level:4,field:"combatFeat",remaining:1});
  for (const rejected of [train("fOld","fNeeds"),train("fOld","fNew","fNeeds"),
    train("fOld","fNew",undefined,"Rogue"),train("fNew","fNeeds","fNew")]) {
    expect(rejected.choices.combatFeat).toEqual(["fOld"]);
    expect(rejected.issues.map(issue => issue.field)).toContain("replaceCombatFeat");
  }
});

// Core Rogue, Master Strike. Either save result starts the 24-hour immunity.
test("master strike requires sneak damage and leaves the save and choice to the caller", () => {
  const rogue = {entries:[],character:{scores,classes:{Rogue:20}}};
  const input = {rogue:"r",target:"enemy",sneakDamage:true,immune:false,result:"sleep"} as const;
  expect(api.masterStrike(rogue,input)).toMatchObject({dc:24,resolved:false});
  expect(api.masterStrike(rogue,{...input,saved:false})).toMatchObject({result:"sleep",
    duration:{dice:1,sides:4,unit:"hours"},immunity:{rogue:"r",target:"enemy",hours:24}});
  const saved = api.masterStrike(rogue,{...input,saved:true});
  expect(saved.immunity?.hours).toBe(24);
  expect(saved.result).toBeUndefined();
  expect(api.masterStrike(rogue,{...input,saved:false,immune:true}).resolved).toBe(false);
  expect(api.masterStrike(rogue,{...input,saved:false,sneakDamage:false}).resolved).toBe(false);
});

// Core Combat, Ready. The standard action was spent when readying.
test("a readied counter spends only the spell and still respects incapacitation and pending casts", () => {
  const timeline = {target:"pc",effects:[],used:{standard:true}};
  const request = {...pc,timeline};
  const counter = {spell:"slow",level:3,inRange:true,readied:true,identified:true};
  const respond = (state:Request) => use("haste",3,state)({instance:"a",via,counter});
  expect(respond(request)).toMatchObject({available:true,action:"readied",costs:[{kind:"slot"}]});
  expect(use("dispelMagic",3,request)({instance:"d",via,counter:{...counter,casterLevel:5,roll:7}}))
    .toMatchObject({available:true,action:"readied",countered:true});
  const pending = {instance:"eye",actor:"pc",remaining:1,effects:[],costs:[]};
  expect(respond({...pc,timeline:{...timeline,pending}}).costs).toEqual([]);
  expect(respond({...request,health:{hp:-1,maximum:10,constitution:10}}).costs).toEqual([]);
});

// Core Magic Items, spell trigger and spell completion. Wands require
// speech. Scrolls still require gestures and can fail in arcane armor.
test("devices check activation components and the actor owns the resulting spell", () => {
  const character = {scores,classes:{Wizard:9,Cleric:5},skills:{skUseMagic:{base:3,ranks:9,ability:"aCHA" as const}}};
  const user = {entries:[],character,timeline:{target:"hero",effects:[]}};
  const wand = {id:"wand",kind:"wand",spell:"obscuringMist",casterLevel:1,charges:5,tradition:"Wizard"} as const;
  const scroll = {...wand,id:"scroll",kind:"scroll",deciphered:true} as const;
  const attempt = {instance:"mist",targets:["here"],rolls:{activate:20}};
  const mage = api.spells(user,{id:"w",class:"Wizard",preparations:[]});
  const activate = api.activate(user,wand,attempt);
  // A trigger needs no free hand for gestures. Without a loadout the
  // preview still needs confirmation that a hand can hold the wand.
  for (const freeHand of [false,true]) {
    const preview = api.activate(user,wand,{...attempt,components:{freeHand,speech:true}});
    expect(preview.unconfirmed).toEqual(freeHand ? [] : ["free hand"]);
  }
  for (const result of [activate,mage.cast({...attempt,via:{kind:"item",item:wand}})]) {
    expect(result.effects[0]?.source).toBe("hero");
    expect(dismiss(result,"mist","hero").proposed?.effects).toEqual([]);
    expect(dismiss(result,"mist","wand").proposed).toBeUndefined();
    const priest = api.spells(user,{...cleric,preparations:[{id:"test",spell:"dispelMagic",slots:["3:1"]}]});
    expect(priest.cast({instance:"d",via,dispel:{effect:result.effects[0]!}}).dispelled).toEqual(["mist"]);
  }
  for (const item of [wand,scroll]) {
    const silent = {...attempt,components:{speech:false}};
    expect(api.activate(user,item,silent).costs).toEqual([]);
    expect(mage.cast({...silent,via:{kind:"item",item}}).costs).toEqual([]);
    const occupied = {...attempt,components:{freeHand:false}};
    expect(api.activate(user,item,occupied).available).toBe(item.kind === "wand");
    expect(mage.cast({...occupied,via:{kind:"item",item}}).available).toBe(item.kind === "wand");
  }
  const armored = {...user,equipment:armor.equipment!};
  expect(api.activate(armored,wand,attempt).available).toBe(true);
  expect(api.activate(armored,scroll,attempt).costs).toEqual([]);
  expect(api.activate(armored,scroll,{...attempt,failureRoll:35})).toMatchObject({
    failed:"arcane spell failure",costs:[{kind:"scroll"}],effects:[]});
});

// Paizo Core FAQ, releasing and re-grasping a two-handed weapon.
test("a caster may briefly let go of a staff but needs a free hand between two weapons", () => {
  const weapon = {dice:1,sides:6,critical:2,grip:"two" as const,proficient:true};
  const staff = {id:"staff",instance:"staff",location:"equipped" as const,weight:4,weapon};
  const sword = {...staff,id:"sword",weapon:{...weapon,grip:"one" as const}};
  const cast = (items:NonNullable<Request["equipment"]>["items"]) =>
    use("protectionFromEvil",1,{...pc,equipment:{size:"medium",items}});
  expect(cast([staff])(ward).available).toBe(true);
  expect(cast([staff])({...ward,components:{freeHand:false}}).available).toBe(false);
  expect(cast([sword,{...sword,instance:"off"}])(ward).available).toBe(false);
  // Core Magic Items, Wands. A trigger needs no gesture but the user must hold the wand.
  const item = {id:"wand",kind:"wand",spell:"obscuringMist",casterLevel:1,charges:1,tradition:"Wizard"} as const;
  for (const items of [[sword],[sword,{...sword,instance:"off"}]]) {
    const request = {entries:[],equipment:{size:"medium" as const,items},
      character:{scores,classes:{Wizard:1},skills:{skUseMagic:{base:3,ranks:9,ability:"aCHA" as const}}}};
    const wizard = api.spells(request,{id:"w",class:"Wizard",preparations:[]});
    expect(wizard.cast({...ward,via:{kind:"item",item}}).available).toBe(items.length === 1);
    expect(api.activate(request,item,{instance:"m",targets:["here"],rolls:{activate:20}}).available).toBe(items.length === 1);
    const occupied = (second:NonNullable<Request["equipment"]>["items"][number],freeHand?:boolean) => {
      const user = {...request,equipment:{...request.equipment,items:[sword,second]}};
      const attempt = {...ward,components:freeHand === undefined ? {} : {freeHand}};
      return [api.spells(user,{id:"w",class:"Wizard",preparations:[]}).cast({...attempt,via:{kind:"item",item}}).available,
        api.activate(user,item,{...attempt,rolls:{activate:20}}).available];
    };
    const shield = {instance:"shield",id:"shield",location:"equipped",weight:2,
      defense:{kind:"shield",bonus:1,failure:5,checkPenalty:-1,proficient:true}} as const;
    expect(occupied(shield)).toEqual([false,false]);
    expect(occupied(shield,false)).toEqual([false,false]);
    expect(occupied(shield,true)).toEqual([true,true]);
    expect(occupied({...sword,instance:"wand"},false)).toEqual([true,true]);
  }
});

// Core Fighter, Bonus Feats. Either was already satisfied by Other before Old was learned.
test("the retained alternative satisfies a disjunctive prerequisite after exchange", () => {
  const other = feat({id:"fOther",name:"Other"});
  const either = feat({id:"fEither",name:"Either",
    requirements:[prerequisite("Old or Other",any(hasFeat(old),hasFeat(other)))]});
  const rules = buildRulesPackage({revision:"exchange",progression:{...coreProgression,
    featCategories:{combatFeat:["fOld","fNew","fEither"]}}},catalog({name:"Choice",records:[
    other,either,old,feat({id:"fNew",name:"New"})]}));
  const levels = [{class:"Fighter",choices:{feat:["fOther"],combatFeat:["fEither"]}},
    {class:"Fighter",choices:{combatFeat:["fOld"]}},{class:"Fighter"},
    {class:"Fighter",replaceCombatFeat:{from:"fOld",to:"fNew"}}];
  const result = createSimulator(rules).evaluate({entries:[],build:{scores,speed:30,levels}}).advancement!;
  expect(result.issues).toEqual([]);
  expect(result.choices.combatFeat).toEqual(["fEither","fNew"]);
});

// Core Fighter, Bonus Feats. A prerequisite used when learning Both still
// counts after a Strength loss. A separate Will check cannot create a dependency.
test("exchange checks the original qualification and isolates unrelated missing totals", () => {
  const strength = abilityScore("STR");
  const will = above(totalOf(checks.will),3);
  const rules = buildRulesPackage({revision:"history",progression:{...coreProgression,
    featCategories:{combatFeat:["fOld","fNew","fBoth"]}}},catalog({name:"Training",records:[
    old,feat({id:"fNew",name:"New"}),feat({id:"fDrain",name:"Drain",effects:[add(strength,-4)]}),
    feat({id:"fBoth",name:"Both",requirements:[prerequisite("Both",all(hasFeat(old),atLeast(strength,13)))]}),
    feat({id:"fOdd",name:"Odd",requirements:[prerequisite("Will",will)]}),
    feat({id:"fLinked",name:"Linked",requirements:[prerequisite("Linked",all(will,hasFeat(old)))]}),
  ]}));
  const run = (id:string, second?:string) => {
    const levels:Level[] = [{class:"Fighter",choices:{combatFeat:["fOld"]}},
      {class:"Fighter",...(second && {choices:{combatFeat:[second]}})},{class:"Fighter"},
      {class:"Fighter",replaceCombatFeat:{from:"fOld",to:"fNew"}}];
    return createSimulator(rules).evaluate({entries:[{id,permanentFromLevel:3}],
      build:{levels,scores:{...scores,aSTR:13},speed:30}}).advancement!;
  };
  expect(run("fOdd").choices.combatFeat).toEqual(["fNew"]);
  expect(run("fLinked").choices.combatFeat).toEqual(["fOld"]);
  const drained = run("fDrain","fBoth");
  expect(drained.permanentScores.aSTR).toBe(9);
  expect(drained.choices.combatFeat).toEqual(["fOld","fBoth"]);
});

// Core Fighter, Bonus Feats. Only alternatives available when a feat
// qualified can release a prerequisite. Class grants skip qualification.
test("both feat predicates, class and skill thresholds and automatic grants replay at exchange", () => {
  const other = feat({id:"fOther",name:"Other"});
  const requires = (id:string,condition:Parameters<typeof prerequisite>[1]) =>
    feat({id,name:id,requirements:[prerequisite(id,condition)]});
  const records = [old,other,feat({id:"fNew",name:"New"}),feat({id:"fSpare",name:"Spare"}),
    requires("fRecord",hasRecord(old)),
    requires("fClass",any(hasFeat(old),atLeast(classLevels("Fighter"),4))),
    requires("fRank",any(hasFeat(old),atLeast(skillRanks(skills.climb),4))),
    requires("fLate",any(hasRecord(old),hasFeat(other))),
    requires("fEarlier",any(hasFeat(old),atLeast(classLevels("Fighter"),8))),
    requires("fGrant",all(hasFeat(old),atLeast(baseAttack,11)))];
  const progression = {...coreProgression,featureRules:{bravery:"fGrant"},featCategories:{
    combatFeat:["fOld","fNew","fRecord","fClass","fRank","fLate","fEarlier","fSpare"]}};
  const engine = createSimulator(buildRulesPackage({revision:"swap",progression},catalog({name:"Training",records})));
  const step = {class:"Fighter",ranks:["skClimb"],roll:5};
  const swap = {...step,replaceCombatFeat:{from:"fOld",to:"fNew"}};
  const first = {...step,choices:{combatFeat:["fOld"]}};
  const run = (levels:Level[]) => engine.evaluate({entries:[],build:{scores,speed:30,levels}}).advancement!;
  const granted = run([first,step,step,swap]);
  expect(granted.choices.combatFeat).toEqual(["fNew"]);
  expect(granted.entries.map(entry => entry.id)).toContain("fGrant");
  for (const id of ["fRecord","fClass","fRank","fLate"]) {
    const result = run([first,{...step,choices:{combatFeat:[id]}},{...step,choices:{feat:["fOther"]}},swap]);
    expect(result.choices.combatFeat).toEqual(["fOld",id]);
    expect(result.issues.map(issue => issue.field)).toEqual(["replaceCombatFeat"]);
  }
  const middle = {...step,replaceCombatFeat:{from:"fSpare",to:"fEarlier"}};
  const chain = run([first,{...step,choices:{combatFeat:["fSpare"]}},step,middle,step,step,step,swap]);
  expect(chain.choices.combatFeat).toEqual(["fOld","fEarlier"]);
  expect(chain.issues).toMatchObject([{level:8,field:"replaceCombatFeat"}]);
});

// Core Fighter, Bonus Feats and the package's grant graph. An unknown
// grant can hide the replacement, a sibling or a transitive prerequisite.
test("missing grants cannot prove that an exchange loses the last prerequisite", () => {
  const f = {class:"Fighter",roll:5};
  const first = {...f,choices:{combatFeat:["fOld"]}};
  const trade = {...f,increase:"aINT" as const,replaceCombatFeat:{from:"fOld",to:"fHost"}};
  const progression = {...coreProgression,featCategories:{combatFeat:["fHost","fOld"]}};
  const pools = [{id:"brave",class:"Fighter",feature:"bravery",base:3,controls:[]}];
  for (const defined of [true,false]) for (const source of ["fHost","fGhost","fSibling","direct","nested","ring"]) {
    const alternate = source.startsWith("f") ? any(hasFeat(old),hasFeat(source)) : hasFeat(old);
    const grants = source === "fSibling" ? ["fSibling"] : source === "direct" || source === "ring" ? ["fOld"] : [];
    const ghost = feat({id:"fGhost",name:"Ghost",grants:source === "nested" ? ["fOld"] : []});
    const records = [old,feat({id:"fHost",name:"Host",grants:[...grants,"fGhost"]}),
      feat({id:"fSibling",name:"Sibling"}),feat({id:"fX",name:"X"}),
      feat({id:"fPack",name:"Pack",grants:["fOld"]}),
      feat({id:"fKept",name:"Kept",requirements:[prerequisite("Need",alternate)]}),...(defined ? [ghost] : [])];
    const sim = createSimulator(buildRulesPackage({revision:"graph",progression,pools},catalog({name:"Graph",records})));
    const ring = source === "ring";
    for (const permanentFromLevel of ring ? [1] : [4,5]) {
      const levels = ring ? [first,f,{...f,choices:{feat:["fKept"]}},trade,{...f,choices:{feat:["fX"]}}]
        : [first,f,f,trade,f];
      const request:Request = {build:{levels,scores,speed:30},spent:{brave:1},
        entries:ring ? [] : [{id:"fKept",permanentFromLevel}],
        ...(ring && {equipment:{size:"medium",items:[
          {id:"ring",instance:"fX",rule:"fPack",weight:0,location:"equipped",permanentFromLevel}]}})};
      const sheet = sim.evaluate(request);
      expect(sheet.advancement!.choices.combatFeat).toEqual([defined ? "fHost" : "fOld"]);
      expect(sheet.advancement!.missingPermanentDefinitions).toEqual(defined ? [] : ["fGhost"]);
      expect(sheet.incompleteProgression).toBe(!defined);
      expect(!!sim.resolve(request,"feature/bravery").change).toBe(defined);
    }
  }
});

// Core Fighter, Bonus Feats and simulator grant contract. Check the new
// feat on its own merits, then verify access for the retained feat.
test("exchange diagnostics retain the facts at the level a dependency was checked", () => {
  const f = {class:"Fighter",roll:5};
  const first = {...f,choices:{combatFeat:["fOld"]}};
  const kept = {...f,choices:{combatFeat:["fKept"]}};
  const trade = {...f,increase:"aINT" as const,replaceCombatFeat:{from:"fOld",to:"fNew"}};
  const progression = {...coreProgression,featCategories:{combatFeat:["fOld","fKept","fNew"]}};
  for (const kind of ["dated","item","direct","nested","ineligible"]) for (const defined of [false,true]) {
    const supplied = kind === "dated" || kind === "item";
    const records = [old,feat({id:"fKept",name:"Kept",requirements:[prerequisite("Old",hasFeat(old))]}),
      feat({id:"fPack",name:"Pack",grants:["fGhost"]}),
      feat({id:"fNew",name:"New",grants:supplied ? [] : [kind === "direct" ? "fOld" : "fGhost"],
        requirements:kind === "ineligible" ? [prerequisite("Need Old",hasFeat(old))] : []}),
      ...(defined ? [feat({id:"fGhost",name:"Ghost",grants:["fOld"]})] : [])];
    const sim = createSimulator(buildRulesPackage({revision:"dated",progression},catalog({name:"Trade",records})));
    const levels = [first,supplied ? f : kept,f,trade,f];
    const entries = supplied ? [{id:"fKept",permanentFromLevel:5}] : [];
    if (kind === "dated") entries.push({id:"fPack",permanentFromLevel:5});
    const sheet = sim.evaluate({entries,build:{levels,scores,speed:30},...(kind === "item" && {equipment:{size:"medium",items:[
      {id:"iRing",instance:"ring",location:"equipped",weight:0,rule:"fPack",permanentFromLevel:5}]}})});
    const result = sheet.advancement!;
    if (kind === "ineligible") {
      expect(result.issues).toEqual([{level:4,field:"replaceCombatFeat",id:"fNew",message:"Need Old"}]);
      expect(result.missingPermanentDefinitions).toEqual([]);
    } else if (defined || kind === "direct") {
      expect(result.choices.combatFeat![0]).toBe("fNew");
      expect(result.issues).toEqual([]);
    } else {
      expect(result.missingPermanentDefinitions).toEqual(["fGhost"]);
      expect(result.issues).toContainEqual({level:4,field:"replaceCombatFeat",id:"fNew",
        message:"Cannot verify exchange with missing grants"});
      if (!supplied) expect(result.issues).toContainEqual({level:4,field:"grants",id:"fNew",message:"Missing definition: fGhost"});
    }
  }
});

// The scoped preview contract keeps undated grants out of permanent
// scores. They can still supply a retained feat's alternative requirement.
test("undated grants can leave an exchange uncertain without invalidating progression", () => {
  const f = {class:"Fighter",roll:5};
  const steps = [{...f,choices:{combatFeat:["fOld"]}},f,f,
    {...f,increase:"aINT" as const,replaceCombatFeat:{from:"fOld",to:"fNew"}},f,f];
  const progression = {...coreProgression,featCategories:{combatFeat:["fOld","fNew"]}};
  const alt = feat({id:"fAlt",name:"Alt"});
  for (const source of ["defined","missing","absent"]) {
    const defined = source === "defined";
    const records = [old,alt,feat({id:"fNew",name:"New"}),feat({id:"fX",name:"X"}),feat({id:"fPack",name:"Pack",grants:["fGhost"]}),
      feat({id:"fKept",name:"Kept",requirements:[prerequisite("Either",any(hasFeat(old),hasFeat(alt)))]}),
      ...(defined ? [feat({id:"fGhost",name:"Ghost",grants:["fAlt"]})] : [])];
    const sim = createSimulator(buildRulesPackage({revision:"scoped",progression},catalog({name:"Trade",records})));
    // A previously visible source can lose its instance to the trade
    // itself or to a general feat chosen before or after the trade.
    for (const [instance,pick] of [["pack",0],["fNew",0],["fX",3],["fX",5]] as const) {
      const levels = steps.map((step,i) => i+1 === pick ? {...f,choices:{feat:["fX"]}} : step);
      const pack = source === "absent" ? [] : [{id:"fPack",instance}];
      for (const permanentFromLevel of [4,5,6]) for (const requireComplete of [true,false]) {
        const sheet = sim.evaluate({build:{levels,scores,speed:30},requireComplete,
          entries:[...pack,{id:"fKept",permanentFromLevel}]});
        expect(sheet.advancement!.choices.combatFeat).toEqual([defined ? "fNew" : "fOld"]);
        expect(sheet.advancement!.issues).toEqual(defined ? [] : [{level:4,field:"replaceCombatFeat",id:"fNew",
          message:source === "missing" ? "Cannot verify exchange with missing grants" : "Cannot replace a prerequisite feat"}]);
        expect(sheet.advancement!.missingPermanentDefinitions).toEqual([]);
        expect(sheet.incompleteProgression).toBe(false);
      }
    }
  }
});

// Core Fighter, Bonus Feats. An explicit feat has no recorded qualifying
// level. Losing its prerequisite must not become legal by moving the
// exchange ahead of the BAB, ability increase or skill ranks it needs.
test("fighter exchanges account for supplied feats throughout the proposed build", () => {
  const needsOld = prerequisite("Requires Old",hasFeat(old));
  const six = atLeast(baseAttack,6);
  const records = [old,feat({id:"fNew",name:"New"}),
    feat({id:"fSeparate",name:"Separate",requirements:[needsOld,prerequisite("BAB 6",six)]}),
    feat({id:"fCombined",name:"Combined",requirements:[prerequisite("Both",all(hasRecord(old),six))]}),
    feat({id:"fStrong",name:"Strong",requirements:[needsOld,prerequisite("Strength 13",atLeast(abilityScore("STR"),13))]}),
    feat({id:"fSkill",name:"Skill",requirements:[needsOld,prerequisite("Climb",atLeast(skillRanks(skills.climb),1))]}),
    feat({id:"fGrant",name:"Granted",requirements:[needsOld]}),
    feat({id:"fLater",name:"Later",requirements:[needsOld]})];
  const progression = {...coreProgression,featureRules:{bravery:"fGrant"},featCategories:{combatFeat:["fOld","fNew"]}};
  const engine = createSimulator(buildRulesPackage({revision:"future",progression},catalog({name:"Training",records})));
  const first = {class:"Fighter",choices:{combatFeat:["fOld"]}};
  const step = {class:"Fighter",roll:5};
  const exchange = {...step,increase:"aDEX",replaceCombatFeat:{from:"fOld",to:"fNew"}} as const;
  const four = [first,step,step,exchange];
  const eight = [...four,step,step,step,{...step,increase:"aSTR"}] satisfies Level[];
  const run = (levels:Level[],id?:string) => engine.evaluate({entries:id ? [{id}] : [],
    build:{scores:{...scores,aSTR:12,aINT:10},speed:30,levels}}).advancement!;
  for (const id of ["fSeparate","fCombined","fStrong"]) {
    expect(run(four,id).choices.combatFeat).toEqual(["fNew"]);
    const result = run(eight,id);
    expect(result.choices.combatFeat).toEqual(["fOld"]);
    expect(result.issues).toMatchObject([{level:4,field:"replaceCombatFeat"}]);
  }
  // Replay also restores the old feat before resolving a later choice.
  expect(run([...four,{...step,choices:{feat:["fLater"]}},step],"fCombined").choices.feat).toEqual(["fLater"]);
  expect(run(four,"fSkill").choices.combatFeat).toEqual(["fOld"]);
  const spent = four.map(pick => ({...pick,ranks:["skSwim","skPercep"]}));
  expect(run(spent,"fSkill").choices.combatFeat).toEqual(["fNew"]);
  expect(run([...four,step,step,step,step],"fStrong").choices.combatFeat).toEqual(["fOld"]);
  // Bravery's automatic grant alone needs no prerequisite. The two
  // duplicate setups still have an independent explicit or learned copy.
  expect(run(four).choices.combatFeat).toEqual(["fNew"]);
  expect(run(four,"fGrant").choices.combatFeat).toEqual(["fOld"]);
  const picked = {...first,choices:{...first.choices,feat:["fGrant"]}};
  expect(run([picked,step,step,exchange]).choices.combatFeat).toEqual(["fOld"]);
});

// Core Fighter, Bonus Feats. Check the retained feat against the whole
// sequence, including the other bonus feat chosen at an exchange level.
test("supplied prerequisites distinguish independent trades from a replacement chain", () => {
  const a = feat({id:"fA",name:"A"}), b = feat({id:"fB",name:"B"});
  const c = feat({id:"fC",name:"C"}), d = feat({id:"fD",name:"D"});
  const both = (n:number) => feat({id:"fBoth"+n,name:"Both "+n,requirements:[
    prerequisite("A",hasFeat(a)),prerequisite("B",hasFeat(b)),prerequisite("BAB",atLeast(baseAttack,n))]});
  const either = feat({id:"fEither",name:"Either",requirements:[
    prerequisite("A or C",any(hasFeat(a),hasFeat(c))),prerequisite("BAB",atLeast(baseAttack,10))]});
  const alternative = feat({id:"fAlt",name:"Alternative",requirements:[
    prerequisite("A or D",any(hasFeat(a),hasFeat(d))),prerequisite("BAB",atLeast(baseAttack,10))]});
  const progression = {...coreProgression,featCategories:{combatFeat:["fA","fB","fC","fD"]}};
  const engine = createSimulator(buildRulesPackage({revision:"series",progression},
    catalog({name:"Series",records:[a,b,c,d,both(4),both(8),both(10),either,alternative]})));
  const step = {class:"Fighter",roll:5};
  const take = (id:string) => ({...step,choices:{combatFeat:[id]}});
  const swap = (from:string,to:string) => ({...step,replaceCombatFeat:{from,to}});
  const run = (levels:Level[],id:string,start=1) => engine.evaluate({entries:[{id,permanentFromLevel:start}],
    build:{scores,speed:30,levels}}).advancement!;
  const first = [take("fA"),take("fB"),step,swap("fA","fC")];
  for (const id of ["fBoth8","fBoth10"]) {
    const result = run([...first,step,step,step,swap("fB","fD"),step,step],id);
    expect(result.choices.combatFeat).toEqual(["fA","fB"]);
    expect(result.issues.map(i => i.level)).toEqual([4,8]);
  }
  const chain = run([...first,step,step,step,swap("fC","fD"),step,step],"fEither");
  expect(chain.choices.combatFeat).toEqual(["fC","fB"]);
  expect(chain.issues).toMatchObject([{level:8,field:"replaceCombatFeat"}]);
  // D satisfies the alternative when BAB reaches 10. Trading back to A
  // likewise restores the original requirement before it becomes relevant.
  const later = run([...first,step,step,step,swap("fB","fD"),step,step],"fAlt");
  expect(later.choices.combatFeat).toEqual(["fC","fD"]);
  expect(later.issues).toEqual([]);
  const restored = run([...first,step,step,step,swap("fC","fA"),step,step],"fBoth10");
  expect(restored.choices.combatFeat).toEqual(["fA","fB"]);
  expect(restored.issues).toEqual([]);
  const same = [take("fA"),step,step,{...swap("fA","fC"),...take("fB")}];
  for (const levels of [same,[...same,step]]) {
    expect(run(levels,"fBoth4",4).choices.combatFeat).toEqual(["fA","fB"]);
    expect(run(levels,"fBoth4",5).choices.combatFeat).toEqual([levels.length === 4 ? "fC" : "fA","fB"]);
  }
});

// Core Fighter, Bonus Feats, and the simulator's shared grant contract.
// Trading a feat removes only the grants that lose their final source.
test("an independent copy survives an exchange or the removal of its granting feat", () => {
  const extra = feat({id:"fExtra",name:"Extra"});
  const pack = feat({id:"fPack",name:"Pack",grants:["fExtra"]});
  const needs = feat({id:"fNeeds",name:"Needs Old",requirements:[prerequisite("Old",hasFeat(old))]});
  const both = feat({id:"fBoth",name:"Needs both",requirements:[
    prerequisite("Old",hasFeat(old)),prerequisite("Extra",hasFeat(extra)),prerequisite("BAB",atLeast(baseAttack,10))]});
  const progression = {...coreProgression,featCategories:{combatFeat:["fOld","fPack"]}};
  const engine = createSimulator(buildRulesPackage({revision:"owners",progression},
    catalog({name:"Owners",records:[old,extra,pack,needs,both]})));
  const step = {class:"Fighter",roll:5};
  const levels = [{...step,choices:{combatFeat:["fOld"]}},step,step,
    {...step,replaceCombatFeat:{from:"fOld",to:"fPack"}},step,step,step,step,step,step];
  const run = (entries:Request["entries"]) => engine.evaluate({entries,build:{levels,scores,speed:30}}).advancement!;
  expect(run([{id:"fBoth"}]).choices.combatFeat).toEqual(["fPack"]);
  const independent = run([{id:"fBoth"},{id:"fExtra",permanentFromLevel:5}]);
  expect(independent.choices.combatFeat).toEqual(["fOld"]);
  expect(independent.issues).toMatchObject([{level:4,field:"replaceCombatFeat"}]);
  const retained = run([{id:"fNeeds"},{id:"fOld",permanentFromLevel:3}]);
  expect(retained.choices.combatFeat).toEqual(["fPack"]);
  expect(retained.issues).toEqual([]);
});

// Core Fighter, Bonus Feats. Under the simulator's advancement contract,
// equipped grants qualify without spending a slot, and an instance
// collision leaves earlier earned prerequisites in the history.
test("exchange checks preserve item access and the history of colliding feat entries", () => {
  const other = feat({id:"fOther",name:"Other"});
  const needs = (id:string,bab:number,both:boolean) => feat({id,name:id,requirements:[
    prerequisite("Old",hasFeat(old)),prerequisite("BAB",atLeast(baseAttack,bab)),
    ...(both ? [prerequisite("Other",hasFeat(other))] : [])]});
  const progression = {...coreProgression,featCategories:{combatFeat:["fOld","fNew"]}};
  const engine = createSimulator(buildRulesPackage({revision:"access",progression},
    catalog({name:"Access",records:[old,other,feat({id:"fNew",name:"New"}),
      needs("fEarly",4,false),needs("fLate",10,false),needs("fBoth4",4,true),needs("fBoth10",10,true)]})));
  const step = {class:"Fighter",roll:5};
  const levels = [{...step,choices:{combatFeat:["fOld"]}},step,step,
    {...step,replaceCombatFeat:{from:"fOld",to:"fNew"}},step,step,step,step,step,step];
  const run = (id:string,rule?:string,entries:Request["entries"]=[],steps:Level[]=levels) =>
    engine.evaluate({entries:[{id},...entries],build:{scores,speed:30,levels:steps},
      equipment:{size:"medium",items:rule ? [{id:"iRing",instance:"ring",location:"equipped",
        weight:0,rule,permanentFromLevel:1}] : []}}).advancement!;
  for (const id of ["fBoth4","fBoth10"]) {
    expect(run(id).choices.combatFeat).toEqual(["fNew"]);
    expect(run(id,"fOther").choices.combatFeat).toEqual(["fOld"]);
    const collision = run(id,undefined,[{id:"fOther",permanentFromLevel:1},{id:"fOther",permanentFromLevel:5}]);
    expect(collision.issues.filter(i => i.field === "replaceCombatFeat")).toMatchObject([{level:4}]);
    expect(collision.choices.combatFeat).toEqual(["fOld"]);
  }
  for (const id of ["fEarly","fLate"]) {
    expect(run(id).choices.combatFeat).toEqual(["fOld"]);
    expect(run(id,"fOld").choices.combatFeat).toEqual(["fNew"]);
  }
  const again = [...levels.slice(0,4),{...step,choices:{feat:["fOld"]}}];
  expect(run("fEarly","fOld",[],again).choices.feat).toEqual(["fOld"]);
});

// Core Fighter, Bonus Feats, and the simulator's instance history contract.
// An earned independent copy survives later collisions. An item blocked
// at its first level cannot supply a prerequisite for a selected feat.
test("a blocked ring and a previously earned copy have different effects on fighter exchanges", () => {
  const replacement = feat({id:"fNew",name:"New"});
  const requires = prerequisite("Old",hasFeat(old));
  const chosen = feat({id:"fPick",name:"Chosen",requirements:[requires]});
  const both = feat({id:"fBoth",name:"Both",requirements:[requires,
    prerequisite("New",hasFeat(replacement)),prerequisite("BAB",atLeast(baseAttack,10))]});
  const progression = {...coreProgression,featCategories:{combatFeat:["fOld","fNew","fPick","fOther"]}};
  const engine = createSimulator(buildRulesPackage({revision:"collision",progression},
    catalog({name:"Training",records:[old,replacement,chosen,both,feat({id:"fOther",name:"Other"}),
      feat({id:"fPack",name:"Pack",grants:["fOld"]})]})));
  const step = {class:"Fighter",roll:5};
  const run = (pick:boolean,entries:Request["entries"],ring?:string) => {
    const levels = [{...step,choices:{combatFeat:["fOld"]}},
      pick ? {...step,choices:{combatFeat:["fPick"]}} : step,step,
      {...step,replaceCombatFeat:{from:"fOld",to:"fNew"}},step,step,step,step,step,step];
    return engine.evaluate({build:{scores,speed:30,levels},entries,equipment:{size:"medium",
      items:ring ? [{id:"iRing",instance:"ring",location:"equipped",weight:0,rule:ring,permanentFromLevel:1}] : []}})
      .advancement!;
  };
  expect(run(true,[]).choices.combatFeat).toEqual(["fOld","fPick"]);
  expect(run(true,[],"fOld").choices.combatFeat).toEqual(["fNew","fPick"]);
  const blocked = run(true,[{id:"fOther",instance:"ring",permanentFromLevel:1}],"fOld");
  expect(blocked.choices.combatFeat).toEqual(["fOld","fPick"]);
  expect(blocked.issues.filter(i => i.field === "replaceCombatFeat")).toMatchObject([{level:4}]);
  expect(run(false,[{id:"fBoth"}]).choices.combatFeat).toEqual(["fNew"]);
  expect(run(false,[{id:"fBoth"}],"fNew").choices.combatFeat).toEqual(["fOld"]);
  for (const count of [1,2]) {
    const copies = (id:string,start:number) => Array.from({length:count},(_,i) =>
      ({id,instance:"independent",permanentFromLevel:start+i}));
    expect(run(false,[{id:"fPick"},...copies("fOld",2)]).choices.combatFeat).toEqual(["fNew"]);
    expect(run(false,[{id:"fBoth"},...copies("fNew",5)]).choices.combatFeat).toEqual(["fOld"]);
  }
  // Before level 2's choice the instance is free. Starting at level 3
  // it already belongs to Other. A further collision cannot change that.
  for (const selected of [true,false]) {
    const levels = [{...step,choices:{combatFeat:["fOld"]}},{...step,choices:{combatFeat:["fOther"]}},
      selected ? {...step,choices:{feat:["fPick"]}} : step,{...step,replaceCombatFeat:{from:"fOld",to:"fNew"}}];
    const check = (entries:Request["entries"]) => engine.evaluate({build:{scores,speed:30,levels},
      entries:selected ? entries : [{id:"fPick"},...entries]}).advancement!;
    const copy = {id:"fOld",instance:"fOther",permanentFromLevel:3};
    for (const entries of [[],[copy],[copy,{...copy,id:"fPack",permanentFromLevel:4}],[{...copy,id:"fPack"}]]) {
      const rejected = check(entries);
      expect(rejected.choices.combatFeat).toEqual(["fOld","fOther"]);
      expect(rejected.issues.filter(i => i.field === "replaceCombatFeat")).toMatchObject([{level:4}]);
    }
    for (const valid of [{...copy,instance:"different"},{...copy,permanentFromLevel:2}])
      expect(check([valid]).choices.combatFeat).toEqual(["fNew","fOther"]);
  }
});

// Simulator instance history and Core Fighter, Bonus Feats. Blocked
// roots cannot take ownership of an independent copy or its grants.
test("a fighter exchange checks each available source after removing the old pick", () => {
  const records = [old,feat({id:"fNew",name:"New"}),feat({id:"fOther",name:"Other"}),
    feat({id:"fPack",name:"Pack",grants:["fOld"]}),
    feat({id:"fPick",name:"Pick",requirements:[prerequisite("Old",hasFeat(old))]})];
  const progression = {...coreProgression,featCategories:{combatFeat:["fOld","fNew","fOther","fPack"]}};
  const engine = createSimulator(buildRulesPackage({revision:"sources",progression},catalog({name:"Sources",records})));
  const step = {class:"Fighter",roll:5};
  const worn = {size:"medium",items:[{id:"iRing",instance:"ring",location:"equipped",
    weight:0,rule:"fOther",permanentFromLevel:1}]} as const;
  function run(entries:Request["entries"],from="fOld",ring=false) {
    const levels = [{...step,choices:{combatFeat:[from]}},{...step,choices:{combatFeat:["fOther"]}},
      step,{...step,replaceCombatFeat:{from,to:"fNew"}}];
    return engine.evaluate({entries:[{id:"fPick"},...entries],build:{levels,scores,speed:30},
      ...(ring && {equipment:worn})}).advancement!.choices.combatFeat;
  }
  const bad = {id:"fOld",instance:"fOther",permanentFromLevel:3};
  expect(run([bad])).toEqual(["fOld","fOther"]);
  for (const id of ["fOld","fPack"]) for (const start of [3,4]) {
    const good = {id,instance:"independent",permanentFromLevel:start};
    for (const entries of [[bad,good],[good,bad]])
      expect(run(entries)).toEqual(["fNew","fOther"]);
  }
  expect(run([{...bad,instance:"fPack"}],"fPack")).toEqual(["fNew","fOther"]);
  const colliding = {...bad,instance:"ring"};
  expect(run([colliding],"fOld",true)).toEqual(["fOld","fOther"]);
  const levels = [step,step,{...step,choices:{feat:["fPick"]}}];
  const choice = engine.evaluate({entries:[colliding],equipment:worn,build:{scores,speed:30,levels}}).advancement!;
  expect(choice.issues.filter(i => i.field === "feat")).toMatchObject([{level:3,message:"Old"}]);
});

// Core Fighter, Bonus Feats, and the instance order in docs/simulator.md.
// A grant's child needs a free instance. An exchange reserves the new
// instance and releases the old one before ordinary choices at that level.
test("equipment grants and newly freed entries use the post-exchange instance IDs", () => {
  const records = [old,feat({id:"fNew",name:"New"}),feat({id:"fOther",name:"Other"}),
    feat({id:"fPack",name:"Pack",grants:["fOld"]}),
    feat({id:"fKit",name:"Kit",grants:["fExtra"]}),feat({id:"fExtra",name:"Extra"}),
    feat({id:"fPick",name:"Pick",requirements:[prerequisite("Old",hasFeat(old))]})];
  const progression = {...coreProgression,featCategories:{combatFeat:["fOld","fNew","fOther","fPick","fKit"]}};
  const api = createSimulator(buildRulesPackage({revision:"grants",progression},catalog({name:"Sources",records})));
  const bravery = (id:string) => createSimulator(buildRulesPackage({revision:"grant",
    progression:{...progression,featureRules:{bravery:id}}},catalog({name:"Sources",records})));
  const step = {class:"Fighter",roll:5};
  const take = (id:string) => ({...step,choices:{combatFeat:[id]}});
  const ring = (rule:string,instance:string) => ({size:"medium",items:[
    {id:"iRing",instance,location:"equipped",weight:0,rule,permanentFromLevel:1}]}) as const;
  const run = (levels:Level[],entries:Request["entries"],equipment?:ReturnType<typeof ring>,
    compatibility:"pathfinder" | "heroLab" = "pathfinder") =>
    api.evaluate({entries,build:{levels,scores,speed:30},compatibility,...(equipment && {equipment})}).advancement!;
  const pick = [take("fPick")];
  const occupied = [{id:"fOther",instance:"fOld"}];
  const pack = ring("fPack","ring");
  expect(run(pick,[],pack).choices.combatFeat).toEqual(["fPick"]);
  expect(run(pick,occupied,pack).issues).toMatchObject([{message:"Old"}]);
  expect(run(pick,[{id:"fPack"}],ring("fOther","fOld")).issues).toMatchObject([{message:"Old"}]);
  // Classic keeps the grant under its parent. Pathfinder shares active
  // copies of a feat, as in docs/simulator-calibration.md and simulator.md.
  expect(run(pick,occupied,pack,"heroLab").choices.combatFeat).toEqual(["fPick"]);
  expect(run(pick,[{id:"fPack"}],ring("fOther","fOld"),"heroLab").choices.combatFeat).toEqual(["fPick"]);
  expect(run(pick,[{id:"fPack",instance:"off",fields:{pIsOn:0}}],pack).choices.combatFeat).toEqual(["fPick"]);
  expect(run(pick,[{id:"fPack"},{id:"fOther"}],ring("fOther","fOld")).choices.combatFeat).toEqual(["fPick"]);
  // A chosen or class-granted copy also takes precedence over the ring.
  const redundant = ring("fOther","fOld");
  expect(run([take("fOther"),...pick],[{id:"fPack"}],redundant).choices.combatFeat).toEqual(["fOther","fPick"]);
  expect(bravery("fOther").evaluate({entries:[{id:"fPack"}],equipment:redundant,
    build:{scores,speed:30,levels:[step,...pick]}}).advancement!.choices.combatFeat).toEqual(["fPick"]);
  const swap = {...step,replaceCombatFeat:{from:"fOld",to:"fNew"}};
  const withPick = [take("fOld"),take("fPick"),step,swap];
  expect(run(withPick,occupied,pack).choices.combatFeat).toEqual(["fOld","fPick"]);
  expect(run(withPick,[],ring("fOld","fNew")).choices.combatFeat).toEqual(["fOld","fPick"]);
  const kit = [...withPick.slice(0,3),{...step,replaceCombatFeat:{from:"fOld",to:"fKit"}}];
  expect(run(kit,[],ring("fOld","fExtra")).choices.combatFeat).toEqual(["fOld","fPick"]);
  expect(run(kit,[],ring("fOld","other")).choices.combatFeat).toEqual(["fKit","fPick"]);
  expect(run(kit,[],ring("fOld","fExtra"),"heroLab").choices.combatFeat).toEqual(["fKit","fPick"]);
  // Kit attaches its grant to the existing instance, leaving fExtra free.
  expect(run(kit,[{id:"fExtra",instance:"own"}],ring("fOld","fExtra")).choices.combatFeat).toEqual(["fKit","fPick"]);
  expect(bravery("fExtra").evaluate({entries:[],equipment:ring("fOld","fExtra"),
    build:{scores,speed:30,levels:kit}}).advancement!.choices.combatFeat).toEqual(["fKit","fPick"]);
  for (const [general,bonus] of [["fPick","fOther"],["fOther","fPick"]] as const) {
    const choices = {feat:[general],combatFeat:[bonus]};
    expect(run([{...step,choices}],[],ring("fOld","fOther")).choices).toEqual(choices);
  }
  const four = [take("fOld"),step,step,swap];
  // Switching off a supplied feat changes its effect, never its history.
  for (const off of [{fields:{pIsOn:0}},{tags:["Helper.FtDisable"]}]) {
    const duplicate = run([take("fOld")],[{id:"fOld",instance:"off",...off}],ring("fOld","ring"));
    expect(duplicate.issues).toMatchObject([{message:"Missing, automatic or duplicate feat"}]);
    expect(run(four,[{id:"fPick",instance:"off",...off}],ring("fPick","ring")).choices.combatFeat).toEqual(["fOld"]);
  }
  const displaced = [take("fOld"),step,step,{...swap,...take("fOther")}];
  const priorPick = [take("fOld"),take("fPick"),step,{...swap,...take("fOther")}];
  expect(run(priorPick,[],ring("fOld","fOther")).choices.combatFeat).toEqual(["fOld","fPick","fOther"]);
  const replaceWithPick = [take("fOld"),step,step,{...step,replaceCombatFeat:{from:"fOld",to:"fPick"}}];
  for (const levels of [withPick,replaceWithPick,four]) {
    const entries = levels === four ? [{id:"fPick"}] : [];
    const later = [...levels,{...step,choices:{feat:["fOther"]}}];
    const same = [...levels.slice(0,3),{...levels[3]!,...take("fOther")}];
    for (const steps of [later,same]) {
      const result = run(steps,entries,ring("fOld","fOther"));
      expect(result.issues).toMatchObject([{field:"replaceCombatFeat",level:4}]);
    }
    const dated = run([...levels,step],[...entries,{id:"fExtra",instance:"ring",permanentFromLevel:5}],ring("fOld","ring"));
    expect(dated.issues.filter(i => i.field === "replaceCombatFeat")).toMatchObject([{level:4}]);
  }
  for (const levels of [displaced,[...displaced,step]]) {
    const result = run(levels,[{id:"fPick"}],ring("fOld","fOther"));
    expect(result.choices.combatFeat).toEqual(["fOld","fOther"]);
    expect(result.issues).toMatchObject([{field:"replaceCombatFeat",level:4}]);
  }
  for (const levels of [four,[...four,step]]) for (const id of ["fPick","fNew"]) {
    const result = run(levels,[{id,instance:"fOld",permanentFromLevel:3}]);
    expect(result.choices.combatFeat).toEqual(["fOld"]);
    expect(result.issues.filter(i => i.field === "replaceCombatFeat")).toMatchObject([{level:4}]);
  }
});

// Simulator instance history (docs/simulator.md). A worn copy can host
// a grant but cannot merge two feats awarded by the same choice.
test("a ring cannot merge sibling grants or erase a supplied feat hidden by sharing", () => {
  const extra = feat({id:"fExtra",name:"Extra"});
  const step = {class:"Fighter",roll:5};
  const take = (id:string) => ({...step,choices:{combatFeat:[id]}});
  const swap = {...step,replaceCombatFeat:{from:"fNew",to:"fKit"}};
  const other = feat({id:"fOther",name:"Other"});
  for (const grants of [["fOld","fExtra"],["fExtra","fOld"]]) {
    const records = [old,extra,other,feat({id:"fNew",name:"New"}),feat({id:"fKit",name:"Kit",grants}),
      feat({id:"fPack",name:"Pack",grants:["fOld"]}),
      feat({id:"fPickO",name:"Pick O",requirements:[prerequisite("Other",hasFeat(other))]}),
      feat({id:"fPick",name:"Pick",requirements:[prerequisite("Old",hasFeat(old))]}),
      feat({id:"fPickX",name:"Pick X",requirements:[prerequisite("Extra",hasFeat(extra))]})];
    const progression = {...coreProgression,featCategories:{
      combatFeat:["fOld","fExtra","fNew","fKit","fPack","fPick","fPickX","fPickO"]}};
    const api = createSimulator(buildRulesPackage({revision:"siblings",progression},catalog({name:"Kit",records})));
    const run = (levels:Level[],rule:string,instance:string,entries:Request["entries"]=[]) =>
      api.evaluate({entries,build:{levels,scores,speed:30},equipment:{size:"medium",items:[
        {id:"iRing",instance,location:"equipped",weight:0,rule,permanentFromLevel:1}]}}).advancement!;
    for (const id of ["fPick","fPickX"]) {
      expect(run([take("fKit"),take(id)],"fExtra","fOld").choices.combatFeat).toEqual(["fKit",id]);
      expect(run([take("fNew"),step,step,swap,step,take(id)],"fExtra","fOld").choices.combatFeat).toEqual(["fKit",id]);
    }
    const off = {id:"fNew",instance:"fOld",fields:{pIsOn:0}};
    for (const id of ["fPack","fOld","fNew"]) {
      const result = run([take(id)],"fNew","ring",[{id:"fPack",instance:"p"},off]);
      expect(result.issues).toMatchObject([{id,message:"Missing, automatic or duplicate feat"}]);
    }
    // Both grants can move together, leaving the old ID available.
    const items = ["fOld","fExtra"].map((rule,i) => ({id:"i"+i,instance:i ? "own" : "fExtra",
      location:"equipped" as const,weight:0,rule,permanentFromLevel:1}));
    for (const prefix of [[take("fKit")],[take("fNew"),step,step,swap,step]]) {
      const levels = [...prefix,take("fPickO")];
      const entries = [{id:"fOther",instance:"fOld",permanentFromLevel:prefix.length === 1 ? 2 : 5}];
      const result = api.evaluate({entries,build:{levels,scores,speed:30},equipment:{size:"medium",items}});
      expect(result.advancement!.choices.combatFeat).toEqual(["fKit","fPickO"]);
      // If Extra stays at its default ID, Old must try the remaining
      // ring. Conflicts still appear separately on the active sheet.
      const spare = {...items[1]!,rule:"fOld"};
      const first = items[0]!;
      for (const rings of [[first,spare],[spare,first],[spare]]) {
        const inputs = rings.length === 1 ? [...entries,{id:"fOld",instance:"fExtra",permanentFromLevel:1}] : entries;
        const retry = api.evaluate({entries:inputs,build:{levels,scores,speed:30},equipment:{size:"medium",items:rings}});
        expect(retry.advancement!.choices.combatFeat).toEqual(["fKit","fPickO"]);
      }
    }
    const supplied = [{id:"fOld",instance:"fExtra"},{id:"fKit",instance:"kit"}];
    for (const id of ["fKit","fExtra"])
      expect(run([take(id)],"fExtra","own",supplied).issues).toMatchObject([{id,message:"Missing, automatic or duplicate feat"}]);
    // The feat DSL guards effects with FtDisable. The simulator's
    // pIsOn switch also suppresses grants. Sharing preserves both cases.
    const trade = [take("fNew"),step,step,{...step,replaceCombatFeat:{from:"fNew",to:"fOld"}}];
    // A hidden Pack cannot acquire a grant that the other entry blocks.
    for (const id of ["fOld","fPack","fPick"]) {
      const levels = [take(id)];
      const entries = [{id:"fPack",instance:"p",tags:["Helper.FtDisable"]},{id:"fOther",instance:"fOld"}];
      const baseline = api.evaluate({entries,build:{levels,scores,speed:30}}).advancement!;
      const worn = run(levels,"fPack","ring",entries);
      expect(worn.issues).toEqual(baseline.issues);
      expect(worn.choices.combatFeat).toEqual(id === "fPick" ? undefined : [id]);
    }
    for (const levels of [[take("fOld")],trade]) {
      for (const state of [{tags:["Helper.FtDisable"]},{fields:{pIsOn:0}}]) {
        const entries = [{id:"fPack",instance:"p",...state}];
        const baseline = api.evaluate({entries,build:{levels,scores,speed:30}}).advancement!;
        expect(run(levels,"fPack","ring",entries).issues).toEqual(baseline.issues);
        expect(baseline.issues).toHaveLength(state.tags ? 1 : 0);
      }
    }
  }
});

// Simulator shared grants and Core Fighter, Bonus Feats. A second ring
// can host Old for a hidden choice as well as for its equipped copy.
test("covering a disabled parent leaves its other grant hosts in place", () => {
  const original = feat({id:"fNew",name:"New"});
  const records = [old,original,feat({id:"fOther",name:"Other"}),feat({id:"fExtra",name:"Extra"}),
    feat({id:"fKit",name:"Kit",grants:["fOld","fExtra"]}),
    feat({id:"fPack",name:"Pack",grants:["fOld"]}),
    feat({id:"fGuard",name:"Guard",grants:["fOld"],requirements:[prerequisite("New",hasFeat(original))]})];
  const progression = {...coreProgression,featCategories:{combatFeat:["fOld","fNew","fExtra","fKit","fPack"]}};
  const api = createSimulator(buildRulesPackage({revision:"hosts",progression},catalog({name:"Hosts",records})));
  const step = {class:"Fighter",roll:5};
  const take = (id:string) => ({...step,choices:{combatFeat:[id]}});
  // While checking Pack, the item covering Other must still occupy
  // its own instance. Only that item can block the grant of Old here.
  for (const id of ["fPack","fOld"]) for (const blocked of [false,true]) {
    const disabled = {tags:["Helper.FtDisable"],permanentFromLevel:1};
    const entries = [{...disabled,id:"fPack",instance:"p"},{...disabled,id:"fOther",instance:blocked ? "q" : "fOld"}];
    const ring = {location:"equipped" as const,weight:0,permanentFromLevel:1};
    const other = {...ring,id:"iOther",rule:"fOther",instance:blocked ? "fOld" : "q"};
    const pack = {...ring,id:"iPack",rule:"fPack",instance:"r"};
    for (const items of [[other],[other,pack],[pack,other]]) {
      const result = api.evaluate({entries,build:{levels:[take(id)],scores,speed:30},equipment:{size:"medium",items}});
      expect(result.advancement!.issues.filter(i => i.field === "combatFeat").map(i => i.message))
        .toEqual(blocked ? [] : ["Missing, automatic or duplicate feat"]);
    }
  }
  for (const parent of ["fPack","fGuard"]) for (const rules of [["fOld"],["fOld",parent],[parent,"fOld"]]) {
    const items = rules.map(rule => ({id:"i"+rule,instance:"ring"+rule,location:"equipped" as const,
      weight:0,rule,permanentFromLevel:1}));
    const run = (levels:Level[],start=1) => api.evaluate({build:{levels,scores,speed:30},equipment:{size:"medium",items},
      entries:[{id:parent,instance:"p",tags:["Helper.FtDisable"],permanentFromLevel:start},
        {id:"fOther",instance:"fOld",permanentFromLevel:start}]}).advancement!;
    if (parent === "fPack") {
      for (const id of ["fPack","fOld"])
        expect(run([take(id)]).issues).toMatchObject([{id,message:"Missing, automatic or duplicate feat"}]);
      expect(run([take("fKit"),take("fPack")],2).choices.combatFeat).toEqual(["fKit"]);
    } else {
      const result = run([take("fNew"),step,step,{...step,replaceCombatFeat:{from:"fNew",to:"fExtra"}}]);
      expect(result.issues).toMatchObject([{level:4,field:"replaceCombatFeat",message:"Cannot replace a prerequisite feat"}]);
    }
  }
});

// Core Fighter, Bonus Feats. A later blocked ring implicates the exchange
// of that particular prerequisite, and only for a feat already chosen.
test("lost item access identifies the responsible fighter exchange", () => {
  const extra = feat({id:"fExtra",name:"Extra"});
  const requires = prerequisite("Old",hasFeat(old));
  const both = feat({id:"fBoth",name:"Both",requirements:[requires,prerequisite("Extra",hasFeat(extra))]});
  const records = [old,extra,both,feat({id:"fPick",name:"Pick",requirements:[requires]}),
    ...["fNew","fOther","fA","fB"].map(id => feat({id,name:id}))];
  const progression = {...coreProgression,featCategories:{combatFeat:["fOld","fExtra","fNew","fOther"]}};
  const api = createSimulator(buildRulesPackage({revision:"rings",progression},catalog({name:"Rings",records})));
  const step = {class:"Fighter",roll:5};
  const take = (id:string) => ({...step,choices:{combatFeat:[id]}});
  const swap = (from:string,to:string) => ({...step,replaceCombatFeat:{from,to}});
  const items = ["fOld","fExtra"].map((rule,i) => ({id:"i"+i,instance:"ring"+i,
    location:"equipped" as const,weight:0,rule,permanentFromLevel:1}));
  const run = (levels:Level[],slots:number[]) => api.evaluate({build:{levels,scores,speed:30},
    equipment:{size:"medium",items},entries:slots.map(i => ({id:i ? "fB" : "fA",instance:"ring"+i,
      permanentFromLevel:levels.length}))}).advancement!.issues.filter(i => i.field === "replaceCombatFeat").map(i => i.level);
  const first = swap("fOld","fNew");
  const two = [take("fOld"),take("fExtra"),{...step,choices:{feat:["fBoth"]}},first,step,step,step,swap("fExtra","fOther"),step];
  expect(run(two,[])).toEqual([]);
  expect(run(two,[0])).toEqual([4]);
  expect(run(two,[1])).toEqual([8]);
  expect(run(two,[0,1])).toEqual([4,8]);
  expect(run([take("fOld"),step,step,first,{...step,choices:{feat:["fPick"]}},step],[0])).toEqual([]);
});

// Core Skills, Acquiring Skills. Intelligence 11 to 12 adds a rank per
// Hit Die. A favored level can grant a rank in place of a hit point.
test("open Intelligence and favored class choices can supply a missing rank", () => {
  const skill = feat({id:"fSkill",name:"Skill",requirements:[prerequisite("Climb and Old",
    all(hasFeat(old),atLeast(skillRanks(skills.climb),1)))]});
  const progression = {...coreProgression,featCategories:{combatFeat:["fOld","fNew"]}};
  const engine = createSimulator(buildRulesPackage({revision:"ranks",progression},
    catalog({name:"Ranks",records:[old,skill,feat({id:"fNew",name:"New"})]})));
  const step = {class:"Fighter",roll:5,ranks:["skSwim","skPercep"]};
  const swap = {...step,replaceCombatFeat:{from:"fOld",to:"fNew"}};
  const run = (last:Level,favored?:string) => engine.evaluate({entries:[{id:"fSkill"}],
    build:{scores:{...scores,aINT:11},speed:30,...(favored && {favored}),
      levels:[{...step,choices:{combatFeat:["fOld"]}},step,step,last]}}).advancement!.choices.combatFeat;
  const spent = {...swap,ranks:[...step.ranks,"skClimb"]};
  expect(run({...swap,increase:"aDEX"})).toEqual(["fNew"]);
  expect(run(swap)).toEqual(["fOld"]);
  expect(run({...spent,increase:"aINT"})).toEqual(["fOld"]);
  expect(run({...swap,increase:"aDEX"},"Fighter")).toEqual(["fOld"]);
  expect(run({...spent,increase:"aDEX",benefit:"rank"},"Fighter")).toEqual(["fOld"]);
});
