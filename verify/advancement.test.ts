import { expect, test } from "bun:test";
import { createSimulator, type Level } from "type20/simulator";
import { coreProgression } from "type20/simulator/core";
import { buildCatalog } from "type20/simulator/build";

// Core Rulebook, Tables 3–1, Cleric, Fighter, Rogue, Wizard and NPC Classes, Warrior.
// Read down the printed columns, independently of the runtime progression formulas.
const full = [1,2,3,4,5,6,7,8,9,10,11,12,13,14,15,16,17,18,19,20];
const medium = [0,1,2,3,3,4,5,6,6,7,8,9,9,10,11,12,12,13,14,15];
const half = [0,1,1,2,2,3,3,4,4,5,5,6,6,7,7,8,8,9,9,10];
const strong = [2,3,3,4,4,5,5,6,6,7,7,8,8,9,9,10,10,11,11,12];
const weak = [0,0,1,1,1,2,2,2,3,3,3,4,4,4,5,5,5,6,6,6];
const general = [1,3,5,7,9,11,13,15,17,19];
const tables = {
  Fighter: [full,strong,weak,weak], Rogue: [medium,weak,strong,weak], Wizard: [half,weak,weak,strong],
  Cleric: [medium,strong,weak,strong], Warrior: [full,strong,weak,weak],
};
type Class = keyof typeof tables;
// A plus marks a choice in the Special column. Include the powers of the
// chosen school (universalist) and domains (air and knowledge).
const specials: Record<Class,string[]> = {
  Fighter: [
    "+combatFeat","bravery +combatFeat","armorTraining","+combatFeat","+weaponTraining",
    "bravery +combatFeat","armorTraining","+combatFeat","+weaponTraining","bravery +combatFeat",
    "armorTraining","+combatFeat","+weaponTraining","bravery +combatFeat","armorTraining",
    "+combatFeat","+weaponTraining","bravery +combatFeat","armorMastery","+combatFeat +weaponMastery",
  ],
  Rogue: [
    "sneakAttack trapfinding","evasion +rogueTalent","sneakAttack trapSense","uncannyDodge +rogueTalent",
    "sneakAttack","trapSense +rogueTalent","sneakAttack","improvedUncannyDodge +rogueTalent",
    "sneakAttack trapSense","advancedTalents +rogueTalent","sneakAttack","trapSense +rogueTalent",
    "sneakAttack","+rogueTalent","sneakAttack trapSense","+rogueTalent","sneakAttack","trapSense +rogueTalent",
    "sneakAttack","masterStrike +rogueTalent",
  ],
  Wizard: [
    "cantrips scribeScroll +school +bond handOfTheApprentice","","","","+wizardFeat",
    "","","metamagicMastery","","+wizardFeat","","","","","+wizardFeat","","","","","+wizardFeat",
  ],
  Cleric: [
    "aura channelEnergy orisons spontaneousConversion +domain +domain lightningArc loreKeeper",
    "","channelEnergy","","channelEnergy","electricityResistance remoteViewing","channelEnergy","",
    "channelEnergy","","channelEnergy","electricityResistance","channelEnergy","","channelEnergy","",
    "channelEnergy","","channelEnergy","electricityImmunity",
  ],
  Warrior: Array(20).fill(""),
};
const { evaluate } = createSimulator({ ...buildCatalog("classes"), progression: coreProgression });
const scores = { aSTR: 10, aDEX: 10, aCON: 10, aINT: 10, aWIS: 10, aCHA: 10 };
function run(levels: Level[]) {
  return evaluate({ build: { scores, speed: 30, levels }, entries: [] }).advancement!;
}
function row(id: Class, n: number) {
  return tables[id].map(column => column[n-1]!);
}
const classes = Object.keys(tables) as Class[];
for (const id of classes) test("B5 every " + id + " level and change of class", () => {
  const levels: Level[] = [];
  for (const n of full) {
    const level: Level = { class: id, roll: 3 };
    if (n === 1 && id === "Wizard") level.choices = { school: ["universalist"], bond: ["object"] };
    if (n === 1 && id === "Cleric") level.choices = { domain: ["air","knowledge"] };
    levels.push(level);
    const result = run(levels);
    expect(result.issues).toEqual([]);
    const numbers = [result.bab,result.saves.svFort,result.saves.svRef,result.saves.svWill];
    expect(numbers).toEqual(row(id,n));
    const step = result.history.at(-1)!;
    expect(step.die).toBe(({ Warrior: 10, Fighter: 10, Rogue: 8, Wizard: 6, Cleric: 8 })[id]);
    expect(step.ranks).toBe(id === "Rogue" ? 8 : 2);
    expect(step.budget.feat ?? 0).toBe(Number(general.includes(n)));
    expect(result.outstanding.some(x => x.level === n && x.field === "increase")).toBe([4,8,12,16,20].includes(n));
    const choices = Object.entries(step.budget).filter(([name]) => name !== "feat")
      .flatMap(([name,count]) => Array<string>(count).fill("+" + name));
    expect([...step.unlocks,...choices].sort()).toEqual(specials[id][n-1]!.split(" ").filter(Boolean).sort());
    if (n === 20) continue;
    for (const second of classes) if (second !== id) {
      const mixed = run([...levels, { class: second, roll: 2 }]);
      const firstRow = row(second,1);
      expect([mixed.bab,mixed.saves.svFort,mixed.saves.svRef,mixed.saves.svWill])
        .toEqual(numbers.map((x,i) => x + firstRow[i]!));
      expect(mixed.history.at(-1)!.classLevel).toBe(1);
      expect(mixed.history.at(-1)!.budget.feat ?? 0).toBe(Number(general.includes(n+1)));
    }
  }
});
