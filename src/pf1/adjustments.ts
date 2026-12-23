import {
  add, adjustment, all, equal, grant, matches, plus, when,
  type Action, type Amount, type Label, type PickRef, type Predicate, type Stat,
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

// The cleric menu pick displays the shared channel resource's DC.
export function adjustAbilityDC(target: PickRef<"ability">, amount: Amount): Action[] {
  const channel = { type: "ability", group: "thingid", tag: "cClrChan" } as const;
  const shared = fixed("ability", "xChannel", "abDC", "checks");
  return [
    when(all(matches(target, channel), { kind: "exists", id: "xChannel" }), add(shared, amount)),
    when(matches(target, { ...channel, exclude: true }), add(abilityDC(target), amount)),
  ];
}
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
