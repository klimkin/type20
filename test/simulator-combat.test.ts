import { atLeast, forEach, hero, when, where, add, adjustment, abilityModifier, abilityScore, checks, damageBonus,
  enhancement, pickOf, weaponBonus, weapons } from "type20/pf1";
import { expect, test } from "bun:test";
import { createSimulator, damage, recover, type Character, type Item, type Request } from "type20/simulator";
import { buildCatalog } from "type20/simulator/build";
import { coreProgression } from "type20/simulator/core";
import { catalog, feat } from "type20/pf1";
import probes from "../diagnostics/companion-effects";
import edge from "../diagnostics/companion-weapon";
import timing from "../diagnostics/companion-timing";
import harrowing from "../rules/harrowing";

const engine = createSimulator(buildCatalog("combat", probes, harrowing));
const character: Character = { scores: { aSTR: 18, aDEX: 16, aCON: 10, aWIS: 10 }, bab: 7,
  saves: { svFort: 0, svRef: 0, svWill: 0 }, initiative: 0, speed: 30, concentration: 0,
  skills: { skClimb: { base: 0, ability: "aSTR" } } };
const armor: Item = { id: "armor", instance: "mail", weight: 30, location: "equipped",
  defense: { kind: "medium", bonus: 4, maxDex: 2, checkPenalty: -3, failure: 25, proficient: true } };
const shield: Item = { id: "shield", instance: "guard", weight: 10, location: "equipped",
  defense: { kind: "shield", bonus: 2, checkPenalty: -2, failure: 15, proficient: false } };
const sword: Item = { id: "longsword", instance: "blade", weight: 4, location: "equipped",
  weapon: { grip: "one", critical: 2, dice: 1, sides: 8, proficient: true } };
const request = (...items: Item[]): Request => ({ character, entries: [], equipment: { size: "medium", items } });

// Simulator completeness contract. Core Combat, Weapon Proficiency.
test("a loadout with unknown training or duplicate IDs cannot authorize a complete attack", () => {
  const hit = {weapon:"blade",mode:"single"} as const;
  const strict = {requireComplete:true,healthUnrestricted:true} as const;
  const unspecified:Item = {...sword,weapon:{grip:"one",critical:2,dice:1,sides:8}};
  const incomplete = {...request(unspecified),...strict};
  expect(engine.evaluate(incomplete).context.unknownProficiencies).toEqual(["blade"]);
  for (const invalid of [incomplete,{...request(sword,sword),...strict}]) {
    expect(engine.attack(invalid,hit).available).toBe(false);
    expect(engine.evaluate(invalid).totals.Attack!.status).toBe("unresolved");
  }
  const equipment = {size:"medium" as const,items:[unspecified]};
  const explicit = {...strict,entries:[],character:{...character,equipment,proficiencies:[]}};
  expect(engine.attack(explicit,hit)).toMatchObject({available:true,damagePreview:true,context:{equipment:"character"}});
  expect(engine.attack(explicit,{...hit,outcomes:[{hit:false}]}).damagePreview).toBe(false);
  expect(engine.attack(explicit,hit).rows[0]!.attackTerms.proficiency).toBe(-4);
});

// An unavailable rule has no known set of writes. Complete play must
// not present a native or imported roll as safe (simulator contract).
test("unknown rules and invalid item numbers cannot authorize attacks", () => {
  const api = createSimulator({...buildCatalog("missing",probes),progression:coreProgression});
  const build = {scores:{...character.scores!,aSTR:18,aDEX:16,aCON:10,aWIS:10,aINT:10,aCHA:10},
    speed:30,levels:[{class:"Wizard"}]};
  const equipment = {size:"medium" as const,items:[sword]};
  for (const entry of [{id:"pAbsent"},{id:"pAbsent",permanentFromLevel:1}]) {
    const input = {build,equipment,entries:[entry],requireComplete:true,healthUnrestricted:true as const,
      imported:{Damage:{value:3,includes:[]}}};
    const result = api.evaluate(input);
    for (const id of ["Attack","Damage","speed","resistance:Wizard"]) expect(result.totals[id]!.status).toBe("unresolved");
    expect(result.totals.Damage!.lastKnown).toBe(3);
    expect(result.fields.tConcCheck).toBeUndefined();
    expect(api.attack(input,{mode:"single",weapon:"blade"}).available).toBe(false);
  }
  for (const value of [JSON.parse("null"),NaN,Infinity]) {
    for (const field of ["bonus","checkPenalty","failure","maxDex"])
      expect(() => engine.evaluate(request({...armor,defense:{...armor.defense!,[field]:value}}))).toThrow("Invalid numeric fact");
    for (const field of ["dice","sides","critical","enhancement"])
      expect(() => engine.evaluate(request({...sword,weapon:{...sword.weapon!,[field]:value}}))).toThrow("Invalid numeric fact");
    for (const item of [{...sword,quantity:value},{...sword,weight:value}])
      expect(() => engine.evaluate(request(item))).toThrow("Invalid numeric fact");
    for (const override of [{armorTraining:value},{slots:{ring:value}}])
      expect(() => api.evaluate({build,entries:[],equipment:{...equipment,...override}})).toThrow("Invalid numeric fact");
  }
});

