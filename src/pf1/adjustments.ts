import { node, inspect, checkHandle, type Data, type Node, type PlainAddition, type Against as Note, type PickRef as PickData } from "../adjustment/nodes";
import { armorClassId, bonusFields, dodgeField, restrictedBonusFields as onlyOn, signedField } from "./bonus-fields";
import {
  add as increase, equal, forEach, join, maximum, plus, sequenceOf, signed, when, where,
  type Action, type Addition, type Against, type Amount, type CheckTarget, type Filter, type Label, type PickRef, type Predicate, type Stat,
} from "../adjustment";
import { naturalAttacks } from "./natural-attacks";
import { proficiencyWeapons, damageTag, maneuverId, type CombatManeuver, type DamageType } from "./combat-terms";
import { lookup, quantity, reference, referenceId, type Reference } from "./validation";
import type { NonEmpty } from "../compiler/identity";
import { checkTarget, pickType } from "../compiler/queries";
import { components, menus } from "./components";

export const shields = { type: "armor", group: "EquipType", tag: "Shield" } as const;
export const melee = { type: "weapon", group: "wCategory", tag: "Melee" } as const;
export const knowledge = { type: "skill", group: "Helper", tag: "SkCatKnow" } as const;
export { senses, energyResistance } from "./senses";

function fixed<T extends string, F extends string, S extends Data<Stat>["step"]>(
  type: T, id: string, field: F, step: S, displayName = id,
) {
  return node({ kind: "stat", target: { kind: "fixed", type, id, displayName }, field, step });
}
export const damageBonus = fixed("damage", "Damage", "tDamBonus", "damage");
// The native Flanking condition applies this modifier only while active.
export const flankingBonus = fixed("condition", "pstFlankin", "abValue2", "conditionBonus", "Flanking");

export const armorClassBonus = fixed("armorClass", armorClassId, "Bonus", "checks", "Armor Class");

export const dodgeBonus = fixed("armorClass", armorClassId, dodgeField, "checks", "dodge bonus to AC");
export const naturalArmorBonus = fixed("armor", "mNatural", "Bonus", "naturalArmor", "natural armor");
export const speedBonus = fixed("speed", "Speed", "Bonus", "checks");
export const baseLandSpeed = fixed("speed", "Speed", "tSpeed", "checks", "base land speed");

function maneuver(id: CombatManeuver, value: "CMB" | "CMD") {
  const target = maneuverId(id);
  const name = id.replace(/[A-Z]/g, c => " " + c.toLowerCase());
  return fixed("maneuver", target, "man" + value, "checks", name + " " + value);
}
export const maneuverBonus = (id: CombatManeuver) => maneuver(id, "CMB");
export const maneuverDefense = (id: CombatManeuver) => maneuver(id, "CMD");

const fighterGroups = {
  axes: "Axes", bows: "Bows", close: "Close", crossbows: "Crossbows", double: "Double", firearms: "Firearms",
  flails: "Flails", hammers: "Hammers", heavyBlades: "BladeHeavy", lightBlades: "BladeLight", monk: "Monk",
  polearms: "PoleArms", spears: "Spears", thrown: "Thrown",
};
export const fighterGroup = (id: keyof typeof fighterGroups): Filter<"weapon"> =>
  ({ type: "weapon", group: "wFtrGroup", tag: lookup(fighterGroups, id, "fighter group") });
// Every weapon that matches all filters, including weapons from other data files.
export const weaponProficiency = <const T extends readonly Filter<"weapon">[]>(...filters: NonEmpty<T>): Action =>
  node({ kind: "proficiency", weapons: proficiencyWeapons(where(components.weapons, ...filters)) });

export type BonusType = keyof typeof bonusFields | keyof typeof onlyOn;
type TypedBonus<T extends BonusType = BonusType> = { type: T; amount: Amount };
const typed = <T extends BonusType>(type: T) => <A extends Amount>(amount: A) => ({ type, amount });
export const enhancement = typed("enhancement");
export const competence = typed("competence");
export const resistance = typed("resistance");
export const deflection = typed("deflection");
export const armor = typed("armor");
export const shield = typed("shield");
export const sacred = typed("sacred");
export const profane = typed("profane");
export const circumstance = typed("circumstance");
export const insight = typed("insight");
export const alchemical = typed("alchemical");
export const trait = typed("trait");

type AllowedBonus<S extends Stat> =
  | (Data<S>["field"] extends "Bonus" | "tDamBonus" ? keyof typeof bonusFields : never)
  | (Data<S>["field"] extends "Bonus"
    ? { [K in keyof typeof onlyOn]: Data<S>["target"] extends PickData<(typeof onlyOn)[K][0]> ? K : never }[keyof typeof onlyOn]
    : never);

