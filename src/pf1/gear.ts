import type { NativeRecord } from "../adjustment";
import { tag, type CatalogRecord, type Identity } from "../compiler/records";
import {
  allowEdits, each, find, forEachPick, format, increase, numberField, on, present,
  removeTag, self, signed, situational, stop, tagged, textField, when, type Effect,
} from "../program";
import type { SaveCheck } from "./checks";
import { equipmentEffects, worn, type EquipmentOptions } from "./record-effects";

type Protection = {
  save: SaveCheck; against: string; bonus: { type: "circumstance"; amount: number };
  supplements?: NativeRecord<"gear">;
};

export function gear(spec: Identity & EquipmentOptions & {
  cost: number; weight: number; clothing?: boolean; merge?: boolean; protection?: Protection;
}): CatalogRecord {
  const { protection, uses, replaces } = spec;
  const compiled = equipmentEffects(spec);
  const programs = [...compiled.programs];
  if (protection) {
    const { save, against, bonus, supplements } = protection;
    compiled.analysis.details.push(`Note: ${save.label} +${bonus.amount} circumstance vs. ${against}` +
      (supplements ? " (supplements " + supplements.id + ")" : ""));
    if (uses) throw Error("Gear protection and daily uses share a tracker: " + spec.id);
    if (!against.trim() || !Number.isSafeInteger(bonus.amount) || bonus.amount <= 0)
      throw Error("Expected a positive situational bonus and a condition: " + spec.id);
    const effects: Effect[] = [];
    if (replaces) effects.push(removeTag(self, "DescInfo", replaces));
    effects.push(worn);
    // The first matching outfit owns the combined note. Otherwise show this item's own bonus.
    if (supplements) effects.push(forEachPick(supplements.component, [
      when(present(numberField("gIsEquip", each)), [
        allowEdits, increase(numberField("trkMax", each), bonus.amount), stop,
      ]),
    ], tagged("thingid", supplements.id)));
    else compiled.fields.trkMax = bonus.amount;
    effects.push(situational(find(save.picks[0]),
      format(signed(supplements ? bonus.amount : numberField("trkMax")), " circumstance bonus vs. ", against),
      textField("name")));
    programs.push(on(supplements ? "supplement" : "scaling", effects));
  }
  return {
    identity: spec, component: "Gear", analysis: compiled.analysis, ...(spec.merge && { stacking: "merge" }),
    fields: { gCost: spec.cost, gWeight: spec.weight, ...compiled.fields },
    tags: [
      ...(spec.clothing ? [tag("gType", "Clothing"), tag("Helper", "GearSize")] : []),
      tag("Helper", "EquipMag"), tag("Helper", "ShowSpec"), ...compiled.tags,
    ],
    grants: compiled.grants, programs,
  };
}
