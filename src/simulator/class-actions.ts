import { modifier } from "./advancement";
import type { Character } from "./pathfinder";

export type FamiliarBase = {
  dice:number;
  naturalArmor:number;
  sizeAttack:number;
  strength:number;
  dexterity:number;
  constitution:number;
  wisdom:number;
  ranks?:Readonly<Record<string,number>>;
};

// Core Wizard, Familiar Basics and Familiar Ability Descriptions.
export function familiarStats(level:number, master:Character, dice:number, hp:number | undefined, base?:FamiliarBase) {
  const step = Math.ceil(level / 2);
  const derived = { intelligence:5+step, naturalArmorIncrease:step, improvedEvasion:true, shareSpells:true,
    deliverTouch:level >= 3, speakWithMaster:level >= 5, speakWithKind:level >= 7, scry:level >= 13,
    ...(level >= 11 && {spellResistance:level+5}), ...(hp !== undefined && {hp:Math.floor(hp/2)}),
    ...(master.bab !== undefined && {bab:master.bab}) };
  if (!base) return derived;
  const ranks = {...base.ranks};
  const unresolvedRanks:string[] = [];
  for (const [id,skill] of Object.entries(master.skills ?? {})) {
    if (skill.ranksUnresolved) {
      delete ranks[id];
      unresolvedRanks.push(id);
    } else if (skill.ranks) ranks[id] = Math.max(ranks[id] ?? 0,skill.ranks);
  }
  const saves = master.saves;
  return {...derived, ranks, unresolvedRanks, effectiveDice:Math.max(base.dice,dice), naturalArmor:base.naturalArmor+step,
    ...(master.bab !== undefined && {melee:master.bab+base.sizeAttack+modifier(Math.max(base.strength,base.dexterity))}),
    saves:{
      ...(saves?.svFort !== undefined && {svFort:Math.max(2,saves.svFort)+modifier(base.constitution)}),
      ...(saves?.svRef !== undefined && {svRef:Math.max(2,saves.svRef)+modifier(base.dexterity)}),
      ...(saves?.svWill !== undefined && {svWill:Math.max(0,saves.svWill)+modifier(base.wisdom)}),
    }};
}

export type MasterStrike = {
  rogue:string;
  target:string;
  sneakDamage:boolean;
  immune:boolean;
  result:"sleep" | "paralysis" | "slain";
  saved?:boolean;
};

// Core Rogue, Master Strike. The caller records the immunity for this
// rogue and target even when the Fortitude save succeeds.
export function strike(level:number, intelligence:number | undefined, limits:string[], input:MasterStrike) {
  const reasons = [...limits];
  if (level < 20 || !input.sneakDamage) reasons.push("Master Strike requires a level 20 rogue dealing sneak damage");
  if (input.immune || !input.target || !input.rogue) reasons.push("Eligible target and rogue required");
  if (intelligence === undefined) reasons.push("Unresolved Intelligence");
  const dc = intelligence === undefined ? undefined : 10+Math.floor(level/2)+modifier(intelligence);
  const resolved = reasons.length === 0 && input.saved !== undefined;
  const duration = input.result === "sleep" ? {dice:1,sides:4,unit:"hours"} :
    input.result === "paralysis" ? {dice:2,sides:6,unit:"rounds"} : undefined;
  return {reasons,dc,save:"Fortitude",resolved,
    ...(resolved && {immunity:{rogue:input.rogue,target:input.target,hours:24}}),
    ...(resolved && !input.saved && {result:input.result,...(duration && {duration})})};
}
