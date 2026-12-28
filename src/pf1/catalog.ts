import { type NonEmpty, checkObject, checkShape, ruleLabel, withRuleContext } from "../compiler/identity";
import { quantity, nonnegative, referenceId, checkItemFields, checkReplacement, recordHeader, type Identity, type NamedChoice, lookup, namedId } from "./validation";
import { catalog as buildCatalog, checkIdentity, type RecordRef, type CatalogRecord, tag } from "../compiler/records";
import { bonus, find, numberField, on, present, when, type Effect } from "../program";
import { grantMarkers } from "./grants";
import { inspect } from "../adjustment/nodes";
import type { Action } from "../adjustment";
import { effectShape, equipmentEffects, magicItemVisibility, type EquipmentOptions } from "./record-effects";
import type { Alignment } from "./alignment";

export { tag, sharedProcedure, type CatalogRecord, type Publication } from "../compiler/records";
export { catalogRef } from "./validation";
export type { Identity } from "./validation";
export { prose } from "../compiler/prose";

// Custom records can enter a catalog without going through a named builder.
export function catalog<const R extends readonly CatalogRecord[]>(spec: Parameters<typeof buildCatalog>[0] & { records: NonEmpty<R> }) {
  checkShape<Parameters<typeof buildCatalog>[0]>(spec, { name: "string", author: "string?", records: "array", procedures: "array?" }, spec?.name ?? "Catalog");
  function prepare(record: CatalogRecord): CatalogRecord {
    checkObject(record, spec.name + " — Catalog record");
    checkIdentity(record.identity);
    checkReplacement(record.component, record.identity);
    checkItemFields(record.fields, record.identity);
    const label = ruleLabel(record.identity.id, record.identity.name);
    checkShape({ grants: record.grants, tags: record.tags }, { grants: "array?", tags: "array?" }, label);
    const markers = grantMarkers((record.grants ?? []).flatMap(grant => {
      checkShape({ tags: grant?.tags }, { tags: "array?" }, label + " grant");
      return (grant?.tags ?? []).filter(t => t?.group === "Custom").map(t => t.tag);
    }))
      .filter(marker => !record.tags?.some(t => t?.group === marker.group && t.tag === marker.tag));
    if (!markers.length && !record.companion) return record;
    return { ...record, ...(markers.length && { tags: [...record.tags ?? [], ...markers] }),
      ...(record.companion && { companion: prepare(record.companion) }) };
  }
  return buildCatalog({ ...spec, records: spec.records.map(prepare) });
}

export const whileEquipped = (changes: readonly Effect[]) => when(present(numberField("gIsEquip")),changes);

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
function equippedSkill(input: Action) {
  const action = inspect(input);
  if (action?.kind !== "bonus" || typeof action.amount !== "number" ||
      action.target.kind !== "fixed" || action.target.type !== "skill") return;
  const type = action.field === "BonComp" ? "competence" : action.field === "BonEnhance" ? "enhancement" : undefined;
  if (type) return bonus(type, find(action.target.id), action.amount);
}

export function wondrousItem(spec: Identity<"wondrousItem"> & EquipmentOptions & {
  cost?: number; weight?: number; casterLevel?: number; school?: keyof typeof schools;
  slot: BodySlot;
}): CatalogRecord<"Wondrous"> {
  const header = recordHeader("Wondrous", spec, {
    ...effectShape, cost: "value?", weight: "value?", casterLevel: "value?", school: "string?", slot: "string",
  });
  if (spec.cost !== undefined) nonnegative(spec.cost, "cost", spec);
  if (spec.weight !== undefined) nonnegative(spec.weight, "weight", spec);
  const names: Partial<Record<BodySlot, string>> = { hands: "Hands", feet: "Feet" };
  const equipped: Effect[] = [];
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
    ...header,
    grants: effects.grants, analysis: effects.analysis,
    fields: { gCost: spec.cost, gWeight: spec.weight, iCL: spec.casterLevel, ...effects.fields },
    tags: [
      tag("Hero", lookup(bodySlots, spec.slot, "body slot", spec), names[spec.slot]), tag("gType", "Wonder", "Wondrous Item", "Wonder"),
      tag("Helper", "EquipMag", "EquipMag"),
      ...(spec.school !== undefined ? [lookup(schools, spec.school, "school", spec)] : []),
      ...magicItemVisibility(spec), ...effects.tags,
    ],
    programs: [...(equipped.length ? [on("equippedSkills",[whileEquipped(equipped)])] : []), ...effects.programs],
  };
}

const dispositions = {
  LG: "LawGood", NG: "NeutGood", CG: "ChaotGood",
  LN: "LawNeut", N: "NeutNeut", CN: "ChaotNeut",
  LE: "LawEvil", NE: "NeutEvil", CE: "ChaotEvil",
} as const satisfies Record<Alignment, string>;

export function deity(spec: Identity<"deity"> & {
  portfolio: string; nation: string; symbol: string; worshippers?: string; sacredAnimal?: string;
  alignment: NamedChoice<typeof dispositions>;
  domains: readonly RecordRef<"domain">[]; favoredWeapons: readonly RecordRef<"weapon">[]; category?: string;
}): CatalogRecord<"Deity"> {
  return {
    ...recordHeader("Deity", spec, {
      portfolio: "string", nation: "string", symbol: "string", worshippers: "string?", sacredAnimal: "string?",
      alignment: "value", domains: "array", favoredWeapons: "array", category: "string?",
    }),
    uniqueness: "unique",
    fields: { deiPortfol: spec.portfolio, deiNation: spec.nation, deiSymbol: spec.symbol,
      deiWorship: spec.worshippers, deiSacAnim: spec.sacredAnimal },
    tags: [...spec.domains.map(d => tag("AllowDom", referenceId(d, "domain"))), ...spec.favoredWeapons.map(w => tag("WepProf", referenceId(w, "weapon"))),
      tag("AlignTemp", namedId(dispositions, spec.alignment, "deity alignment", spec)),
      ...(spec.category ? [tag("DeityCat",spec.category)] : [])],
  };
}

export function animalTrick(spec: Identity<"animalTrick"> & { dc: number; requiresFeat: RecordRef<"feat"> }): CatalogRecord<"AnimTrick"> {
  return { ...recordHeader("AnimTrick", spec, { dc: "value", requiresFeat: "value" }), uniqueness: "useronce",
    fields: { triDC: quantity(spec.dc, "trick DC", spec) }, tags: [tag("ReqFeat", referenceId(spec.requiresFeat, "feat"))] };
}
