import {
  add, adjustment, equal, grant, plus, when, where,
  type Action, type Amount, type Filter, type Label, type PickRef, type Predicate, type Stat,
} from "../adjustment";
import { naturalAttacks } from "./natural-attacks";
import { components, records } from "./components";

export function adjustmentStorageProbe(id: string, name: string) {
  return adjustment({ id, name, storageTrial: {
    Notes: "N".repeat(64), CustDesc: "C".repeat(48), abText2: "A".repeat(24),
    abUserVal: 7, pAdjust: 5, pMode: 3,
  } });
}

export const shields = { type: "armor", group: "EquipType", tag: "Shield" } as const;
export const melee = { type: "weapon", group: "wCategory", tag: "Melee" } as const;
export const knowledge = { type: "skill", group: "Helper", tag: "SkCatKnow" } as const;
export const senses = {
  lowLight: grant(records.lowLight),
  scent: grant(records.scent),
};

function fixed(type: string, id: string, field: string, step: Stat["step"]): Stat {
  return { kind: "stat", target: { kind: "fixed", type, id }, field, step };
}
export const attackBonus = fixed("attack", "Attack", "Bonus", "checks");
export const damageBonus = fixed("damage", "Damage", "tDamBonus", "damage");
export const initiativeBonus = fixed("initiative", "Initiative", "Bonus", "checks");

const saves = { all: "svAll", fortitude: "svFort", reflex: "svRef", will: "svWill" };
export const savingThrowBonus = (save: keyof typeof saves): Stat => fixed("save", saves[save], "Bonus", "checks");
export const armorClassBonus = fixed("armorClass", "ArmorClass", "Bonus", "checks");

const maneuvers = {
  bullRush: "manBullRus", dirtyTrick: "manDirtTri", disarm: "manDisarm", drag: "manDrag", grapple: "manGrapple",
  overrun: "manOverrun", reposition: "manReposit", steal: "manSteal", sunder: "manSunder", trip: "manTrip",
};
export const maneuverBonus = (id: keyof typeof maneuvers): Stat => fixed("maneuver", maneuvers[id], "manCMB", "checks");
export const maneuverDefense = (id: keyof typeof maneuvers): Stat => fixed("maneuver", maneuvers[id], "manCMD", "checks");

const fighterGroups = {
  axes: "Axes", bows: "Bows", close: "Close", crossbows: "Crossbows", double: "Double", firearms: "Firearms",
  flails: "Flails", hammers: "Hammers", heavyBlades: "BladeHeavy", lightBlades: "BladeLight", monk: "Monk",
  polearms: "PoleArms", spears: "Spears", thrown: "Thrown",
};
export const fighterGroup = (id: keyof typeof fighterGroups): Filter<"weapon"> =>
  ({ type: "weapon", group: "wFtrGroup", tag: fighterGroups[id] });
// Every weapon that matches all filters, including weapons from other data files.
export const weaponProficiency = (...filters: [Filter<"weapon">, ...Filter<"weapon">[]]): Action =>
  ({ kind: "proficiency", weapons: where(components.weapons, ...filters) });

// Hero Lab keeps the highest bonus of each type.
const bonusFields = {
  alchemical: "BonAlch", circumstance: "ModCirc", competence: "BonComp", enhancement: "BonEnhance", insight: "BonInsight",
  luck: "BonLuck", morale: "BonMorale", profane: "BonProfane", sacred: "BonSacred", trait: "BonTrait",
};
export type BonusType = keyof typeof bonusFields | "resistance" | "deflection";
const onlyOn = { resistance: ["save", "svResist"], deflection: ["armorClass", "tACDeflect"] } as const;
export function addTyped(type: BonusType, { target, field, step }: Stat, amount: Amount): Action {
  const kind = target.kind === "choice" || target.kind === "member" ? target.from.type : target.type;
  if (type === "resistance" || type === "deflection") {
    const [expected, native] = onlyOn[type];
    if (kind !== expected) throw Error(`A ${type} bonus does not apply to ${kind}`);
    return { kind: "bonus", target, field: native, step, amount };
  }
  if (field !== "Bonus" && field !== "tDamBonus") throw Error("This value has no bonus types: " + field);
  return { kind: "bonus", target, field: bonusFields[type], step, amount };
}