// Simulator completeness contract. The loadout is valid. Only the
// build definition or grant is missing. A slot error on its own is
// independent of whether a rule exists.
test("missing build definitions cannot authorize a complete attack", () => {
  const host = feat({id:"fHost",name:"Host",grants:["pGhost"]});
  const rules = buildCatalog("missing",catalog({name:"Host",records:[host,feat({id:"fKnown",name:"Known"})]}));
  const api = createSimulator({...rules,
    progression:{...coreProgression,featureRules:{bravery:"pMissing"}}});
  const scores = {aSTR:18,aDEX:16,aCON:10,aWIS:10,aINT:10,aCHA:10};
  const equipment = {size:"medium" as const,items:[sword]};
  const fighter = {class:"Fighter",roll:5};
  const choose = (id:string) => ({...fighter,choices:{feat:[id]}});
  const plain = createSimulator({...rules,progression:coreProgression});
  const strict = {equipment,entries:[],requireComplete:true,healthUnrestricted:true} as const;
  for (const selection of [
    {levels:[fighter,choose("fAbsent")]},
    {levels:[{...fighter,choices:{feat:["fKnown","fAbsent"]}}]},
    {levels:[{...fighter,choices:{wizardFeat:["fAbsent"]}}]},
    {levels:[fighter],races:["rElf"]},
    {levels:[{class:"Cleric",choices:{domain:["fire","air"]}}]},
    {levels:[{class:"Wizard",choices:{school:["necromancy"]}}]},
  ]) {
    const input = {...strict,build:{scores,speed:30,...selection}};
    expect(plain.evaluate(input).context.missing).toContain("rule definition");
    expect(plain.attack(input,{weapon:"blade",mode:"single"}).available).toBe(false);
  }
  for (const levels of [[fighter,choose("fKnown")],[{class:"Cleric",choices:{domain:["air","air"]}}]]) {
    const result = plain.evaluate({...strict,build:{scores,speed:30,levels}});
    expect(result.advancement!.issues).toHaveLength(1);
    expect(result.advancement!.missingDefinitions).toEqual([]);
  }
  for (const levels of [[fighter,fighter],[fighter,{class:"Monk"},fighter]]) {
    const input = {build:{scores,speed:30,levels},equipment,entries:[]};
    expect(api.evaluate(input).totals.svWill!.status).toBe("unresolved");
    const imported = {svWill:{value:3,includes:[]}};
    expect(api.evaluate({...input,imported}).totals.svWill).toMatchObject({status:"unresolved",lastKnown:3});
  }
  const scoped = api.evaluate({build:{scores,speed:30,levels:[choose("fAbsent")]},equipment,entries:[]});
  expect(scoped.totals.svWill).toMatchObject({status:"calculated",omittedRules:["fAbsent"]});
  // A custom bonus slot may require both a compiled feat and a
  // progression option with a grant. Neither substitutes for the other.
  const restricted = createSimulator({...rules,progression:{...coreProgression,
    options:{...coreProgression.options,combatFeat:{fKnown:{}}},
    optionRequirements:{combatFeat:{fKnown:{requiresRule:true}}},
    featCategories:{combatFeat:["fKnown","fHost"]}}});
  for (const pick of ["fKnown","fHost"]) for (const prefix of [[],[fighter,fighter]]) {
    const levels = [...prefix,{...fighter,choices:{combatFeat:[pick]}}];
    const input = {...strict,build:{scores,speed:30,levels}};
    expect(restricted.evaluate(input).advancement!.missingDefinitions).toContain(pick);
    expect(restricted.attack(input,{weapon:"blade",mode:"single"}).available).toBe(false);
  }
  const rogue = {class:"Rogue",choices:{rogueTalent:["finesseRogue"]}};
  expect(plain.evaluate({...strict,build:{scores,speed:30,levels:[rogue]}}).advancement!.missingDefinitions)
    .toContain("finesseRogue");
  for (const levels of [[fighter,fighter],[choose("fAbsent")],[choose("fHost")]]) {
    const input = {build:{scores,speed:30,levels},equipment,entries:[],requireComplete:true,healthUnrestricted:true as const};
    const result = api.evaluate(input);
    expect(result.context.missing).toContain("rule definition");
    expect(result.totals.Attack!.status).toBe("unresolved");
    expect(api.attack(input,{weapon:"blade",mode:"single"}).available).toBe(false);
  }
  for (const explicit of [true,false]) {
    const build = {scores,speed:30,levels:[explicit ? fighter : choose("fHost")]};
    const entries = explicit ? [{id:"fHost",permanentFromLevel:1}] : [];
    expect(api.evaluate({build,entries,equipment}).totals.svWill!.status).toBe("unresolved");
  }
});

// Core Rulebook, Armor and Shields (Speed) and Fighter (Armor Training).
test("armor slows a 20-foot speed to 15 and fighter training lifts each limit separately", () => {
  const api = createSimulator({ ...buildCatalog("training",probes), progression: coreProgression });
  for (const kind of ["medium","heavy"] as const) {
    const equipment = { size: "medium", items: [{ ...armor, defense: { ...armor.defense!, kind } }] } as const;
    expect(api.evaluate({ character: { ...character, speed: 20 }, entries: [], equipment }).totals.speed!.value).toBe(15);
    for (const level of [2,3,4,5,6,7]) {
      const build = { scores: { aSTR: 18, aDEX: 16, aCON: 10, aINT: 10, aWIS: 10, aCHA: 10 }, speed: 30,
        levels: Array.from({ length: level }, () => ({ class: "Fighter", roll: 5 })) };
      expect(api.evaluate({ build, equipment, entries: [] }).totals.speed!.value)
        .toBe(level >= (kind === "medium" ? 3 : 7) ? 30 : 20);
    }
  }
});

