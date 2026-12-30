import { expect, test } from "bun:test";
import { createSimulator, elapse, type Caster, type Item, type Request, type SpellItem } from "type20/simulator";
import { buildRulesPackage } from "type20/simulator/build";
import { coreProgression, coreSpells } from "type20/simulator/core";
import { add, abilityScore, enhancement, adjustment } from "type20/pf1";
import foretell from "../rules/foretell";

const con = adjustment({ id: "pCon", name: "Constitution", effects: [add(abilityScore("CON"),enhancement(4))] });
const api = createSimulator(buildRulesPackage({ revision: "play", progression: coreProgression, spells: coreSpells },foretell,con));
const scores = { aSTR:18, aDEX:14, aCON:10, aINT:18, aCHA:14, aWIS:10 };
const levels = Array.from({ length:8 },(_,i) => ({ class:i < 5 ? "Fighter" : "Rogue", roll:4 }));
const build = { scores, speed:30, levels };
const sword: Item = { id:"wLongsword", instance:"blade", weight:4, location:"equipped",
  weapon:{ grip:"one", critical:2, threat:19, dice:1, sides:8, category:"martial", groups:["bladesHeavy"], damageTypes:["slashing"] } };
const pc: Request = { build, entries:[], equipment:{ size:"medium", items:[sword] } };
const wand: SpellItem = { id:"wand", spell:"protectionFromEvil", kind:"wand", tradition:"Wizard", casterLevel:1, charges:2 };
const target = { instance:"ward", targets:["pc"] };

// Core Wizard weapon list and simulator completeness contract. A
// missing class table cannot disprove proficiency in a martial weapon.
test("a known proficiency suffices but a missing multiclass list cannot imply a penalty", () => {
  const character = {scores,bab:3,classes:{Wizard:1,Barbarian:3}};
  const request = {character,entries:[],requireComplete:true,healthUnrestricted:true} as const;
  const attack = (id:string,proficiencies?:string[]) => api.attack({...request,
    character:{...character,...(proficiencies && {proficiencies})},
    equipment:{size:"medium",items:[{...sword,id}]}},{weapon:"blade",mode:"single"});
  expect(attack("wLongsword")).toMatchObject({available:false,context:{unknownProficiencies:["blade"]}});
  expect(attack("wLongsword",["martial"]).available).toBe(true);
  expect(attack("wDagger").available).toBe(true);
});

// Core Use Magic Device is trained only. Target and component choices
// cannot hide an independent training requirement or trigger a roll.
test("device eligibility remains visible with outstanding decisions", () => {
  const character = {scores,skills:{skUseMagic:{base:0,ranks:0,ability:"aCHA" as const}}};
  for (const kind of ["wand","scroll"] as const) {
    const item = {...wand,kind,deciphered:true};
    const request = {character,entries:[]};
    const preview = api.activate(request,item,{instance:"a"});
    expect(preview.unconfirmed).toContain("free hand");
    const strict = api.activate({...request,equipment:{size:"medium",items:[]},requireComplete:true,
      healthUnrestricted:true},item,{instance:"a",rolls:{activate:20}});
    for (const result of [preview,strict]) {
      expect(result.reasons).toContain("Training required");
      expect(result.decisions).toContain("Choose a target");
      expect(result.checks).toEqual([]);
      expect(result.costs).toEqual([]);
    }
  }
});