const skills = {
  bluff: "skBluff", knowledge: "AllKnow", perception: records.perception.id, senseMotive: "skSenseMot", survival: records.survival.id,
};
export function boostSkills(amount: Amount, ...targets: (keyof typeof skills)[]): Action[] {
  return targets.map(key => ({ kind: "skillBonus", id: skills[key], amount }));
}

export const categories = {
  equipment: "Equipment", classes: "Class", skills: "SkillProf", feats: "FeatTrait", race: "Race",
} as const;

export const hero = {
  naturalAttacks,
  weapons: { ...components.weapons, menu: "YourWep" },
  armor: { ...components.armor, menu: "YourArmor" },
  skills: { ...components.skills, menu: "Skill" },
  classAbilities: { ...components.abilities, menu: "ClassAbil" },
} as const;

export const weaponBonus = (target: PickRef<"weapon">): Stat =>
  ({ kind: "stat", target, field: "Bonus", step: "equipment" });
export const abilityDC = (target: PickRef<"ability">): Stat =>
  ({ kind: "stat", target, field: "abDC", step: "difficulty" });

// Every channeling class ability displays the DC of one shared resource, so raising
// the DC of the ability itself has no effect.
export const adjustChannelDC = (amount: Amount): Action =>
  when({ kind: "exists", id: "xChannel" }, add(fixed("ability", "xChannel", "abDC", "checks"), amount));
export const skillBonus = (target: PickRef<"skill">): Stat =>
  ({ kind: "stat", target, field: "Bonus", step: "checks" });

type Weapon = PickRef<"weapon">;
type Armor = PickRef<"armor">;
type DamageType = "bludgeoning" | "piercing" | "slashing";

export function damageType(target: Weapon, type: DamageType, mode: "add" | "replace"): Action[] {
  const tag = { bludgeoning: "B", piercing: "P", slashing: "S" }[type];
  const group = "wType";
  const effects: Action[] = [];
  if (mode === "replace") effects.push({ kind: "unmark", target, group, tag: "?", step: "replaceType" });
  effects.push({ kind: "mark", target, group, tag, step: mode === "replace" ? "replaceType" : "extendType" });
  return effects;
}

// Hero Lab doubles the threat range and keeps Keen from stacking with Improved Critical.
export function keen(target: Weapon): Action {
  return { kind: "mark", target, group: "Helper", tag: "Keen", step: "weaponQuality" };
}

export function ignoreArmorSpeed(target: Armor): Action[] {
  return ["Slows", "SlowsEx"].map(tag => ({ kind: "unmark", target, group: "ArmorCateg", tag, step: "checks" }));
}

export function enhancement(target: Armor | Weapon, amount: Amount): Action {
  return { kind: "bonus", target, field: "BonEnhance", amount, step: "enhancement" };
}

export function extraDamage(target: Weapon, label: Label): Action {
  return { kind: "damageNote", target, label };
}

export function situational(target: PickRef, label: Label): Action {
  return { kind: "situational", target, label };
}

export const feats = {
  rapidShot: { kind: "exists", id: "fRapidShot" },
  powerAttack: { kind: "exists", id: "fPowerAtt" },
} as const;

// Read this only after checking that the hero has the ability.
// Some abilities offer two ways to activate, as Rapid Shot does with its mythic version.
export function switchedOff(ability: { id: string }): Predicate {
  const active = (field: string) => fixed("ability", ability.id, field, "presentation");
  return equal(plus(active("abilActive"), active("abilAct2")), 0);
}

export function rangedAttack(target: Weapon): Amount {
  return { kind: "stat", target, field: "wRanAtk", step: "presentation" };
}

export function attackCount(target: Weapon): Amount {
  return { kind: "indexed", stat: { kind: "stat", target, field: "wNumAttTbl", step: "presentation" }, index: 0 };
}
