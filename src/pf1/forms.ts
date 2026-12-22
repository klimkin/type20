import {
  add, equal, floorDivide, forEach, join, minus, set, signed, special, times, when, where,
  type Action, type Feature, type Profile, type Stat,
} from "../adjustment";
import { hero, ignoreArmorSpeed, senses, shields } from "./adjustments";
import type { Energy, Maneuver, NaturalAttack, Size } from "./creature";

const sizes = { diminutive: -3, tiny: -2, small: -1, medium: 0, large: 1, huge: 2 };
const dice: Record<NaturalAttack["damage"], string> = {
  "1": "1_1", "1d2": "1d2_2", "1d3": "1d3_3", "1d4": "1d4_4", "1d6": "1d6_5", "1d8": "1d8_6",
  "1d10": "1d10_304", "1d12": "1d12_404", "2d4": "2d4_6", "2d6": "2d6_104", "2d8": "2d8_204",
  "2d10": "2d10_504", "3d6": "3d6_8", "3d8": "3d8_306", "4d6": "4d6_106", "4d8": "4d8_206", "6d6": "6d6_107",
};
const attacks: Record<NaturalAttack["kind"], string> = {
  bite: "wBite", claws: "wClaw", gore: "wGore", slam: "wSlam", "tail slap": "wTailSlap", hooves: "wHooves",
  talons: "wTalon", wings: "wWing", tentacles: "wTentacle", sting: "wSting", kick: "wKick", pincers: "wPincer",
  constrict: "wConstrict", rake: "wRake", trample: "wTrample", rend: "wRend", spikes: "wManSpike",
};
const movement = { climb: "xClimb", fly: "xFly", swim: "xSwim", burrow: "xBurrow" };
const ranges = { darkvision: "raDarkVis", blindsense: "rBlindsen", tremorsense: "xTremorsen", jet: "raJet" };
const native = { grab: "raGrab", trip: "raTrip", pounce: "raPounce", ferocity: "raFerocity", web: "raWeb" };
const energy = { acid: "Acid", cold: "Cold", electricity: "Elec", fire: "Fire", sonic: "Soni" };

export type CreatureForm = Readonly<{
  id: string; name: string; help?: string; size: Size;
  speed: number; reach?: number; polymorph?: boolean;
  movement?: Partial<Record<keyof typeof movement, number>>;
  maneuver?: Maneuver;
  ranges?: Partial<Record<keyof typeof ranges, number>>;
  senses?: readonly (keyof typeof senses)[];
  attacks?: readonly NaturalAttack[];
  powers?: readonly (keyof typeof native)[];
  resistance?: Partial<Record<Energy, number>>;
  vulnerable?: readonly Energy[];
  grants?: readonly Feature[];
  strength?: number; dexterity?: number; constitution?: number; naturalArmor?: number;
}>;

function physical(id: string, field: string): Stat {
  return { kind: "stat", target: { kind: "fixed", type: "physical", id }, field, step: "form" };
}

// Native trample derives DC from racial HD. In a polymorph the caster uses
// the spell DC, but damage still changes whenever their Strength changes.
export function spellTrample(id: string, damage: NaturalAttack["damage"]): Feature {
  const str = physical("aSTR", "aModBonus");
  return special(id, "Trample", "Move over smaller creatures. Reflex against the spell DC halves damage.",
    join("Trample (", damage, signed(floorDivide(times(str, 3), 2)), ", spell DC)"));
}