// Core Rulebook, Magic, Casting Time and Arcane Eye. The ongoing cast occupies its actor.
test("the pending actor cannot spend another slot or activate an item", () => {
  const wizard: Caster = { id:"arcane", class:"Wizard", actor:"pc", school:"universalist", preparations:[
    { id:"eye", spell:"arcaneEye", slots:["4:1"] }, { id:"ward", spell:wand.spell, slots:["1:1"] },
  ] };
  const request = { character:{ scores, classes:{ Wizard:8 } }, entries:[] };
  const cast = (id: string) => ({ ...target, instance:id, via:{ kind:"prepared" as const,id } });
  const pending = api.spells(request,wizard).cast(cast("eye")).pending!;
  expect(pending.remaining).toBe(100);
  const busy = { ...request, timeline:{ effects:[], target:"pc", pending } };
  expect(api.evaluate(busy).turn!.every(row => !row.available)).toBe(true);
  const next = api.spells(busy,wizard).cast(cast("ward"));
  expect(next).toMatchObject({ available:false, costs:[], effects:[], reasons:["Completing eye"] });
  expect(api.spells(busy,{ ...wizard, actor:"other" }).cast(cast("ward")).available).toBe(true);
  expect(api.activate(busy,wand,target).reasons).toContain("Completing eye");
  expect(api.attack({ ...pc, timeline:busy.timeline },{ weapon:"blade",mode:"single",opportunity:true }).available).toBe(false);
});

// Core Rulebook, Fighter, Rogue, longsword and critical hits. Extra sneak dice never multiply.
test("confirmations, misses and precision are per attack, including concealed targets", () => {
  const strike = { mode:"full" as const, weapon:"blade", outcomes:[
    { hit:true, critical:true, precisionEligible:true, target:"a" }, { hit:false, target:"b" },
  ] };
  const result = api.attack(pc,strike);
  expect(result.available).toBe(true);
  expect(result.rows.map(r => [r.attack,r.dice,r.bonus,r.precisionDice])).toEqual([[11,2,8,2],[6,0,0,0]]);
  expect(result.hits).toHaveLength(1);
  expect(result.hits[0]).toMatchObject({ target:"a", threat:19, confirmation:11, damageTypes:["slashing"] });
  const both = { ...strike, outcomes:[{ hit:true,precisionEligible:false },{ hit:true,precisionEligible:true }] };
  expect(api.attack(pc,both).hits.map(r => r.precisionDice)).toEqual([0,2]);
  expect(api.attack(pc,{ ...both, concealment:"partial" }).hits[1]).toMatchObject({ missChance:20, precisionDice:0 });
  // Core Combat, Total Concealment. Attacking the occupied square has a 50% miss chance.
  expect(api.attack(pc,{ ...both, concealment:"total" }).hits[1]).toMatchObject({ missChance:50, precisionDice:0 });
  expect(api.attack(pc,{ ...strike, outcomes:[{ hit:true }] }).available).toBe(false);
});

// Core Rulebook, Fighter weapon training and Magic Items, Body Slot Affinities.
test("weapon groups follow class levels, proficiencies and physical ring slots", () => {
  const trained = levels.map((step,i) => ({ ...step, class:"Fighter",
    ...(i === 4 && { choices:{ weaponTraining:["bladesHeavy"] } }) }));
  const request = { ...pc, build:{ ...build, levels:[...trained,{ class:"Fighter",roll:4 }] } };
  expect(api.attack(request,{ mode:"single",weapon:"blade" }).rows[0]).toMatchObject({ attack:15, bonus:6 });
  const rogue = { ...pc, build:{ ...build, levels:[{ class:"Rogue" }] } };
  expect(api.attack(rogue,{ mode:"single",weapon:"blade" }).rows[0]!.attackTerms.proficiency).toBe(-4);
  const rings = [1,2,3].map(i => ({ id:"ring",instance:String(i),weight:0,slot:"ring",location:"equipped" as const }));
  for (const count of [2,3]) {
    const sheet = api.evaluate({ ...pc, equipment:{ size:"medium",items:rings.slice(0,count) } });
    expect(sheet.gear!.problems).toEqual(count === 2 ? [] : ["No free slot: ring"]);
  }
});