// docs/simulator-calibration.md, Enhancement on a magic weapon. Core Rulebook, Stacking.
test("the highest enhancement applies once to each attack and damage roll", () => {
  const api = createSimulator(buildCatalog("edge",edge,adjustment({ id: "pGeneral", name: "General",
    effects: [add(checks.attack,enhancement(4)), add(damageBonus,enhancement(1)), add(damageBonus,1)] })));
  const magic = (enhancement: number): Item => ({ ...sword, weapon: { ...sword.weapon!, enhancement } });
  const pick = { attack: 0, damage: 0, attackAbility: null, damageAbility: null };
  const base = { ...character, weapons: { blade: pick, knife: pick } };
  const hit = { weapon: "blade", mode: "full" } as const;
  const run = (value: number, ...ids: string[]) => api.attack({ character: base,
    equipment: { size: "medium", items: [magic(value)] }, entries: ids.map(id => ({ id })) }, hit);
  expect(run(1).rows.map(r => [r.attack,r.bonus])).toEqual([[12,5],[7,5]]);
  for (const value of [0,1,2,3]) {
    const result = run(value,"pT20Edge");
    expect(result.available).toBe(true);
    expect(result.rows.map(r => [r.attack,r.bonus])).toEqual(value === 3 ? [[14,7],[9,7]] : [[13,6],[8,6]]);
    const row = result.rows[0]!;
    expect(row.bonusSource).toBe("blade");
    for (const sources of Object.values(row.enhancementSources)) {
      expect(sources.filter(s => s.applied)).toHaveLength(1);
      expect(sources.find(s => s.applied)!.amount).toBe(Math.max(2,value));
      if (value) expect(sources.find(s => !s.applied)!.suppressedBy).toBe(value === 1 ? "pT20Edge" : "blade");
    }
  }
  expect(run(3,"pGeneral","pT20Edge").rows[0]).toMatchObject({ attack: 15, bonus: 8,
    attackTerms: { general: 0, weapon: 0, enhancement: 4 }, damageTerms: { general: 1, weapon: 0, enhancement: 3 } });
  expect(api.attack({ character, equipment: { size: "medium", items: [magic(2)] },
    entries: [{ id: "pGeneral" }] }, hit).rows[0]).toMatchObject({ attack: 15, bonus: 7 });
  const knife: Item = { ...sword, instance: "knife", weapon: { ...sword.weapon!, enhancement: 3, grip: "light" } };
  const dual = api.attack({ character: base, equipment: { size: "medium", items: [magic(1),knife] },
    entries: [{ id: "pT20Edge" }] }, { weapon: "blade", mode: "twoWeapon", twoWeaponFighting: true, offHand: "knife" });
  expect(dual.rows.map(r => [r.attack,r.bonus])).toEqual([[11,6],[6,6],[12,5]]);
});

// docs/simulator-calibration.md, Weapon timing and procedure spelling.
test("an enhancement competes only on rolls that inherited it", () => {
  const api = createSimulator(buildCatalog("timing",timing));
  const pick = { attack: 0, damage: 0, attackAbility: null, damageAbility: null };
  const rows = [[12,5],[13,6],[13,5],[12,5],[12,5],[13,6],[15,6]] as const;
  for (const [pAdjust,[attack,bonus]] of rows.entries()) {
    const item = { ...sword, weapon: { ...sword.weapon!, enhancement: 1 } };
    const input = { character: { ...character, weapons: { blade: pick } },
      entries: [{ id: "pT20Late", fields: { pAdjust } }], equipment: { size: "medium", items: [item] } } as const;
    const result = api.evaluate(input);
    if (pAdjust === 0 || pAdjust === 4) expect(result.totals.cmb!.value).toBe(pAdjust === 4 ? 15 : 11);
    // Both calls now match the declaration. The second passes 3,
    // inferred from the successful exact-name call with 5 in Classic.
    expect(result.entries.pT20Late!.livename).toBe("Timing 5/3");
    const hits = api.attack(input,{ weapon: "blade", mode: "full" });
    expect(hits.rows.map(r => [r.attack,r.bonus])).toEqual([[attack,bonus],[attack - 5,bonus]]);
    const first = hits.rows[0]!;
    expect(first.attackTerms).toMatchObject({ weapon: 0, enhancement: attack - 11 });
    expect(first.damageTerms).toMatchObject({ weapon: 0, enhancement: bonus - 4 });
    expect(first.enhancementSources.attack.find(s => s.applied)!.instance).toBe(attack === 12 ? "blade" : "pT20Late");
    expect(first.enhancementSources.damage.find(s => s.applied)!.instance).toBe(bonus === 5 ? "blade" : "pT20Late");
    expect(result.totals.Attack!.value).toBe(pAdjust === 6 ? 4 : 0);
    expect(result.totals.Attack!.sources).toHaveLength(pAdjust === 6 ? 1 : 0);
    expect(result.totals.Damage!.sources).toEqual([]);
  }
});

// Core Rulebook, Stacking, and docs/simulator.md, imported totals.
// Each imported +4 includes the +3 general enhancement and another +1.
test("an imported enhancement competes once with the sword's own bonus", () => {
  const api = createSimulator(buildCatalog("imported", adjustment({ id: "pMagic", name: "Magic",
    effects: [add(checks.attack,enhancement(3)), add(damageBonus,enhancement(3))] })));
  const saved = { value: 4, includes: ["pMagic"] };
  for (const value of [1,3,5]) {
    const item = { ...sword, weapon: { ...sword.weapon!, enhancement: value } };
    const input = { ...request(item), entries: [{ id: "pMagic" }], imported: { Attack: saved, Damage: saved } };
    const hit = { weapon: "blade", mode: "single" } as const;
    expect(api.attack(input,hit).rows[0]).toMatchObject({ attack: value === 5 ? 17 : 15, bonus: value === 5 ? 10 : 8,
      attackTerms: { general: 1 }, damageTerms: { general: 1 } });
    expect(api.attack({ ...input, entries: [] },hit).available).toBe(false);
  }
});

