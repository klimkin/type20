import {
  add, floorDivide, forEach, gizmo, inGizmo, join, minus, procedure, record, set, signed, special, times, where,
  pickOf, sequenceOf, type Action, type AdjustmentFeature, type PolyForm, type Profile, type Stat,
} from "../adjustment";
import { hero, ignoreArmorSpeed, naturalArmorBonus, senses, shields, skillBonus } from "./adjustments";
import { maneuvers, type Energy, type Maneuver, type NaturalAttack, type Size } from "./creature";
import { attackCount, naturalDamage, formAttacks, grantNaturalAttack } from "./natural-attacks";
import { energy, energyResistance, rangedSenses } from "./senses";
import { movement } from "./race";
import { components, skills } from "./components";
import { abilities } from "./references";
import { abilityNames } from "./checks";
import { checkFlags, checkOptions, ruleLabel } from "../compiler/identity";
import { lookup, quantity, signedInteger } from "./validation";
import { abilityModifier } from "./requirements";

const sizes = { diminutive: -3, tiny: -2, small: -1, medium: 0, large: 1, huge: 2 };

const native = { grab: abilities.grab.id, trip: abilities.trip.id, pounce: abilities.pounce.id, ferocity: "raFerocity", web: "raWeb" };

export type CreatureForm = Readonly<{
  id: string; name: string; help?: string; size: Size;
  speed: number; reach?: number; polymorph?: boolean;
  movement?: Partial<Record<keyof typeof movement, number>>;
  maneuver?: Maneuver;
  ranges?: Partial<Record<keyof typeof rangedSenses, number>>;
  senses?: readonly ("lowLight" | "scent")[];
  attacks?: readonly NaturalAttack[];
  powers?: readonly (keyof typeof native)[];
  resistance?: Partial<Record<Energy, number>>;
  vulnerable?: readonly Energy[];
  grants?: readonly AdjustmentFeature[];
  strength?: number; dexterity?: number; constitution?: number; naturalArmor?: number;
}>;

function physical(id: string, field: string, displayName = id): Stat {
  return { kind: "stat", target: { kind: "fixed", type: "physical", id, displayName }, field, step: "form" };
}

// Native trample derives DC from racial HD. In a polymorph the caster uses
// the spell DC, but damage still changes whenever their Strength changes.
function spellTrample(id: string, damage: NaturalAttack["damage"]) {
  const str = abilityModifier("STR");
  return special(id, "Trample", "Move over smaller creatures. Reflex against the spell DC halves damage.",
    join("Trample (", naturalDamage(damage), signed(floorDivide(times(str, 3), 2)), ", spell DC)"));
}

export function creatureForm(form: CreatureForm): Profile {
  checkFlags(form, "polymorph");
  checkOptions(form, [
    "id", "name", "help", "size", "speed", "reach", "polymorph", "movement", "maneuver", "ranges", "senses",
    "attacks", "powers", "resistance", "vulnerable", "grants", "strength", "dexterity", "constitution", "naturalArmor",
  ] satisfies (keyof CreatureForm)[], ruleLabel(form.id, form.name));
  for (const key of Object.keys(form.movement ?? {})) lookup(movement, key, "movement", form);
  for (const key of Object.keys(form.ranges ?? {})) lookup(rangedSenses, key, "sense", form);
  for (const key of Object.keys(form.resistance ?? {})) lookup(energy, key, "resistance", form);
  for (const key of form.vulnerable ?? []) lookup(energy, key, "vulnerability", form);
  for (const key of ["strength", "dexterity", "constitution", "naturalArmor"] as const)
    if (form[key] !== undefined) signedInteger(form[key], key, form);
  quantity(form.speed, "movement speed", form);
  if (form.reach !== undefined) quantity(form.reach, "reach", form);
  const effects: Action[] = [
    { kind: "heroValue", id: "tSize", displayName: "creature size", amount: lookup(sizes, form.size, "creature size", form), step: "form" },
    set(physical("Speed", "tSpeed"), form.speed),
  ];
  if (form.reach !== undefined) effects.push({ kind: "heroValue", id: "tReach", displayName: "reach", amount: form.reach, step: "reach" });
  for (const [id, change, name] of [
    ["aSTR", form.strength, abilityNames.STR], ["aDEX", form.dexterity, abilityNames.DEX],
    ["aCON", form.constitution, abilityNames.CON],
  ] as const) {
    if (change !== undefined && change !== 0) effects.push(add(physical(id, change < 0 ? "Penalty" : "Bonus", name), change));
  }
  if (form.naturalArmor !== undefined && form.naturalArmor !== 0) {
    const field = form.naturalArmor < 0 ? "Penalty" : naturalArmorBonus.field;
    effects.push(add({ ...naturalArmorBonus, field, step: "form" }, form.naturalArmor));
  }
  for (const mode of Object.keys(movement) as (keyof typeof movement)[]) {
    const amount = form.movement?.[mode];
    if (amount === undefined) continue;
    quantity(amount, mode + " speed", form);
    effects.push({ kind: "abilityValue", id: movement[mode], displayName: mode + " speed", amount, step: "form" });
  }
  if (form.maneuver !== undefined) {
    const target = { kind: "fixed", type: "movement", id: "xFly", displayName: "flight" } as const;
    const tag = lookup(maneuvers, form.maneuver, "flight maneuverability", form);
    effects.push(sequenceOf(
      { kind: "unmark", target, group: "Maneuver", tag: "?", step: "gear" },
      { kind: "mark", target, group: "Maneuver", tag, step: "gear" },
    ));
  }
  const basicSenses = { lowLight: senses.lowLight, scent: senses.scent };
  const grants: AdjustmentFeature[] = [...form.grants ?? []];
  for (const sense of form.senses ?? []) grants.push(lookup(basicSenses, sense, "sense", form));
  for (const power of form.powers ?? []) {
    grants.push({ kind: "grant", recordType: "ability", id: lookup(native, power, "form power", form) });
  }
  for (const key of Object.keys(rangedSenses) as (keyof typeof rangedSenses)[]) {
    const value = form.ranges?.[key];
    if (value !== undefined) grants.push(rangedSenses[key](value));
  }
  for (const key of Object.keys(energy) as Energy[]) {
    const value = form.resistance?.[key];
    if (value !== undefined) grants.push(energyResistance(key, value));
    if (form.vulnerable?.includes(key)) {
      grants.push({ kind: "grant", recordType: "ability", id: "xVul" + (key === "sonic" ? "Sonic" : energy[key]) });
    }
  }
  for (const attack of form.attacks ?? []) {
    checkOptions(attack, ["kind", "damage", "count"], ruleLabel(form.id, form.name) + " attack");
    if (attack.kind === "trample" && form.polymorph) {
      if (attack.count !== undefined) attackCount(attack.count);
      grants.push(spellTrample(form.id + "T", attack.damage));
      continue;
    }
    grants.push(...grantNaturalAttack(attack, form.polymorph ? polymorphGroup : undefined));
  }
  return { id: form.id, name: form.name, ...(form.help ? { help: form.help } : {}), effects, grants };
}

