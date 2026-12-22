import { add, forEach, set, where, type Action, type Feature, type Profile, type Stat } from "../adjustment";
import { hero, ignoreArmorSpeed, senses, shields } from "./adjustments";

const sizes = { diminutive: -3, tiny: -2, small: -1, medium: 0, large: 1, huge: 2 };
const dice = { "1d3": "1d3_3", "1d4": "1d4_4", "1d6": "1d6_5", "1d8": "1d8_6", "2d4": "2d4_6", "2d6": "2d6_104" };
const attacks = { bite: "wBite", claws: "wClaw", gore: "wGore", slam: "wSlam" };
const movement = { climb: "xClimb", fly: "xFly", swim: "xSwim" };

export type CreatureForm = Readonly<{
  id: string; name: string; size: keyof typeof sizes;
  speed: number;
  movement?: Partial<Record<keyof typeof movement, number>>;
  senses?: readonly (keyof typeof senses)[];
  attacks?: readonly { kind: keyof typeof attacks; damage: keyof typeof dice; count?: number }[];
  strength?: number; dexterity?: number; constitution?: number; naturalArmor?: number;
}>;

function physical(id: string, field: string): Stat {
  return { kind: "stat", target: { kind: "fixed", type: "physical", id }, field, step: "form" };
}

export function creatureForm(form: CreatureForm): Profile {
  if (form.speed < 0) throw Error("Negative movement speed");
  const effects: Action[] = [
    { kind: "heroValue", id: "tSize", amount: sizes[form.size], step: "form" },
    set(physical("Speed", "tSpeed"), form.speed),
  ];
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
  const grants: Feature[] = (form.senses ?? []).map(sense => senses[sense]);
  for (const attack of form.attacks ?? []) {
    const count = attack.count ?? 1;
    if (!Number.isSafeInteger(count) || count < 1) throw Error("Invalid natural attack count");
    // On a two-handed race Classic caps each claw pick at two attacks.
    const group = attack.kind === "claws" ? 2 : count;
    for (let remaining = count; remaining > 0; remaining -= group) {
      grants.push({ kind: "grant", id: attacks[attack.kind],
        properties: { Value: String(Math.min(group, remaining)), wMain: dice[attack.damage] } });
    }
  }
  return { id: form.id, name: form.name, effects, grants };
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
