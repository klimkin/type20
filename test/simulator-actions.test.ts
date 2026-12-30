import {expect,test} from "bun:test";
import { createSimulator, deliver, dismiss, type Cast, type Caster, type Request, type Level } from "type20/simulator";
import { buildRulesPackage } from "type20/simulator/build";
import { coreProgression, coreSpells } from "type20/simulator/core";
import {catalog,feat,hasFeat,prerequisite,metamagicFeat} from "type20/pf1";

const old = feat({id:"fOld",name:"Old"});
const spells = { ...coreSpells,
  costly:{school:"abjuration",levels:{Wizard:1},components:{somatic:true,materialGP:25,focusGP:50}} };
const api = createSimulator(buildRulesPackage({revision:"actions",spells,
  metamagicEffects:{mmStill:"still",mmSilent:"silent",mmFast:"quicken"},
  progression:{...coreProgression,featCategories:{combatFeat:["fOld","fNew","fNeeds"]}}},
  catalog({name:"Training",records:[old,feat({id:"fNew",name:"New"}),
    feat({id:"fNeeds",name:"Needs",requirements:[prerequisite("Requires Old",hasFeat(old))]}),
    ...["Still","Silent","Fast"].map(name => metamagicFeat({id:"f"+name,name,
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
  expect(priest.channel("damage",area).targets).toMatchObject([{id:"enemy",amount:3}]);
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