// docs/simulator-calibration.md, Constitution and trained skills. Core Rulebook, Use Magic Device.
test("noncasters need training and an actual successful roll for the chosen device", () => {
  expect(api.evaluate(pc).checks.skUseMagic).toMatchObject({ modifier:2, available:false, reasons:["Training required"] });
  expect(api.activate(pc,wand,target).costs).toEqual([]);
  const trained = { ...pc, build:{ ...build, levels:levels.map(step => ({ ...step, ranks:["skUseMagic"] })) } };
  expect(api.activate(trained,wand,target).checks).toEqual([{ purpose:"activate", modifier:13, dc:20 }]);
  expect(api.activate(trained,wand,{ ...target, rolls:{ activate:1 } })).toMatchObject({ retryHours:24, costs:[] });
  expect(api.activate(trained,wand,{ ...target, rolls:{ activate:7 } }).costs[0]?.kind).toBe("wand");
  const scroll = { ...wand, kind:"scroll" as const };
  expect(api.activate(trained,scroll,target).checks[0]?.dc).toBe(26);
  const communal = { ...scroll,spell:"communalDarkvision",casterLevel:5 };
  expect(api.activate(trained,communal,{instance:"read",rolls:{decipher:20}}).decipher).toEqual({ticks:10,passed:true});
  const use = { ...target, rolls:{ decipher:13, activate:8 } };
  expect(api.activate(trained,scroll,use)).toMatchObject({ decipher:{ ticks:10,passed:true }, costs:[], available:false });
  expect(api.activate(trained,{ ...scroll,deciphered:true },use).costs[0]?.kind).toBe("scroll");
  // Core Use Magic Device, Use a Scroll. Activation uses 20 + caster level
  // even for the same first-level spell. The trained character has +13.
  for (const casterLevel of [1,5]) {
    const item = { ...scroll,deciphered:true,casterLevel };
    const dc = 20 + casterLevel;
    const needed = dc - 13;
    const attempt = (activate:number) => api.activate(trained,item,{ ...target,rolls:{ activate } });
    expect(api.activate(trained,item,target).checks).toEqual([{ purpose:"activate",modifier:13,dc }]);
    expect(attempt(needed - 1)).toMatchObject({ available:false,costs:[] });
    expect(attempt(needed)).toMatchObject({ available:true,costs:[{kind:"scroll"}] });
  }
  expect(api.activate(trained,{ ...scroll, charges:0 },use).costs).toEqual([]);
  expect(api.activate(trained,{ ...scroll, locked:true },use).costs).toEqual([]);
});

// docs/simulator-calibration.md, Constitution and trained skills. Bear's Endurance grants 2 HP per HD.
test("Constitution changes preserve damage and temporary HP through expiry", () => {
  const health = { hp:35, maximum:38, constitution:10, temporary:4 };
  const timeline = { target:"pc", effects:[{ ...target,id:"bear",remaining:1,rule:"pCon" }] };
  const on = api.evaluate({ ...pc, health, timeline });
  expect(on.health).toEqual({ ...health, hp:51, maximum:54, constitution:14 });
  expect(api.evaluate({ ...pc, health:on.health!, timeline:{ ...elapse(timeline,1), target:"pc" } }).health).toEqual(health);
  const fighter = { ...build, levels:[{ class:"Fighter",benefit:"hp" as const }], favored:"Fighter" };
  const live = { hp:8,maximum:11,constitution:10 };
  expect(api.evaluate({ build:fighter,health:live,entries:[{id:"pCon"}] }).health).toEqual({ hp:10,maximum:13,constitution:14 });
});

// docs/simulator-calibration.md, A3, Druid tab. Foretell adds +2 to each caster level check.
test("spell resistance uses the individual caster level including explicit overrides", () => {
  const character = { scores,classes:{ Druid:1,Wizard:3,Cleric:1,Fighter:2 } };
  const request = { character,entries:[{id:"pT20FtlA"}] };
  expect(api.evaluate({ character, entries:[] }).resistanceChecks.Druid?.value).toBe(1);
  const { resistanceChecks } = api.evaluate(request);
  expect(resistanceChecks.Druid?.value).toBe(3);
  expect(resistanceChecks.Fighter).toBeUndefined();
  expect(resistanceChecks.Cleric?.value).toBe(3);
  expect(resistanceChecks.Wizard?.value).toBe(5);
  const mage = api.spells(request,{ id:"w", class:"Wizard",casterLevel:4,preparations:[] });
  expect(mage.resistanceCheck).toBe(6);
});

