import { integerInRange, checkShape, checkDictionary, ruleLabel, withRuleContext } from "../compiler/identity";
import { type RecordRef, link, tag, type CatalogRecord } from "../compiler/records";
import {
  companionAdvancement, racialImprovements, requirement, scaleByHitDice,
  type HitDiceScaling, type Improvement, type Requirement,
} from "./traits";
import type { Alignment } from "./alignment";
import { abilityNames, type AbilityScore } from "./checks";
import { axes } from "./alignment";
import { sizes, type Size, maneuvers, type Energy, type Maneuver, type NaturalAttack } from "./creature";
import { skills } from "./components";
import { abilities, creatureTypes } from "./references";
import { quantity, signedInteger, nonnegative, referenceId, type Identity, type NamedChoice, recordHeader, lookup, namedId } from "./validation";
import { grantLink, type GrantTarget } from "./grants";
import { attacks, attackCount, naturalDamage } from "./natural-attacks";
import { energy } from "./senses";

type PolymorphSpell = { polymorphEffect: string } &
  ({ id: string; recordType?: never } | Exclude<RecordRef<"spell">, string>);
type Attack = NaturalAttack["kind"];
type Gift = ReturnType<typeof link>;
type AbilityTarget = GrantTarget<"ability">;
export const innate = {
  ability(...args: [ref: GrantTarget<"innate">] | [ref: AbilityTarget, amount: number]) {
    return args.length === 1 ? grantLink("innate", args[0]) :
      grantLink("ability", args[0], [], { abValue: signedInteger(args[1], "ability value") });
  },
  rated: (ref: AbilityTarget, value: number) => grantLink("ability", ref, [tag("Value",quantity(value, "ability rating"))]),
  summon: (ref: AbilityTarget, level: number, daily: number, options: string) =>
    grantLink("ability", ref, [tag("Usage","Day")], { abValue: quantity(level, "summon level"), trkMax: quantity(daily, "daily uses", undefined, 1), abText: options }),
  flight: (feet: number, maneuver: Maneuver) =>
    link("xFly", [tag("Value", quantity(feet, "flight speed")), tag("Maneuver", lookup(maneuvers, maneuver, "flight maneuverability"))]),
  atWill(spell: GrantTarget<"spell">, subtype: string, options: { sense?: boolean } = {}) {
    checkShape(options, { sense: "boolean?" }, "At will (sense)");
    return grantLink("spell", spell, [
      tag("Helper","SpellLike"), tag("Usage","AtWill"), ...(options.sense ? [tag("SpecType","Sense")] : []), tag("Subtype",subtype),
    ]);
  },
  attack: (a: NaturalAttack & { role?: "primary" | "secondary"; twoHanded?: boolean }) => {
    checkShape(a, { kind: "string", damage: "string", count: "value?", role: "string?", twoHanded: "boolean?" }, "Natural attack");
    return link(lookup(attacks, a.kind, "natural attack"), [
      ...(a.count !== undefined ? [tag("Value",attackCount(a.count))] : []), tag("wMain",naturalDamage(a.damage)),
      ...(a.role !== undefined ? [tag("Helper", lookup({ primary: "NatPrimary", secondary: "NatOverSec" }, a.role, "attack role"))] : []),
      ...(a.twoHanded ? [tag("Helper","NatTwoHand")] : []),
    ]);
  },
  onHit: (ref: AbilityTarget, target: Attack) =>
    grantLink("ability", ref, [tag("Target",lookup(attacks, target, "natural attack"))]),
  energyDamage: (target: Attack, type: Energy, dice: NaturalAttack["damage"]) =>
    link("raEnerDam", [tag("Target",lookup(attacks, target, "natural attack")), tag("BloodEner",lookup(energy, type, "energy type")), tag("wMain",naturalDamage(dice))]),
  poison: (ref: AbilityTarget, target: Attack, value: number, duration: number) =>
    grantLink("ability", ref, [tag("Target",lookup(attacks, target, "natural attack"))],
      { abValue: quantity(value, "poison value"), abDuration: quantity(duration, "poison duration", undefined, 1) }),
  regeneration: (bypass: string, amount?: number) =>
    link("xRegen", amount === undefined ? [] : [tag("Value",quantity(amount, "regeneration"))], { abText: bypass }),
  skill: (ref: AbilityTarget, amount: number, condition: string) =>
    grantLink("ability", ref, [], { abText: condition, abValue: signedInteger(amount, "skill modifier") }),
  advancement(ref: GrantTarget<"advancement">, level: number) {
    return { ...grantLink("advancement", ref), requiresOwner: { component: "AnimalComp", label: "an animal companion" } as const, condition: companionAdvancement(level) };
  },
  alternateForm(this: void, spell: PolymorphSpell, shape: string, ...override: [] | [ability: AbilityTarget]) {
    if (!spell?.polymorphEffect) throw Error("Expected a spell with a polymorph effect for alternateForm");
    const ability = override.length ? override[0] : abilities.changeShape;
    const spellId = referenceId(spell.recordType === undefined ? spell.id : spell, "spell");
    return grantLink("ability", ability, [tag("PolyEffect",spell.polymorphEffect), tag("SpInfo",spellId)], { abText2: shape });
  },
};