// Core Rulebook, Armor and Shields, Encumbrance Effects, CMB and CMD. Synthetic armor from C1.
test("C1 worn defenses, stowing, penalties, Dexterity cap, load and movement", () => {
  const result = engine.evaluate(request(armor, shield));
  const values = (r: typeof result) => ["ac","touch","flatFooted","speed","skClimb","cmb","cmd"].map(k => r.totals[k]!.value);
  expect(values(result)).toEqual([18,12,16,20,-1,9,24]);
  expect(result.gear).toMatchObject({ checkPenalty: -5, failure: 40, attackPenalty: -2, lost: -1, capSource: "mail" });
  expect(result.totals.ac!.sources.find(s => s.target === "dexCap")!.applied).toBe(-1);
  const stowed = engine.evaluate(request(armor, { ...shield, location: "stowed" }));
  expect(values(stowed)).toEqual([16,12,14,20,1,11,24]);
  expect(stowed.gear!.weight).toBe(40);
  const heavy = engine.evaluate(request(armor, { id: "ore", instance: "pack", weight: 180, location: "stowed" }));
  expect(heavy.gear).toMatchObject({ load: "heavy", maxDex: 1, checkPenalty: -6 });
  expect(heavy.totals.ac!.value).toBe(15);
  const ward = engine.evaluate({ ...request({ ...armor, defense: { ...armor.defense!, bonus: 2 } }),
    entries: [{ id: "pT20Mage" }] });
  expect(ward.totals.ac!.value).toBe(16);
  expect(ward.totals.ac!.sources.find(s => s.instance === "mail" && s.field === "tACArmor")!.suppressedBy).toBe("pT20Mage");
});

// Core Rulebook, Longsword, Full Attack, Two-Weapon Fighting and Ammunition.
test("C2 weapon use separates grip, off hand, ranged attacks and ammunition", () => {
  const strike = { weapon: "blade", mode: "full" } as const;
  const hits = engine.attack(request(sword), strike);
  expect(hits.rows.map(r => r.attack)).toEqual([11,6]);
  expect(hits.rows[0]).toMatchObject({ dice: 1, sides: 8, bonus: 4 });
  const two = { ...strike, mode: "twoHanded" } as const;
  expect(engine.attack(request(sword), two).rows[0]!.bonus).toBe(6);
  expect(engine.attack(request(sword, shield), two).available).toBe(false);
  const knife: Item = { ...sword, instance: "knife", weapon: { ...sword.weapon!, grip: "light", sides: 4 } };
  expect(engine.attack(request(sword, knife), { ...strike, mode: "twoWeapon", offHand: "knife",
    twoWeaponFighting: true }).rows.map(r => [r.attack,r.bonus])).toEqual([[9,4],[4,4],[9,2]]);
  const bow: Item = { ...sword, weapon: { ...sword.weapon!, ranged: true, grip: "two", ammunition: "arrow" } };
  const ranged = request(bow, { id: "arrow", instance: "quiver", weight: 0.1, quantity: 5, location: "stowed" });
  const shots = { ...strike, ammunition: "quiver" };
  expect(engine.attack(ranged, shots).costs).toEqual([]);
  expect(engine.attack(ranged, shots).rows.map(r => r.attack)).toEqual([10,5]);
  expect(engine.attack(ranged, { ...shots, use: true }).costs).toEqual([{ instance: "quiver", before: 5, after: 3 }]);
});

// Core Combat, Damage and Attacks of Opportunity. One melee strike uses
// 1.5 times the Strength bonus when the longsword is held in both hands.
test("two hands change single-strike damage without granting iterative attacks", () => {
  const held: Item = { ...sword,weapon:{ ...sword.weapon!,grip:"two" } };
  for (const opportunity of [false,true]) {
    const strike = { weapon:"blade",mode:"single" as const,opportunity };
    const result = engine.attack(request(held),strike);
    expect(result.available).toBe(true);
    expect(result.rows).toMatchObject([{ attack:11,bonus:6 }]);
    expect(engine.attack(request(held,shield),strike).available).toBe(false);
  }
});

// Core Equipment, Ammunition, and Rogue, Sneak Attack. Only a possible
// attack or a reported hit needs a precision eligibility decision.
test("a rejected attack asks no precision questions even when validation fails after a roll", () => {
  const bow: Item = { ...sword,weapon:{ ...sword.weapon!,ranged:true,ammunition:"arrow" } };
  const rogue: Request = { character:{ ...character,sneakAttack:2 },entries:[],
    equipment:{ size:"medium",items:[bow] } };
  const strike = { weapon:"blade",mode:"single" } as const;
  for (const attack of [strike,{ ...strike,outcomes:[{hit:true}] }]) {
    const rejected = engine.attack(rogue,attack);
    expect(rejected.reasons).toContain("Insufficient ammunition");
    expect(rejected.decisions).toEqual([]);
  }
  const equipped = { ...rogue,equipment:{ size:"medium" as const,items:[sword] } };
  const full = { ...strike,mode:"full" as const };
  expect(engine.attack(equipped,{ ...full,outcomes:[{hit:true}] }).decisions).toEqual([]);
  expect(engine.attack(equipped,{ ...full,outcomes:[{hit:false},{hit:true}] }).decisions)
    .toEqual(["Precision eligibility for strike 2"]);
});