export function add<S extends Stat, A extends Amount>(stat: S, value: A): Node<PlainAddition<Data<S>, Data<A>>>;
export function add<S extends Stat>(stat: S, value: Amount | TypedBonus<AllowedBonus<NoInfer<S>>>): Addition;
export function add(item: Armor | Weapon, value: TypedBonus<"enhancement">): Addition;
export function add(input: Stat | Armor | Weapon, value: Amount | TypedBonus): Addition {
  const stat = inspect(input);
  checkTarget(stat, "add");
  if (stat.kind !== "stat") {
    const item = pickType(stat);
    if (item !== "weapon" && item !== "armor")
      throw Error("Expected a bonus target, weapon or armor. This check is unavailable in adjustments.");
    checkHandle(stat);
    if (!value || typeof value !== "object" || !("type" in value) || value.type !== "enhancement")
      throw Error("Expected an equipment enhancement");
    if (typeof value.amount === "number" && value.amount < 0) throw Error("Unsupported typed penalty: enhancement");
    return node({ kind: "bonus", bonusType: value.type, target: stat, field: bonusFields.enhancement, additiveField: "Bonus",
      step: "enhancement", amount: value.amount });
  }
  if (!value || typeof value !== "object" || !("type" in value)) return increase(node(stat), value);
  const { type, amount } = value;
  if (!Object.hasOwn(bonusFields, type) && !Object.hasOwn(onlyOn, type))
    throw Error("Unknown bonus type: " + type);
  const { target, field, step } = stat;
  const bonus = { kind: "bonus", bonusType: type, target, additiveField: field, step, amount } as const;
  if (typeof amount === "number" && amount < 0) {
    const signed = signedField(type);
    if (!signed) throw Error("Unsupported typed penalty: " + type);
    if (field !== "Bonus" && field !== "tDamBonus") throw Error("This value has no bonus types: " + field);
    return node({ ...bonus, penalty: true, field: signed.penalty });
  }
  const kind = pickType(target);
  if (type === "resistance" || type === "deflection" || type === "armor" || type === "shield") {
    const [expected, native] = onlyOn[type];
    if (kind !== expected) throw Error(`A ${type} bonus does not apply to ${kind}`);
    if (field !== "Bonus") throw Error("This value has no bonus types: " + (stat.target.kind === "fixed" ? stat.target.displayName ?? field : field));
    // Restricted modifiers have their own fields on the save or AC pick.
    return node({ ...bonus, field: native, additiveField: "Bonus" });
  }
  if (field !== "Bonus" && field !== "tDamBonus") throw Error("This value has no bonus types: " + field);
  return node({ ...bonus, field: bonusFields[type] });
}

export const hero = {
  naturalAttacks,
  ...menus,
} as const;

function checkedPick<T extends PickRef>(target: T, expected: string): T {
  const type = pickType(inspect(target));
  checkHandle(target);
  if (type !== expected) throw Error("Expected a " + expected + " pick, received " + type);
  return target;
}
export const weaponBonus = (target: PickRef<"weapon">) =>
  node({ kind: "stat", target: checkedPick(target, "weapon"), field: "Bonus", step: "weaponAttack" });
export const abilityDC = (target: PickRef<"ability">) =>
  node({ kind: "stat", target: checkedPick(target, "ability"), field: "abDC", step: "difficulty" });

export function channelDice(channel: "positive" | "negative", dice: number): Action {
  const tag = lookup({ positive: "ChannelPos", negative: "ChannelNeg" }, channel, "channel");
  quantity(dice, "extra channel dice", undefined, 1);
  return forEach(where(components.abilities, { type: "ability", group: "Helper", tag }), target => [
    increase(node({ kind: "stat", target, field: "abValue2", displayName: channel + " channel dice", step: "abilities" }), dice),
  ]);
}

// Every channeling class ability displays the DC of one shared resource, so raising
// the DC of the ability itself has no effect.
export const adjustChannelDC = (amount: Amount): Action =>
  when(node({ kind: "exists", id: "xChannel", displayName: "Channel Energy" }), add(fixed("ability", "xChannel", "abDC", "checks", "Channel Energy"), amount));
export const skillBonus = (target: PickRef<"skill">) =>
  node({ kind: "stat", check: true, target: checkedPick(target, "skill"), field: "Bonus", step: "checks" });

export function bonusOf(stat: CheckTarget): Amount {
  checkTarget(stat, "bonusOf");
  if (!inspect(stat).check) throw Error("Expected a check or skill bonus target");
  return node({ kind: "bonusOf", stat });
}

