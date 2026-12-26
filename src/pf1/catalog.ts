import { checkOptions, ruleLabel, withRuleContext } from "../compiler/identity";
import { quantity, nonnegative, referenceId, checkReplacement, recordHeader, type Identity, lookup, namedId } from "./validation";
import { catalog as buildCatalog, type RecordRef, type CatalogRecord, tag } from "../compiler/records";
import { bonus, each, find, forEachPick, increase, numberField, on, present, tagged, when,
  type Effect } from "../program";
import type { Action } from "../adjustment";
import { effectKeys, equipmentEffects, type EquipmentOptions } from "./record-effects";
import type { Alignment } from "./alignment";

export { tag, sharedProcedure, type CatalogRecord, type Publication } from "../compiler/records";
export type { Identity } from "./validation";
export { prose } from "../compiler/prose";

// Custom records can enter a catalog without going through a named builder.
export function catalog(spec: Parameters<typeof buildCatalog>[0]) {
  checkOptions(spec, ["name", "author", "records", "procedures"], spec.name);
  for (const { component, identity, companion } of spec.records) {
    checkReplacement(component, identity);
    if (companion) checkReplacement(companion.component, companion.identity);
  }
  return buildCatalog(spec);
}

type EquippedEffect =
  | { channel: "positive" | "negative"; extraDice: number }
  | Effect;

export const whileEquipped = (changes: readonly Effect[]) => when(present(numberField("gIsEquip")),changes);

function equippedEffects(effects: readonly EquippedEffect[]) {
  const early: Effect[] = [], late: Effect[] = [];
  for (const effect of effects) {
    if ("channel" in effect) {
      checkOptions(effect, ["channel", "extraDice"], "Channel");
      quantity(effect.extraDice, "extra channel dice");
      late.push(forEachPick("Ability",[increase(numberField("abValue2",each),effect.extraDice)],
        tagged("Helper",lookup({ positive: "ChannelPos", negative: "ChannelNeg" }, effect.channel, "channel"))));
    } else early.push(effect);
  }
  return [
    ...(early.length ? [on("equipment",[whileEquipped(early)])] : []),
    ...(late.length ? [on("abilities",[whileEquipped(late)])] : []),
  ];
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

// Preserve the native equipment macros for constant bonuses on installed skills.
function equippedSkill(action: Action) {
  if (action.kind !== "bonus" || typeof action.amount !== "number" ||
      action.target.kind !== "fixed" || action.target.type !== "skill") return;
  const type = action.field === "BonComp" ? "competence" : action.field === "BonEnhance" ? "enhancement" : undefined;
  if (type) return bonus(type, find(action.target.id), action.amount);
}

export function wondrousItem(spec: Identity<"wondrousItem"> & EquipmentOptions & {
  cost?: number; weight?: number; casterLevel?: number; school?: keyof typeof schools;
  slot: BodySlot; equipped?: readonly EquippedEffect[];
}): CatalogRecord {
  if (spec.cost !== undefined) nonnegative(spec.cost, "cost", spec);
  if (spec.weight !== undefined) nonnegative(spec.weight, "weight", spec);
  const names: Partial<Record<BodySlot, string>> = { hands: "Hands", feet: "Feet" };
  const equipped = [...spec.equipped ?? []];
  const nativeSkills: Action[] = [];
  const actions = withRuleContext(ruleLabel(spec.id, spec.name), () => (spec.effects ?? []).filter(action => {
    const skill = spec.toggle === undefined && equippedSkill(action);
    if (skill) {
      equipped.push(skill);
      nativeSkills.push(action);
    }
    return !skill;
  }));
  const effects = equipmentEffects({ ...spec, effects: actions }, nativeSkills);
  return {
    ...recordHeader("Wondrous", spec, [
      ...effectKeys, "cost", "weight", "casterLevel", "school", "slot", "equipped",
    ]),
    grants: effects.grants, analysis: effects.analysis,
    fields: { gCost: spec.cost, gWeight: spec.weight, iCL: spec.casterLevel, ...effects.fields },
    tags: [
      tag("Hero", lookup(bodySlots, spec.slot, "body slot", spec), names[spec.slot]), tag("gType", "Wonder", "Wondrous Item", "Wonder"),
      tag("Helper", "EquipMag", "EquipMag"),
      ...(spec.school !== undefined ? [lookup(schools, spec.school, "school", spec)] : []), ...(spec.uses ? [tag("Helper","ShowSpec"), tag("Helper","EquipAvail")] : []), ...effects.tags,
    ],
    programs: [...equippedEffects(equipped), ...effects.programs],
  };
}

const dispositions = { LE: "LawEvil", CE: "ChaotEvil" } satisfies Partial<Record<Alignment, string>>;

export function deity(spec: Identity<"deity"> & {
  portfolio: string; nation: string; symbol: string; worshippers?: string; sacredAnimal?: string;
  alignment: keyof typeof dispositions | { id: string };
  domains: readonly RecordRef<"domain">[]; favoredWeapons: readonly RecordRef<"weapon">[]; category?: string;
}): CatalogRecord {
  return {
    ...recordHeader("Deity", spec, [
      "portfolio", "nation", "symbol", "worshippers", "sacredAnimal", "alignment", "domains", "favoredWeapons",
      "category",
    ]),
    uniqueness: "unique",
    fields: { deiPortfol: spec.portfolio, deiNation: spec.nation, deiSymbol: spec.symbol,
      deiWorship: spec.worshippers, deiSacAnim: spec.sacredAnimal },
    tags: [...spec.domains.map(d => tag("AllowDom", referenceId(d, "domain"))), ...spec.favoredWeapons.map(w => tag("WepProf", referenceId(w, "weapon"))),
      tag("AlignTemp", namedId(dispositions, spec.alignment, "deity alignment", spec)),
      ...(spec.category ? [tag("DeityCat",spec.category)] : [])],
  };
}

export function animalTrick(spec: Identity<"animalTrick"> & { dc: number; requiresFeat: RecordRef<"feat"> }): CatalogRecord {
  return { ...recordHeader("AnimTrick", spec, ["dc", "requiresFeat"]), uniqueness: "useronce",
    fields: { triDC: quantity(spec.dc, "trick DC", spec) }, tags: [tag("ReqFeat", referenceId(spec.requiresFeat, "feat"))] };
}