// Core Combat, Threatened Squares, Making an Attack of Opportunity and Flanking.
// BAB +7, Dex +3 with the bow. Only the melee attack gets the +2 for flanking.
test("a ranged attack cannot threaten or flank, even with ammunition ready", () => {
  const bow: Item = { id:"wLongbow",instance:"bow",weight:3,location:"equipped",
    weapon:{ grip:"two",critical:3,dice:1,sides:8,proficient:true,ranged:true,ammunition:"arrow" } };
  const arrows: Item = { id:"arrow",instance:"quiver",weight:0.1,quantity:5,location:"stowed" };
  const shot = { weapon:"bow",mode:"single",ammunition:"quiver",use:true } as const;
  const ranged = request(bow,arrows);
  const normal = engine.attack(ranged,{ ...shot,flanking:true });
  expect(normal.available).toBe(true);
  expect(normal.rows[0]).toMatchObject({ attack:10,attackTerms:{ flanking:0 } });
  expect(normal.costs).toEqual([{ instance:"quiver",before:5,after:4 }]);
  const blocked = engine.attack(ranged,{ ...shot,opportunity:true });
  expect(blocked).toMatchObject({ available:false,rows:[],hits:[],costs:[] });
  expect(blocked.reasons).toContain("Opportunity attacks require a melee weapon");

  const thrown: Item = { ...sword,weapon:{ ...sword.weapon!,ranged:true,strength:"full" } };
  const strike = { weapon:"blade",mode:"single",opportunity:true } as const;
  const rogue: Request = { character:{ ...character,sneakAttack:2 },entries:[],
    equipment:{ size:"medium",items:[thrown] } };
  expect(engine.attack(rogue,strike)).toMatchObject({ available:false,decisions:[],rows:[] });
  const melee = engine.attack(request(sword),{ ...strike,flanking:true });
  expect(melee.available).toBe(true);
  expect(melee.rows[0]).toMatchObject({ attack:13,attackTerms:{ flanking:2 } });
  expect(engine.attack(request(sword),{ ...strike,concealment:"total" }).available).toBe(false);
  expect(engine.attack(request(sword),{ ...strike,mode:"full" }).available).toBe(false);
});

// Core Rogue, Sneak Attack. Concealment rules out precision damage even on a hit.
test("concealment prevents precision damage and skips the eligibility question", () => {
  const rogue: Request = { character:{ ...character,sneakAttack:2 },entries:[],
    equipment:{ size:"medium",items:[sword] } };
  for (const concealment of ["partial","total"] as const) {
    const strike = { weapon:"blade",mode:"single",concealment } as const;
    for (const attack of [
      strike,
      { ...strike,precisionEligible:true },
      { ...strike,outcomes:[{ hit:true }] },
      { ...strike,outcomes:[{ hit:true,precisionEligible:true }] },
    ])
      expect(engine.attack(rogue,attack)).toMatchObject({
        available:true,decisions:[],rows:[{ precisionDice:0 }] });
  }
});

// Core Rogue, Sneak Attack, Trapfinding, Evasion and Uncanny Dodge.
test("C3 precision dice are conditional and never multiplied by a critical", () => {
  const rogue = { ...request(sword), character: { ...character, classes: { Rogue: 3 } } } as Request;
  const hit = { weapon: "blade", mode: "single", critical: true } as const;
  expect(engine.attack(rogue, hit).decisions).toHaveLength(1);
  for (const precisionEligible of [false,true])
    expect(engine.attack(rogue, { ...hit, precisionEligible }).rows[0]).toMatchObject({
      dice: 2, sides: 8, bonus: 8, precisionDice: precisionEligible ? 2 : 0, precisionSides: 6 });
  expect(engine.evaluate(rogue).defenses).toMatchObject({ trapfinding: 1, evasion: true, uncannyDodge: false });
  const trained = engine.evaluate({ character: { ...character, classes: { Rogue: 4 } },
    equipment: { size: "medium", items: [armor] }, entries: [] });
  expect(trained.defenses).toMatchObject({ trapfinding: 2, evasion: false, uncannyDodge: true });
  expect(trained.totals.flatFooted!.value).toBe(16);
});

// Core Rulebook, Protection from Energy, Damage Reduction, Injury and Death.
test("C4 absorb, expire and propose the wound without touching unrelated effects", () => {
  const health = { hp: 40, maximum: 40, constitution: 12 };
  expect(damage(health,[],{ amount: 51 }).condition).toBe("dying");
  expect(damage(health,[],{ amount: 52 }).condition).toBe("dead");
  const cold = { instance: "cold", kind: "resistance", energy: "cold", amount: 5 } as const;
  const ward = { instance: "fire", kind: "protection", energy: "fire", remaining: 12 } as const;
  const hit = damage(health, [ward,cold], { amount: 17, energy: "fire" });
  expect(hit).toMatchObject({ health: { hp: 35 }, expired: ["fire"], effects: [cold] });
  expect([health.hp,ward.remaining]).toEqual([40,12]);
  expect(damage({ ...health, temporary: 3 }, [cold], { amount: 10, energy: "cold" }).health.hp).toBe(38);
  const dr = { instance: "hide", kind: "reduction", amount: 5, bypass: "silver" } as const;
  expect(damage(health,[dr],{ amount: 10, nonlethal: true }).health.nonlethal).toBe(5);
  const wound = damage(health,[dr],{ amount: 42, properties: ["silver"] });
  expect(wound.condition).toBe("dying");
  expect(recover(wound.health, "stabilize").condition).toBe("stable");
  expect(recover(wound.health, "failedCheck").health.hp).toBe(-3);
});

// rules/harrowing.ts and docs/simulator.md, Harrowing controls. Seven +1,
// one +2 and one penalty. One of the seven uses has already been spent.
test("C5 reload saved grants and spending through the real tracker scripts", () => {
  const Notes = "P1711" + "0".repeat(15) + "R".repeat(12) + "1" + "0".repeat(11);
  const input = { character, entries: [{ id: "pT20Harrow", fields: { Notes } }] };
  const result = engine.evaluate(input);
  expect(result.diagnostics).toEqual([]);
  expect(result.entries.pT20Harrow!.Notes).toBe(Notes);
  expect(result.entries["pT20Harrow/T20HaUse/1"]!.livename).toContain("(6/7)");
  expect(engine.evaluate(JSON.parse(JSON.stringify(input)))).toEqual(result);
});

