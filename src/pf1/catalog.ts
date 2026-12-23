import { catalog as compileCatalog, type CatalogRecord, type Identity, tag } from "../compiler/records";
import { bonus, each, find, forEachPick, increase, numberField, on, present, tagged, when,
  absent, stopIf, type Bonus, type Effect, type Procedure } from "../program";
import type { Action, NativeRecord } from "../adjustment";
import { recordEffects, type Toggle } from "./record-effects";
import type { Alignment } from "./alignment";

export type { Publication } from "../compiler/records";
export type EquippedEffect =
  | { skill: NativeRecord<"skill">; bonus: Bonus; amount: number }
  | { channel: "positive" | "negative"; extraDice: number }
  | Effect;

export const whileEquipped = (changes: readonly Effect[]) => when(present(numberField("gIsEquip")),changes);

function equippedEffects(effects: readonly EquippedEffect[]) {
  const early: Effect[] = [], late: Effect[] = [];
  for (const effect of effects) {
    if ("channel" in effect) {
      late.push(forEachPick("Ability",[increase(numberField("abValue2",each),effect.extraDice)],
        tagged("Helper",effect.channel === "positive" ? "ChannelPos" : "ChannelNeg")));
    } else early.push("skill" in effect ? bonus(effect.bonus,find(effect.skill.id),effect.amount) : effect);
  }
  return [
    ...(early.length ? [on("equipment",[whileEquipped(early)])] : []),
    ...(late.length ? [on("abilities",[whileEquipped(late)])] : []),
  ];
}

export function catalog({ name, author, records, procedures = [] }: {
  name: string; author?: string; records: readonly CatalogRecord[]; procedures?: readonly Procedure[];
}) {
  return compileCatalog({ name, ...(author && { author }), records, procedures });
}

export const bodySlots = {
  waist: "EqpWaist", body: "EqpBody", torso: "EqpTorso", eyes: "EqpEyes", feet: "EqpFoot",
  hands: "EqpHand", head: "EqpHead", headband: "EqpHBand", neck: "EqpNeck", ring: "EqpRing",
  shoulders: "EqpBack", wrists: "EqpWrist",
} as const;
export type BodySlot = keyof typeof bodySlots;

const schools = {
  transmutation: tag("iSchool", "Transmutat", "Transmutation", "Trans"),
  necromancy: tag("iSchool", "Necromancy", "Necromancy", "Necro"),
  enchantment: tag("iSchool", "Enchant", "Enchantment", "Ench"),
  abjuration: tag("iSchool", "Abjur"), conjuration: tag("iSchool", "Conjur"), divination: tag("iSchool", "Divination"),
  evocation: tag("iSchool", "Evocation"), illusion: tag("iSchool", "Illusion"), universal: tag("iSchool", "Universal"),
} as const;

export function wondrousItem(spec: Identity & {
  cost: number; weight?: number; casterLevel?: number; school?: keyof typeof schools;
  slot: BodySlot; equipped?: readonly EquippedEffect[];
  toggle?: Toggle; effects?: readonly Action[];
}): CatalogRecord {
  const names: Partial<Record<BodySlot, string>> = { hands: "Hands", feet: "Feet" };
  const effects = recordEffects(spec, { guards: [stopIf(absent(numberField("gIsEquip")))] });
  return {
    identity: spec, component: "Wondrous",
    fields: { gCost: spec.cost, gWeight: spec.weight, iCL: spec.casterLevel, ...effects.fields },
    tags: [
      tag("Hero", bodySlots[spec.slot], names[spec.slot]), tag("gType", "Wonder", "Wondrous Item", "Wonder"),
      tag("Helper", "EquipMag", "EquipMag"),
      ...(spec.school ? [schools[spec.school]] : []), ...effects.tags,
    ],
    programs: [...equippedEffects(spec.equipped ?? []), ...effects.programs],
  };
}

const dispositions = { LE: "LawEvil", CE: "ChaotEvil" } satisfies Partial<Record<Alignment, string>>;

export function deity(spec: Identity & {
  portfolio: string; nation: string; symbol: string; worshippers?: string; sacredAnimal?: string;
  alignment: keyof typeof dispositions | { id: string };
  domains: readonly string[]; favoredWeapons: readonly string[]; category?: string;
}): CatalogRecord {
  return {
    identity: spec, component: "Deity", uniqueness: "unique",
    fields: { deiPortfol: spec.portfolio, deiNation: spec.nation, deiSymbol: spec.symbol,
      deiWorship: spec.worshippers, deiSacAnim: spec.sacredAnimal },
    tags: [...spec.domains.map(d => tag("AllowDom",d)), ...spec.favoredWeapons.map(w => tag("WepProf",w)),
      tag("AlignTemp", typeof spec.alignment === "string" ? dispositions[spec.alignment] : spec.alignment.id),
      ...(spec.category ? [tag("DeityCat",spec.category)] : [])],
  };
}

export function animalTrick(spec: Identity & { dc: number; requiresFeat: string }): CatalogRecord {
  return { identity: spec, component: "AnimTrick", uniqueness: "useronce",
    fields: { triDC: spec.dc }, tags: [tag("ReqFeat", spec.requiresFeat)] };
}
