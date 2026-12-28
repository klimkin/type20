import { checkShape, ruleLabel } from "../compiler/identity";
import { tag } from "../compiler/records";
import type { Batch, RowDefinition, TrackerOptions } from "../dsl";
import { lower } from "../patterns/plan";
import { lookup } from "./validation";

// Classic uses the same school IDs for items and spells. Some names
// are abbreviated even when the full spelling fits in the tag.
export const schools = {
  transmutation: tag("iSchool", "Transmutat", "Transmutation", "Trans"),
  necromancy: tag("iSchool", "Necromancy", "Necromancy", "Necro"),
  enchantment: tag("iSchool", "Enchant", "Enchantment", "Ench"),
  abjuration: tag("iSchool", "Abjur"), conjuration: tag("iSchool", "Conjur"), divination: tag("iSchool", "Divination"),
  evocation: tag("iSchool", "Evocation"), illusion: tag("iSchool", "Illusion"), universal: tag("iSchool", "Universal"),
} as const;

type SpellAdjustment = TrackerOptions<keyof typeof schools>;

export function spellAdjustment<const T extends SpellAdjustment["onAdd"]>(input: Omit<SpellAdjustment, "onAdd"> & {
  onAdd: T & (T extends readonly [] ? never : unknown);
}) {
  checkShape<SpellAdjustment>(input, { id: "string", source: "value", layout: "value?", onAdd: "value", endWhen: "string",
    placement: "string?" }, input?.id ? ruleLabel(input.id, input.source?.name) : "Spell adjustment");
  const { onAdd, ...spec }: SpellAdjustment = input;
  if (typeof onAdd !== "object" || (!Array.isArray(onAdd) && !("pool" in onAdd)))
    throw Error(ruleLabel(spec.id, spec.source?.name) + " — Expected a list or draw for onAdd");
  const batch: Batch = "pool" in onAdd ? onAdd : { mode: "fixed", pool: onAdd, count: onAdd.length };
  return { ...spec, kind: "rows" as const, batch };
}

// Normalize at compilation as callers can also supply a modified definition.
export function spellPlan(definition: RowDefinition) {
  const plan = lower(definition);
  const ref = plan.source.reference;
  if (!ref) return plan;
  const school = lookup(schools, ref.school, "spell school").tag;
  return { ...plan, source: { ...plan.source, reference: { ...ref, school } } };
}