// Shared pool contract. Rest replenishes only explicitly eligible pools.
test("C5 spend through either source and restore through the other", () => {
  const input = { ...request({ id: "potion", instance: "vial", weight: 1, location: "consumed" }),
    entries: [{ id: "pT20Mage" },{ id: "pT20Shld" }],
    controls: ["pT20Mage","pT20Shld"].map(instance => ({ instance, pool: "gear", cost: 1 })),
    resources: [{ id: "gear", spent: 0, maximum: 1 }, { id: "day", spent: 1, maximum: 1, recovery: "rest" as const }] };
  const spent = engine.resolve(input, "pT20Mage").change!;
  const used = { ...input, resources: input.resources.map(p => p.id === spent.pool ? { ...p, spent: spent.after } : p) };
  expect(engine.evaluate(used).actions.map(a => a.remaining)).toEqual([0,0]);
  expect(engine.resolve(used, "pT20Shld", "restore").change!.after).toBe(0);
  expect(engine.evaluate(input).actions.map(a => a.remaining)).toEqual([1,1]);
  expect(engine.rest(used).changes).toEqual([{ pool: "day", before: 1, after: 0 }]);
  expect(engine.evaluate(used).gear!.weight).toBe(0);
});

// Public import contract. Strength determines carrying capacity, attack,
// damage and both maneuver values. Never substitute the pre-effect score.
test("a failed Strength rule prevents attacks and invalidates load and maneuver results", () => {
  const rule = adjustment({ id: "pPower", name: "Power", effects: [
    add(abilityScore("STR"),4), add(checks.will,abilityModifier("CHA")),
  ] });
  const api = createSimulator({ ...buildCatalog("load",rule), progression: coreProgression });
  const input: Request = { ...request(sword, { id: "pack", instance: "pack", location: "stowed", weight: 36 }),
    character: { ...character, classes: { Rogue: 2 }, scores: { aSTR: 10, aDEX: 16, aWIS: 10 },
      skills: { skStealth: { base: 0, ability: "aDEX" } } }, entries: [{ id: "pPower" }] } as Request;
  const result = api.evaluate(input);
  expect(result.defenses.evasion).toBeUndefined();
  expect(result.gear!.checkPenalty).toBeUndefined();
  for (const failed of [true,false]) {
    const light = api.evaluate({ character: { classes: { Rogue: 2 }, scores: failed ? { aSTR: 10 } : {} },
      entries: failed ? input.entries : [], equipment: { size: "medium", items: [
        { id: "pack", instance: "pack", location: "stowed", weight: 30 },
      ] } });
    expect(light.gear!.evasion).toBeUndefined();
    expect(light.defenses.evasion).toBeUndefined();
  }
  for (const id of ["ac","touch","speed","skStealth","cmb","cmd"]) expect(result.totals[id]!.status).toBe("unresolved");
  expect(api.attack(input,{ weapon: "blade", mode: "single" }).available).toBe(false);
  const imported = { cmb: { value: 7, includes: [] }, cmd: { value: 20, includes: [] } };
  const restored = api.evaluate({ ...input, imported });
  for (const id of ["cmb","cmd"]) expect(restored.totals[id]!.status).toBe("unresolved");
  const saved = { value: 4, includes: [] };
  const only = api.evaluate({ entries: input.entries, character: { scores: { aSTR: 10, aDEX: 10 } },
    equipment: { size: "medium", items: [sword] }, imported: { skStealth: saved, skPercep: saved } });
  expect(only.totals.skStealth).toMatchObject({ status: "unresolved", lastKnown: 4 });
  expect(only.totals.skPercep!.status).toBe("imported");
  const uncertain = api.evaluate({ ...input, equipment: { size: "medium", items: [
    { id: "pack", instance: "pack", location: "stowed", weight: 101 },
  ] } });
  expect(uncertain.gear!.load).toBe("unknown");
  expect(uncertain.gear!.capacity).toBeUndefined();
  expect(uncertain.gear!.problems).toEqual(["Unresolved Strength for load"]);
});

// Core Rulebook, Armor Check Penalty, Encumbrance Effects and Rogue Evasion.
test("imports track the effective armor or load penalty without requiring a native skill", () => {
  const api = createSimulator({ ...buildCatalog("penalties",probes), progression: coreProgression });
  const rogue = { scores: { aSTR: 10, aDEX: 10 }, classes: { Rogue: 2 } };
  const pack = (weight: number): Item => ({ id: "pack", instance: "pack", location: "stowed", weight });
  const gear = (item: Item) => ({ size: "medium" as const, items: [item] });
  for (const [item,source] of [[armor,"mail"],[pack(40),"load"],[pack(90),"load"]] as const) {
    for (const supplied of [rogue,{ ...rogue, skills: { skStealth: { base: 0 }, skClimb: { base: 0 } } }]) {
      for (const includes of [[],[source]]) {
        const saved = { value: 4, includes };
        const result = api.evaluate({ character: supplied, equipment: gear(item), entries: [],
          imported: { skStealth: saved, skClimb: saved, skPercep: { value: 4, includes: [] } } });
        for (const field of ["skStealth","skClimb"])
          expect(result.totals[field]).toMatchObject(includes.length
            ? { status: "imported", value: 4 } : { status: "unresolved", lastKnown: 4 });
        expect(result.totals.skPercep!.status).toBe("imported");
      }
    }
  }
  const overloaded = api.evaluate({ character: rogue, equipment: gear(pack(500)), entries: [] });
  expect(overloaded.gear).toMatchObject({ load: "overloaded", evasion: false });
  expect(overloaded.defenses.evasion).toBe(false);
});