export const societyExcluded = tag("Helper","NoPathSoc","Not Allowed for Pathfinder Society Characters");
export function creatureSubtype(spec: Identity<"subtype"> & {
  requiresType: RecordRef<"creatureType">; classSkills: readonly RecordRef<"skill">[]; grants: readonly Gift[];
  societyLegal?: boolean; perHitDie?: HitDiceScaling;
}): CatalogRecord<"Subtype"> {
  return {
    ...recordHeader("Subtype", spec, {
      requiresType: "value", classSkills: "array", grants: "array", societyLegal: "boolean?", perHitDie: "value?",
    }),
    uniqueness: "unique",
    tags: [...(spec.societyLegal === false ? [societyExcluded] : []), tag("NeedType",referenceId(spec.requiresType, "creatureType")),
      tag("SubtypeCls","Kind"), ...spec.classSkills.map(skill => referenceId(skill, "skill")).map(skill => tag("ClassSkill",skill,skill === skills.disguise.id ? skills.disguise.displayName : undefined))],
    grants: spec.grants, programs: spec.perHitDie ? withRuleContext(ruleLabel(spec.id, spec.name), () => scaleByHitDice(spec.perHitDie!)) : [],
  };
}

type RaceSize = Size | { id: (typeof sizes)[Size]; name?: string };
function sizeTag(spec: Pick<Creature, "id" | "name" | "size">, label = false) {
  const size = namedId(sizes, spec.size, "creature size", spec, { labeled: true });
  const name = typeof spec.size === "string" ? (label ? spec.size[0]!.toUpperCase() + spec.size.slice(1) : undefined) : spec.size.name;
  return tag("RaceSize", size, name);
}
type StatBlock = Partial<Record<AbilityScore,number>>;
type Creature<K extends string = string> = Identity<K> & {
  alignment: Alignment; size: RaceSize; type: RecordRef<"creatureType">;
  grants: readonly (Gift | (K extends "animalCompanion" ? ReturnType<typeof innate.advancement> : never))[];
};
const roles = { spellcaster: "Spell", combat: "Combat", skill: "Skill", any: "Any", special: "Special" } as const;
export type Monster = Creature<"race"> & {
  role: NamedChoice<typeof roles>; pickName: string; environment: string; organization: string; treasure: string;
  hitDice: number; hp: number; challenge: number; modifiers: StatBlock;
  featCountAdjustment?: number; casterLevel?: number; bonusLanguageCountAdjustment?: number;
  improve?: readonly Improvement[]; ranksPerHitDie?: readonly RecordRef<"skill">[];
};