export function polyForm(settings: Omit<PolyForm, "gizmo">) {
  const form: PolyForm = { ...settings, gizmo: gizmo("PolyForm") };
  return {
    polyForm: form,
    races: inGizmo(form.gizmo, components.races),
    naturalAttacks: formAttacks(form),
  } as const;
}

export function beastShape(rank: 1 | 2 | 3 | 4) {
  if (![1, 2, 3, 4].includes(rank)) throw Error("Invalid Beast Shape rank");
  return polyForm({
    source: record(components.adjustments, `pBeasShap${rank}`),
    procedures: {
      abilities: procedure(`Pha1BeaSh${rank}`),
      modifiers: procedure(`Pha2BeaSh${rank}`),
      eligibility: procedure(`Pha3BeaSh${rank}`),
    },
    duration: "1 min./level",
  });
}

const polymorphGroup = "t20Poly";

// Bodies that start smaller than Small or larger than Medium need native polyForm,
// which first adjusts their ability scores.
export function polymorph(): Action[] {
  return [
    ...meldArmor(),
    forEach(where(hero.weapons,
      { type: "weapon", group: "Custom", tag: polymorphGroup, exclude: true },
      { type: "weapon", group: "thingid", tag: "wUnarmed", exclude: true },
      { type: "weapon", group: "Helper", tag: "NatAttSpec", exclude: true }),
    target => [
      { kind: "mark", target, group: "Hide", tag: "Weapon", step: "gear" },
      { kind: "mark", target, group: "Hide", tag: "Statblock", step: "gear" },
    ]),
    // Suppressed armor should not trigger a wrong-size warning as the body changes.
    forEach(where(hero.armor, { type: "armor", group: "thingid", tag: "mNatural", exclude: true }),
      target => [add({ kind: "stat", target, field: "gSizeMod", step: "equipment" },
        minus({ kind: "heroField", id: "tSize", displayName: "creature size" }, { kind: "stat", target, field: "gSize", step: "equipment" }))]),
    add(skillBonus(pickOf(skills.disguise)), 10),
  ];
}

// Hero Lab stops applying the bonuses and penalties of gear tagged as melded.
// It still counts the weight and the slower speed, so those are cleared here.
// Wild armor keeps its benefits, as does the hero's natural armor.
export function meldArmor(): Action[] {
  const equipment = where(hero.armor,
    { type: "armor", group: "thingid", tag: "mNatural", exclude: true },
    { type: "armor", group: "Ability", tag: "iWild", exclude: true });
  const armor = { type: "armor", group: "EquipType", tag: "Armor" } as const;
  const groups = [armor, shields].map(filter => where(equipment, filter));
  return [
    ...groups.map(group => forEach(group, target => [
      { kind: "mark", target, group: "Helper", tag: "PolyMelded", step: "equipment" },
      ...ignoreArmorSpeed(target),
    ])),
    sequenceOf(...groups.map(group => forEach(group, target => [
      set({ kind: "stat", target, field: "gWeight", step: "weight" }, 0),
    ]))),
  ];
}