export function creatureForm(form: CreatureForm): Profile {
  if (form.speed < 0) throw Error("Negative movement speed");
  const effects: Action[] = [
    { kind: "heroValue", id: "tSize", amount: sizes[form.size], step: "form" },
    set(physical("Speed", "tSpeed"), form.speed),
  ];
  if (form.reach !== undefined) effects.push({ kind: "heroValue", id: "tReach", amount: form.reach, step: "reach" });
  for (const [id, change] of [
    ["aSTR", form.strength], ["aDEX", form.dexterity], ["aCON", form.constitution], ["mNatural", form.naturalArmor],
  ] as const) {
    if (change !== undefined && change !== 0) effects.push(add(physical(id, change < 0 ? "Penalty" : "Bonus"), change));
  }
  for (const mode of Object.keys(movement) as (keyof typeof movement)[]) {
    const amount = form.movement?.[mode];
    if (amount === undefined) continue;
    if (amount < 0) throw Error("Negative movement speed");
    effects.push({ kind: "abilityValue", id: movement[mode], amount, step: "form" });
  }
  if (form.maneuver) {
    const target = { kind: "fixed", type: "movement", id: "xFly" } as const;
    const tag = form.maneuver[0]!.toUpperCase() + form.maneuver.slice(1);
    effects.push({ kind: "unmark", target, group: "Maneuver", tag: "?", step: "gear" },
      { kind: "mark", target, group: "Maneuver", tag, step: "gear" });
  }
  const grants: Feature[] = [...form.grants ?? [], ...(form.senses ?? []).map(sense => senses[sense])];
  for (const power of form.powers ?? []) grants.push({ kind: "grant", id: native[power] });
  for (const key of Object.keys(ranges) as (keyof typeof ranges)[]) {
    const value = form.ranges?.[key];
    if (value) grants.push({ kind: "grant", id: ranges[key], properties: { Value: String(value) } });
  }
  for (const key of Object.keys(energy) as Energy[]) {
    const value = form.resistance?.[key];
    if (value) grants.push({ kind: "grant", id: "xDamRs" + energy[key], properties: { Value: String(value) } });
    if (form.vulnerable?.includes(key)) {
      grants.push({ kind: "grant", id: "xVul" + (key === "sonic" ? "Sonic" : energy[key]) });
    }
  }
  for (const attack of form.attacks ?? []) {
    if (attack.kind === "trample" && form.polymorph) {
      grants.push(spellTrample(form.id + "T", attack.damage));
      continue;
    }
    const count = attack.count ?? 1;
    if (!Number.isSafeInteger(count) || count < 1) throw Error("Invalid natural attack count");
    // On a two-handed race Classic caps each claw pick at two attacks.
    const group = attack.kind === "claws" ? 2 : count;
    for (let remaining = count; remaining > 0; remaining -= group) {
      grants.push({ kind: "grant", id: attacks[attack.kind],
        properties: { Value: String(Math.min(group, remaining)), wMain: dice[attack.damage],
          ...(form.polymorph ? { Custom: polymorphGroup } : {}) } });
    }
  }
  return { id: form.id, name: form.name, ...(form.help ? { help: form.help } : {}), effects, grants };
}

// Core Rulebook p. 212. Bring outlying starting sizes to Small or Medium
// before applying the new body's modifiers. Read the old size only once per row.
export function normalizeSize(): Action[] {
  const adjustments = [
    [-4, 6, -6, 0], [-3, 6, -4, 0], [-2, 4, -2, 0],
    [1, -4, 2, -2], [2, -8, 4, -4], [3, -12, 4, -6], [4, -16, 4, -8],
  ] as const;
  const stat = (id: string, change: number) =>
    add({ ...physical(id, change < 0 ? "Penalty" : "Bonus"), step: "beforeForm" }, change);
  return adjustments.map(([size, str, dex, con]) =>
    when(equal({ kind: "heroField", id: "tSize" }, size),
      stat("aSTR", str), stat("aDEX", dex), ...con ? [stat("aCON", con)] : []));
}

export const polymorphGroup = "t20Poly";

export function polymorph(): Action[] {
  return [
    ...normalizeSize(), ...meldArmor(),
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
        minus({ kind: "heroField", id: "tSize" }, { kind: "stat", target, field: "gSize", step: "equipment" }))]),
    { kind: "skillBonus", id: "skDisguise", amount: 10 },
  ];
}

// Wild armor keeps its benefits, as does the hero's natural armor.
export function meldArmor(): Action[] {
  const equipment = where(hero.armor,
    { type: "armor", group: "thingid", tag: "mNatural", exclude: true },
    { type: "armor", group: "Ability", tag: "iWild", exclude: true });
  const armor = { type: "armor", group: "EquipType", tag: "Armor" } as const;
  return [armor, shields].map(filter => forEach(where(equipment, filter), target => {
    const property = (field: string): Stat => ({ kind: "stat", target, field, step: "gear" });
    return [
      { kind: "mark", target, group: "Helper", tag: "NoArmor", step: "gear" },
      ...ignoreArmorSpeed(target),
      set(property("arMaxDex"), 999), set(property("arArcFail"), 0),
      set(property("arArmorChk"), 0), set({ ...property("gWeight"), step: "weight" }, 0),
    ];
  }));
}