// Core Rulebook, Carrying Capacity. Above the last table entry the caller
// must distinguish carrying from lifting or dragging (docs/simulator.md).
test("maximum load is inclusive and overload cannot silently restore unencumbered totals", () => {
  const rogue = { scores: { aSTR: 10, aDEX: 18 }, speed: 30, classes: { Rogue: 2 },
    skills: { skStealth: { base: 0, ability: "aDEX" as const }, skPercep: { base: 2 } } };
  const fields = ["skStealth", "ac", "touch", "speed"];
  for (const weight of [100,101,201]) {
    const input = { character: rogue, entries: [], equipment: { size: "medium", items: [
      { id: "pack", instance: "pack", location: "stowed", weight },
    ] } } as const;
    const result = engine.evaluate(input);
    expect(result.gear!.capacity).toBe(100);
    expect(result.totals.skPercep!.value).toBe(2);
    if (weight === 100) expect(fields.map(id => result.totals[id]!.value)).toEqual([-2,11,11,20]);
    else {
      expect(result.gear!.checkPenalty).toBeUndefined();
      expect(result.totals.flatFooted!.value).toBe(10);
      const veteran = engine.evaluate({ ...input, character: { ...rogue, classes: { Rogue: 4 } } });
      expect(veteran.totals.flatFooted!.status).toBe("unresolved");
      for (const id of fields) {
        expect(result.totals[id]!.status).toBe("unresolved");
        expect(result.diagnostics.some(d => d.field === id && d.instance === "load")).toBe(true);
      }
    }
    for (const includes of [[],["load"]]) {
      const imported = Object.fromEntries(fields.map(id => [id,{ value: 0, includes }]));
      const restored = engine.evaluate({ ...input, imported });
      // A missing heavy-load penalty also names "load" at 100 lb.
      // Only the higher weights exceed capacity (simulator-calibration.md).
      for (const field of fields) expect(restored.diagnostics.some(d =>
        d.field === field && d.instance === "load" && d.message.includes("exceeds maximum load"))).toBe(weight > 100);
      for (const id of fields) expect(restored.totals[id]).toMatchObject(weight === 100 && includes.length
        ? { status: "imported", value: 0 } : { status: "unresolved", lastKnown: 0 });
    }
  }
});

// Import contract (docs/simulator.md). Each independent cause must remain
// visible when a second problem prevents recalculation.
test("overload retains armor sources, expired and new wards, and missing base facts", () => {
  const api = createSimulator({ ...buildCatalog("overload",probes), progression: coreProgression });
  for (const weight of [10,101]) {
    const pack: Item = { id: "pack", instance: "pack", location: "stowed", weight };
    const input = { character: { scores: { aSTR: 10 } }, entries: [], equipment: { size: "medium", items: [pack] } } as const;
    const missing = api.evaluate(input);
    for (const [field,id] of [["ac","aDEX"],["speed","speed"]]) {
      expect(missing.diagnostics.some(d => d.field === field && d.id === id)).toBe(true);
      expect(missing.diagnostics.some(d => d.field === field && d.instance === "load")).toBe(weight > 100);
    }
    const imported = { ac: { value: 18, includes: ["ward-1"] }, skStealth: { value: 4, includes: [] } };
    const result = api.evaluate({ ...input, imported, entries: [{ id: "pT20Mage", instance: "ward-2" }] });
    const causes = result.diagnostics.filter(d => d.field === "ac").map(d => d.instance).sort();
    expect(causes).toEqual(weight > 100 ? ["load","ward-1","ward-2"] : ["ward-1","ward-2"]);
    expect(result.totals.skStealth).toMatchObject(weight > 100
      ? { status: "unresolved", lastKnown: 4 } : { status: "imported", value: 4 });
    if (weight > 100) {
      const armored = api.evaluate({ ...input, character: { scores: { aSTR: 10, aDEX: 18 } },
        equipment: { size: "medium", items: [pack,armor] } });
      expect(armored.gear!.maxDex).toBeUndefined();
      expect(armored.gear!.lost).toBeUndefined();
      expect(armored.totals.ac!.sources.some(s => s.instance === "mail" && s.field === "tACArmor")).toBe(true);
    }
  }
});

// Core Rulebook, Armor Check Penalty and Encumbrance Effects. Add armor
// and shield penalties, then use the worse of that sum and encumbrance.
test("imported skill penalties track every contributing item or the overriding load", () => {
  const api = createSimulator({ ...buildCatalog("combined",probes), progression: coreProgression });
  const pack: Item = { id: "pack", instance: "pack", location: "stowed", weight: 60 };
  const status = (extra: Item, includes: string[]) => api.evaluate({
    character: { scores: { aSTR: 10, aDEX: 10 } }, entries: [],
    equipment: { size: "medium", items: [armor, extra] }, imported: { skStealth: { value: 3, includes } },
  }).totals.skStealth!.status;
  expect(status(pack,["load"])).toBe("imported");
  expect(status(pack,["mail"])).toBe("unresolved");
  expect(status(shield,["mail"])).toBe("unresolved");
  expect(status(shield,["guard"])).toBe("unresolved");
  expect(status(shield,["mail","guard"])).toBe("imported");
});