export function monster(spec: Monster): CatalogRecord<"Race"> {
  const header = recordHeader("Race", spec, {
    alignment: "string", size: "value", type: "value", grants: "array", role: "value", pickName: "string",
    environment: "string", organization: "string", treasure: "string", hitDice: "value", hp: "value", challenge: "value",
    modifiers: "dictionary", featCountAdjustment: "value?", casterLevel: "value?", bonusLanguageCountAdjustment: "value?",
    improve: "array?", ranksPerHitDie: "array?",
  });
  quantity(spec.hitDice, "hit dice", spec, 1);
  quantity(spec.hp, "hit points", spec, 1);
  nonnegative(spec.challenge, "challenge rating", spec);
  for (const [score, value] of Object.entries(spec.modifiers)) {
    lookup(abilityNames, score, "ability score", spec);
    signedInteger(value, score + " modifier", spec);
  }
  if (spec.featCountAdjustment !== undefined) signedInteger(spec.featCountAdjustment, "feat count adjustment", spec);
  if (spec.bonusLanguageCountAdjustment !== undefined) signedInteger(spec.bonusLanguageCountAdjustment, "bonus language adjustment", spec);
  const improved = new Set<string>();
  for (const { ability } of spec.improve ?? []) {
    const name = withRuleContext(ruleLabel(spec.id, spec.name), () => referenceId(ability, "ability"));
    const id = name.toLowerCase();
    if (improved.has(id)) throw Error(spec.name + " (" + spec.id + ") — Duplicate improvement for " + name);
    improved.add(id);
  }
  return {
    ...header,
    fields: {
      pickname: spec.pickName, rHitDice: spec.hitDice, rHPStart: spec.hp, rFeat: spec.featCountAdjustment,
      rEnviron: spec.environment, rOrgan: spec.organization, rTreasure: spec.treasure,
      rSpCastLev: spec.casterLevel, rCR: spec.challenge, rLangBonus: spec.bonusLanguageCountAdjustment,
      ...Object.fromEntries(Object.entries(spec.modifiers).map(([key,value]) => ["r"+key,value])),
    },
    tags: [sizeTag(spec), tag("HasType",referenceId(spec.type, "creatureType")), tag("RaceRole",namedId(roles, spec.role, "monster role", spec)),
      tag("RaceType","NPC"), ...lookup(axes, spec.alignment, "alignment", spec).map(a => tag("Alignment",a))],
    grants: spec.grants, programs: withRuleContext(ruleLabel(spec.id, spec.name), () => racialImprovements(spec.improve ?? [], spec.ranksPerHitDie ?? [])),
  };
}

type Progression = StatBlock & { naturalArmor?: number; speed?: number; sizeChange?: number };
export function animalCompanion(spec: Creature<"animalCompanion"> & {
  hands: number; quadruped?: boolean; classes: readonly RecordRef<"class">[]; requirements?: readonly Requirement[];
  byLevel: Readonly<Record<number, Progression>>;
}): CatalogRecord<"AnimalComp"> {
  const header = recordHeader("AnimalComp", spec, {
    alignment: "string", size: "value", type: "value", grants: "array", hands: "value", quadruped: "boolean?",
    classes: "array", requirements: "array?", byLevel: "dictionary",
  });
  const type = referenceId(spec.type, "creatureType");
  const tables: Record<string,Record<number,number>> = {};
  const properties: Record<string,string> = { naturalArmor: "Natural", speed: "Speed", sizeChange: "SizeMod" };
  for (const [level, changes] of Object.entries(spec.byLevel)) {
    if (!integerInRange(+level, 1)) throw Error("Invalid companion level");
    checkDictionary(changes, spec.name + " level " + level);
    for (const [key,value] of Object.entries(changes)) {
      if (!Object.hasOwn(properties, key)) lookup(abilityNames, key, "companion ability score", spec);
      (tables["an"+(properties[key] ?? key)] ??= {})[+level-1] = signedInteger(value, key, spec);
    }
  }
  return {
    ...header,
    fields: { rNumHands: quantity(spec.hands, "number of hands", spec) }, tables,
    tags: [
      ...lookup(axes, spec.alignment, "alignment", spec).map(a => a.startsWith("Neutral") ? tag("Alignment",a,"Neutral","N") : tag("Alignment",a)),
      tag("HasType",type, type === creatureTypes.magicalBeast.id ? creatureTypes.magicalBeast.name : undefined),
      sizeTag(spec, true),
      ...(spec.quadruped ? [tag("Helper","Quadruped","Quadruped"), tag("SlotSet","selMISQuad","Quadruped")] : []),
      ...spec.classes.map(ref => tag("CompList",referenceId(ref, "class"))),
    ],
    grants: spec.grants, programs: spec.requirements?.map(requirement) ?? [],
  };
}
