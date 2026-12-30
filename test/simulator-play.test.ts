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
  const use = { ...target, rolls:{ decipher:13, activate:8 } };
  expect(api.activate(trained,scroll,use).costs[0]?.kind).toBe("scroll");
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
