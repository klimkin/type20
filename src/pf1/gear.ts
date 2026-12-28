import { inspect } from "../adjustment/nodes";
import { nonnegative, type Identity, recordHeader } from "./validation";
import type { Against, NativeRecord } from "../adjustment";
import { describeInput, integerInRange, ruleLabel } from "../compiler/identity";
import { recordId, tag, type CatalogRecord } from "../compiler/records";
import {
  allowEdits, each, find, forEachPick, format, increase, numberField, on, present,
  removeTag, self, signed, situational, stop, tagged, textField, when, type Effect,
} from "../program";
import { describeAccess } from "./analysis";
import { writeTarget } from "./dependencies";
import { effectShape, equipmentEffects, worn, type EquipmentOptions } from "./record-effects";

type Gear = Identity<"gear"> & EquipmentOptions & {
  cost: number; weight: number; clothing?: boolean; merge?: boolean;
} & (
  | { combinedNote: Against; supplements?: NativeRecord<"gear">; uses?: never }
  | { combinedNote?: never; supplements?: never }
);

function validateSupplement(spec: Gear, records: readonly CatalogRecord[]) {
  const target = spec.supplements!.id;
  const matches = records.filter(r => r.component === "Gear" &&
    (r.identity.replaces ? recordId(r.identity.replaces) : r.identity.id) === target);
  const base = matches.length === 1 ? matches[0]!.identity as Gear : undefined;
  const own = inspect(spec.combinedNote!), other = inspect(base?.combinedNote);
  const expected = writeTarget(own.contribution)!;
  const actual = other && writeTarget(other.contribution);
  if (!other || base?.supplements || base?.uses || other.situation !== own.situation ||
      other.description !== own.description || actual?.group !== expected.group || actual.id !== expected.id)
    throw Error(spec.name + " needs one matching combined note on " +
      (base ? base.name + " (" + target + ")" : target) + " in the same catalog");
}

export function gear(spec: Gear): CatalogRecord<"Gear"> {
  if (spec && Object.hasOwn(spec, "supplements") && !spec.supplements)
    throw Error(ruleLabel(spec.id, spec.name) + " — Missing supplement target. Check the gear reference or omit supplements.");
  const header = recordHeader("Gear", spec, {
    ...effectShape, cost: "value", weight: "value", clothing: "boolean?", merge: "boolean?",
    combinedNote: "value?", supplements: "value?",
  });
  nonnegative(spec.cost, "cost", spec);
  nonnegative(spec.weight, "weight", spec);
  const { supplements, uses, replaces, name } = spec;
  const combinedNote = inspect(spec.combinedNote);
  if (supplements && (supplements.kind !== "definition" || supplements.recordType !== "gear"))
    throw Error(ruleLabel(spec.id, spec.name) + " — Expected a gear reference for supplements, received " + describeInput(supplements));
  if (supplements && !combinedNote) throw Error("A supplement needs a combined note: " + name);
  const compiled = equipmentEffects(spec);
  const programs = [...compiled.programs];
  if (combinedNote) {
    if (combinedNote.kind !== "situational" || !combinedNote.contribution || !combinedNote.target)
      throw Error(ruleLabel(spec.id, spec.name) + " — Expected combinedNote from against(...), received " + describeInput(combinedNote));
    const { target, contribution, description, situation } = combinedNote;
    const { amount } = contribution;
    if (target.kind !== "fixed" || !integerInRange(amount, 1))
      throw Error("Combined notes require a fixed target and positive integer bonus: " + spec.name);
    if (uses) throw Error("Combined notes and daily uses share a tracker: " + name);
    compiled.analysis.details.push(`Note: ${describeAccess(writeTarget(contribution)!)} +${amount} ${description}${situation}` +
      (supplements ? " (supplements " + supplements.id + ")" : ""));
    const effects: Effect[] = [];
    if (replaces) effects.push(removeTag(self, "DescInfo", recordId(replaces)));
    effects.push(worn);
    // The first matching outfit owns the combined note. Otherwise show this item's own bonus.
    if (supplements) effects.push(forEachPick(supplements.component, [
      when(present(numberField("gIsEquip", each)), [
        allowEdits, increase(numberField("trkMax", each), amount), stop,
      ]),
    ], tagged("thingid", supplements.id)));
    else compiled.fields.trkMax = amount;
    effects.push(situational(find(target.id),
      format(signed(supplements ? amount : numberField("trkMax")), " " + description, situation),
      textField("name")));
    programs.push(on(supplements ? "supplement" : "scaling", effects));
  }
  return {
    ...(supplements && { validateCatalog: (records: readonly CatalogRecord[]) => validateSupplement(spec, records) }),
    ...header,
    analysis: compiled.analysis, ...(spec.merge && { stacking: "merge" }),
    fields: { gCost: spec.cost, gWeight: spec.weight, ...compiled.fields },
    tags: [
      ...(spec.clothing ? [tag("gType", "Clothing"), tag("Helper", "GearSize")] : []),
      tag("Helper", "EquipMag"), tag("Helper", "ShowSpec"), ...compiled.tags,
    ],
    grants: compiled.grants, programs,
  };
}