// Core Rulebook, Combat (Cover, Disabled, Staggered and Dying).
test("health and cover gate opportunities, ordinary actions and item checks", () => {
  const attack = { weapon:"blade",mode:"single" as const,precisionEligible:false };
  const timeline = { effects:[],target:"pc" };
  for (const [cover,bonus] of [["normal",4],["partial",2],["improved",8]] as const) {
    expect(api.attack(pc,{ ...attack, opportunity:true, cover }).available).toBe(false);
    const normal = api.attack(pc,{ ...attack,cover,flanking:true,touch:true });
    expect(normal.available).toBe(true);
    expect(normal.rows[0]).toMatchObject({ attack:13, defense:"touch",cover:bonus });
  }
  const injured = (hp:number,nonlethal:number) => ({ ...pc, timeline,health:{ hp,maximum:38,constitution:10,nonlethal } });
  for (const request of [injured(-3,0),injured(-10,0),injured(4,5)]) {
    expect(api.evaluate(request).turn!.some(a => a.available)).toBe(false);
    expect(api.attack(request,attack).available).toBe(false);
    expect(api.activate(request,wand,target).reasons.join()).toContain("Cannot act");
  }
  for (const request of [injured(0,0),injured(3,3)]) {
    expect(api.attack(request,{ ...attack,mode:"full" }).available).toBe(false);
    expect(api.attack(request,attack).available).toBe(true);
  }
  const character = { scores:{ aCON:4 },level:5 };
  const result = api.evaluate({ character,health:{ hp:10,maximum:10,constitution:10 },entries:[] });
  expect(result.health).toBeUndefined();
  expect(result.diagnostics.some(d => d.field === "hp")).toBe(true);
});

// Core Rulebook, Use Magic Device. A blocked action never consumes a roll.
test("only attempted device use can lock the device", () => {
  const character = { scores, skills:{ skUseMagic:{ base:3,ranks:1,ability:"aCHA" as const } } };
  const attempt = { ...target,rolls:{ activate:1 } };
  const user = { character,entries:[] };
  const blocked = api.activate({ ...user,timeline:{ effects:[],target:"pc",used:{ standard:true } } },wand,attempt);
  const invalid = api.activate(user,{ ...wand,spell:"scorchingRay" },attempt);
  for (const result of [blocked,invalid]) {
    expect(result.checks).toEqual([]);
    expect(result.retryHours).toBeUndefined();
    expect(result.costs).toEqual([]);
  }
  const divine = { ...wand,kind:"scroll" as const,tradition:"Cleric" as const,deciphered:true };
  expect(api.activate(user,divine,target).checks[0]).toMatchObject({ purpose:"ability",dc:26 });
});

// Core Rulebook, Fighter and Equipment (tower shield, armor spikes).
test("a combined weapon and armor gets both proficiencies, tower penalty applies only to attacks", () => {
  const shield: Item = { id:"shield",instance:"screen",weight:5,location:"equipped",
    defense:{ kind:"shield",tower:true,bonus:4,failure:50,checkPenalty:-10 } };
  const spikes: Item = { ...sword,defense:{ kind:"heavy",bonus:6,failure:30,checkPenalty:-6 } };
  const equipped = { ...pc,equipment:{ size:"medium" as const,items:[spikes,shield] } };
  const result = api.evaluate(equipped);
  expect(result.totals.Initiative!.value).toBe(2);
  expect(result.totals.Attack!.value).toBe(-2);
  expect(result.totals.cmb!.value).toBe(11);
  expect(api.attack(equipped,{ weapon:"blade",mode:"single" }).rows[0]!.attack).toBe(9);
});