type Individual = ReturnType<typeof skillBonus> | (typeof import("./checks").checks)["will" | "reflex" | "fortitude"];

export function totalOf(stat: Individual): Amount {
  checkTarget(stat, "totalOf");
  if (!inspect(stat).check) throw Error("Only individual skills and saves have a readable total");
  const target = inspect(stat).target;
  const type = pickType(target);
  if (type !== "skill" && !(type === "save" && target.kind === "fixed" && target.id !== "svAll"))
    throw Error("Only individual skills and saves have a readable total");
  return node({ kind: "totalOf", stat });
}

type Weapon = PickRef<"weapon">;
type Armor = PickRef<"armor">;

export function damageType(target: Weapon, type: DamageType, mode: "add" | "replace"): Action[] {
  checkedPick(target, "weapon");
  const tag = damageTag(type);
  const group = "wType";
  if (mode === "add") return [node({ kind: "mark", target, group, tag, step: "extendType" })];
  if (mode !== "replace") throw Error("Expected damage type mode add or replace");
  return [sequenceOf(
    node({ kind: "unmark", target, group, tag: "?", step: "replaceType" }),
    node({ kind: "mark", target, group, tag, step: "replaceType" }),
  )];
}

// Hero Lab doubles the threat range and keeps Keen from stacking with Improved Critical.
export function keen(target: Weapon): Action {
  return node({ kind: "mark", target: checkedPick(target, "weapon"), group: "Helper", tag: "Keen", step: "weaponQuality" });
}

export function ignoreArmorSpeed(target: Armor): Action[] {
  checkedPick(target, "armor");
  return ["Slows", "SlowsEx"].map(tag => node({ kind: "unmark", target, group: "ArmorCateg", tag, step: "checks" }));
}


export function extraDamage(target: Weapon, label: Label): Action {
  return node({ kind: "damageNote", target: checkedPick(target, "weapon"), label });
}

export function situational(target: PickRef, label: Label): Action {
  if (typeof label === "string" && !label.trim()) throw Error("Expected a situation for situational");
  if (target) checkHandle(target);
  return node({ kind: "situational", target, label });
}

export function against<A extends Addition>(situation: string, input: A): Node<Note<Data<A>>>;
export function against(situation: string, input: Addition): Against {
  const contribution = inspect(input);
  if (contribution?.kind === "add" ? !contribution.stat?.target :
      contribution?.kind !== "bonus" || !contribution.target)
    throw Error("against accepts only add");
  if (typeof situation !== "string" || !situation.trim()) throw Error("Expected a situation for against");
  situation = situation.trim();
  const target = contribution.kind === "add" ? contribution.stat.target : contribution.target;
  const dynamic = contribution.kind === "bonus" && typeof contribution.amount !== "number";
  const bothSigns = dynamic && (contribution.bonusType === "morale" || contribution.bonusType === "luck");
  const type = contribution.kind === "bonus"
    ? contribution.bonusType + (bothSigns ? " modifier" : contribution.penalty ? " penalty" : " bonus")
    : contribution.stat.field === dodgeField ? "dodge" : "";
  const description = (type ? type + " " : "") + "vs. ";
  const value = contribution.amount;
  const base = typeof value === "number" ? value : node(value);
  const amount = dynamic && !bothSigns ? maximum(0, base) : base;
  const label = join(signed(amount), " " + description + situation);
  return node({ kind: "situational", target, contribution, description, situation, label });
}

// Read this only after checking that the hero has the ability.
// Some abilities offer two ways to activate, as Rapid Shot does with its mythic version.
const switches = ["ability", "classAbility", "feat", "gear", "wondrousItem"] as const;
export function switchedOff(ability: Exclude<Reference<typeof switches[number]>, string>): Predicate {
  checkTarget(ability, "switchedOff");
  const ref = reference(ability);
  if (!ref || typeof ref === "string" || typeof ref.id !== "string" || !ref.id.trim())
    throw Error("Expected an ability ID for switchedOff");
  const id = referenceId(ref, ...switches);
  const active = (field: string) => fixed("ability", id, field, "presentation");
  return equal(plus(active("abilActive"), active("abilAct2")), 0);
}

export function rangedAttack(target: Weapon): Amount {
  return node({ kind: "stat", target: checkedPick(target, "weapon"), field: "wRanAtk", step: "presentation" });
}

export function attackCount(target: Weapon): Amount {
  return node({ kind: "indexed", stat: { kind: "stat", target: inspect(checkedPick(target, "weapon")), field: "wNumAttTbl", step: "presentation" }, index: 0 });
}