// Core Rulebook, Armor and Shields, initiative as a Dexterity check, and encumbrance.
test("armor and size have stable import IDs and nonproficiency explains initiative", () => {
  const small = { size: "small", items: [armor] } as const;
  const saved = { ac: { value: 17, includes: ["size","mail"] }, speed: { value: 20, includes: ["mail"] },
    skClimb: { value: 1, includes: ["mail"] }, Attack: { value: 1, includes: ["size"] } };
  const kept = engine.evaluate({ character, equipment: small, imported: saved, entries: [] });
  expect(kept.gear!.capacity).toBe(225);
  for (const id of Object.keys(saved)) expect(kept.totals[id]!.status).toBe("imported");
  const bare = engine.evaluate({ character, equipment: { ...small, items: [{ ...armor, location: "stowed" }] },
    imported: saved, entries: [] });
  for (const id of ["ac","skClimb","speed"]) expect(bare.totals[id]!.status).toBe("unresolved");
  const exposed = engine.evaluate(request(shield));
  expect(exposed.totals.Initiative).toMatchObject({ value: 1, sources: [{ instance: "guard", applied: -2 }] });
  expect(engine.evaluate({ ...request(shield), imported: { Initiative: { value: 3, includes: [] } } })
    .totals.Initiative!.status).toBe("unresolved");
  const trained = engine.evaluate({ character, entries: [], equipment: { size: "large", armorTraining: 1, items: [armor] } });
  expect(trained.gear).toMatchObject({ capacity: 600, maxDex: 3, checkPenalty: -2 });
  expect([trained.totals.ac!.value,trained.totals.speed!.value,trained.totals.cmd!.value]).toEqual([16,30,25]);
});

// docs/simulator.md, Weapon calibration. A fixed pick adds to both attack and damage.
test("item IDs bind to local weapon bonuses and single ammunition defaults to one", () => {
  const rule = adjustment({ id: "pBlade", name: "Blade", effects: [add(weaponBonus(pickOf(weapons.dagger)),1)] });
  const api = createSimulator(buildCatalog("weapons",rule));
  const dagger = { ...sword, id: "wDagger" };
  const input: Request = { character: { ...character, weapons: {
    wDagger: { attack: 7, damage: 0, attackAbility: "aSTR", damageAbility: "aSTR" },
  } }, equipment: { size: "medium", items: [dagger] }, entries: [{ id: rule.id }] };
  const hit = api.attack(input,{ weapon: "blade", mode: "single" });
  expect(hit.rows[0]).toMatchObject({ attack: 12, bonus: 5 });
  const bow = { ...sword, weapon: { ...sword.weapon!, ranged: true, ammunition: "arrow" } };
  const stack: Item = { id: "arrow", instance: "last", weight: 0.1, location: "stowed" };
  expect(engine.attack(request(bow,stack), { weapon: "blade", mode: "single", ammunition: "last", use: true }).costs)
    .toEqual([{ instance: "last", before: 1, after: 0 }]);
});

// Core Rulebook, Injury and Death, Temporary Hit Points and Nonlethal Damage.
// Temporary HP add to current HP. Nonlethal damage is tracked separately.
test("nonlethal thresholds, overflow and stabilization by healing", () => {
  const health = { hp: 4, maximum: 20, constitution: 12 };
  expect(damage({ ...health, temporary: 10 }, [], { amount: 5, nonlethal: true }).condition).toBe("conscious");
  expect(damage(health,[],{ amount: 23, nonlethal: true }).health).toMatchObject({ hp: 1, nonlethal: 20 });
  expect(recover({ ...health, hp: -5 },2).condition).toBe("stable");
});

// Failed conditional modifiers must block both the weapon result and use.
// The simulator's known tag filter limits this to the affected picks.
test("failed weapon loops and fixed references cover instance and definition IDs", () => {
  const slashing = { type: "weapon", group: "wType", tag: "S" } as const;
  const check = atLeast(abilityModifier("CHA"),1);
  const api = createSimulator(buildCatalog("failed",[
    adjustment({ id: "pAll", name: "All", effects: [
      when(check,forEach(hero.weapons,w => [add(weaponBonus(w),2)]))] }),
    adjustment({ id: "pSlash", name: "Slash", effects: [
      when(check,forEach(where(hero.weapons,slashing),w => [add(weaponBonus(w),2)]))] }),
    adjustment({ id: "pFixed", name: "Fixed", effects: [when(check,add(weaponBonus(pickOf(weapons.dagger)),2))] }),
  ]));
  const pick = { attack: 7, damage: 0, attackAbility: "aSTR" as const, damageAbility: "aSTR" as const };
  const distinct: Request = { character: { ...character, weapons: {
    blade: { ...pick, tags: ["wType.P"] }, wDagger: { ...pick, tags: ["wType.S"] },
  } }, equipment: { size: "medium", items: [{ ...sword, id: "wDagger" }] }, entries: [{ id: "pSlash" }] };
  expect(api.evaluate(distinct).weapons.wDagger).toBeUndefined();
  expect(api.evaluate(distinct).weapons.blade).toBeDefined();
  expect(api.attack(distinct,{ weapon: "blade", mode: "single" }).available).toBe(true);
  const both = api.evaluate({ ...distinct, character: { ...character, weapons: { blade: pick } },
    entries: [{ id: "pAll" }, { id: "pFixed" }], imported: { blade: { value: 7, includes: [] } } });
  expect(both.diagnostics.find(d => d.field === "blade")!.id).toBe("pAll");
  for (const id of ["pAll","pSlash","pFixed"]) for (const key of ["blade","wDagger"]) {
    const input: Request = { character: { ...character, weapons: {
      [key]: { ...pick, tags: ["wType.S"] }, wClub: { ...pick, tags: ["wType.B"] },
    } }, equipment: { size: "medium", items: [{ ...sword, id: "wDagger" }] }, entries: [{ id }] };
    const result = api.evaluate(input);
    expect(result.weapons[key]).toBeUndefined();
    expect(api.attack(input,{ weapon: "blade", mode: "single" }).available).toBe(false);
    if (id === "pSlash") expect(result.weapons.wClub).toBeDefined();
  }
});