// Core Rulebook, Fighter Weapon Mastery and Rogue Talents.
test("later talents unlock at selection and mastery applies to the chosen weapon only", () => {
  const rogue = (talent:string) => api.evaluate({ entries:[],build:{ ...build,
    levels:Array.from({length:4},(_,i) => ({ class:"Rogue",roll:3,
      ...(i === 1 && { choices:{ rogueTalent:["bleedingAttack"] } }),
      ...(i === 3 && { choices:{ rogueTalent:[talent] } }) })) } }).advancement!;
  expect(rogue("fastStealth").history[3]!.unlocks).toContain("fastStealth");
  expect(rogue("bleedingAttack").issues[0]?.message).toContain("duplicate");
  expect(rogue("slipperyMind").issues[0]?.message).toContain("prerequisites");
  for (const id of ["finesseRogue","weaponTraining"])
    expect(rogue(id).issues[0]?.message).toBe("Missing rule for granted feat");
  const mastery = { ...build,levels:Array.from({length:20},(_,i) => ({ class:"Fighter",roll:5,
    ...(i === 19 && { choices:{ weaponMastery:["wGreatsword"] } }) })) };
  const great: Item = { ...sword,id:"wGreatsword",weapon:{ ...sword.weapon!,grip:"two",dice:2,sides:6 } };
  const result = api.attack({ build:mastery,entries:[],equipment:{ size:"medium",items:[great] } },
    { weapon:"blade",mode:"single",critical:true });
  expect(result.rows[0]).toMatchObject({ automaticallyConfirms:true, multiplier:3,dice:6 });
});

// Core Rulebook, Rogue Trapfinding, Thieves' Tools, Use Magic Device and Taking 10 or 20.
test("situational checks distinguish a trap search, available tools and safe retries", () => {
  const rogue = { ...pc,build:{ ...build,levels:levels.map((l,i) => i === 5 ? { ...l,ranks:["skDisable","skUseMagic"] } : l) } };
  const safe = { safe:true,take:10 as const };
  expect(api.check(rogue,"skDisable",{ ...safe,tools:"masterwork",magicTrap:true,dc:19 }))
    .toMatchObject({ total:19,tools:2,trap:1,passed:true });
  expect(api.check(rogue,"skDisable",{ ...safe,tools:"improvised" }).total).toBe(15);
  expect(api.check(rogue,"skUseMagic",safe).available).toBe(false);
  expect(api.check(rogue,"skPercep",{ take:20,safe:true }).available).toBe(false);
  const search = { take:20 as const,safe:true,repeatableWithoutPenalty:true };
  expect(api.check(rogue,"skPercep",search)).toMatchObject({ total:20,trap:0 });
  expect(api.check(rogue,"skPercep",{ ...search,locateTrap:true })).toMatchObject({ total:21,trap:1 });
  expect(api.check(rogue,"skStealth",{ ...safe,locateTrap:true })).toMatchObject({ available:true,trap:0 });
  const novice = { character:{ skills:{ skKnowLoc:{base:2,ranks:0} } },entries:[] };
  expect(api.check(novice,"skKnowLoc",{ dc:11 }).available).toBe(false);
  expect(api.check(novice,"skKnowLoc",{ dc:10,die:8 }).passed).toBe(true);
  expect(api.check(novice,"skKnowLoc",{ dc:11,library:true,die:9 }).passed).toBe(true);
  const noviceTrap = { character:{skills:{skDisable:{base:2,ranks:1}}},entries:[] };
  expect(api.check(noviceTrap,"skDisable",{magicTrap:true}).reasons).toEqual(["Trapfinding required"]);
});

// Companion plan, shared daily uses. The example token costs two of five charges per activation.
test("item controls, rest and slot overrides use physical instances", () => {
  const token: Item = { id:"token",instance:"one",slot:"ring",location:"equipped",weight:0,
    charges:{ maximum:5,cost:2,recovery:"rest" } };
  const equipped = { ...pc,equipment:{ size:"medium" as const,items:[token] },spent:{one:3} };
  expect(api.resolve(equipped,"one").change).toMatchObject({ before:3,after:5 });
  expect(api.rest(equipped).next!.spent).toEqual({one:0});
  expect(api.preview(equipped,build,{ ...equipped.equipment,slots:{ring:0} }).conflicts)
    .toContainEqual({id:"equipment",field:"loadout",message:"No free slot: ring"});
  expect(api.resolve({ ...equipped,spent:{one:4} },"one").change).toBeUndefined();
  expect(api.resolve({ ...equipped,spent:{one:4} },"one","restore").change?.after).toBe(2);
});
