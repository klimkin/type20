import { catalog, type CatalogRecord, type Identity, tag } from "../compiler/records";
import { type BonusItem, itemScripts } from "../compiler/item-effects";
import { type PurchaseForm, purchaseForm } from "../compiler/item-form";
import { itemProcedures, type ItemProcedures, slotCheck } from "../compiler/item-procedures";
import { bodySlots, type BodySlot } from "./catalog";

type Affinities = {
  preferred: Record<string, readonly BodySlot[]>;
  universalSlots?: readonly BodySlot[];
  unrestricted?: readonly string[];
};
type CustomItem = Identity & BonusItem & { form: PurchaseForm; affinity: Affinities };
type Slot = { slot: BodySlot; noun: string; weight?: number };

export function bonusItems(spec: {
  name: string; author: string; procedures: ItemProcedures; slots: readonly Slot[];
  items: readonly CustomItem[];
}) {
  const available = new Set(spec.slots.map(s => s.slot));
  function slotName(slot: BodySlot) {
    if (!available.has(slot)) throw Error("Undefined item slot: " + slot);
    return bodySlots[slot];
  }
  const shared = itemProcedures(spec.procedures, spec.slots.map(({ slot, ...props }) => ({
    ...props, tag: slotName(slot), ring: slot === "ring",
  })));
  const checks = new Map<string, ReturnType<typeof slotCheck>>();
  for (const { checkSlot, target, affinity } of spec.items) {
    const check = slotCheck(checkSlot, {
      group: target === "ability" ? "AttribCat" : "ClassSkill",
      rules: Object.fromEntries(Object.entries(affinity.preferred).map(([id, allowed]) => [id, allowed.map(slotName)])),
      anyTarget: (affinity.universalSlots ?? []).map(slotName),
      anySlot: affinity.unrestricted ?? [],
    });
    const previous = checks.get(checkSlot);
    if (previous && previous[2] !== check[2]) throw Error("Conflicting slot rules: " + checkSlot);
    checks.set(checkSlot, check);
  }
  return catalog({
    name: spec.name, author: spec.author,
    procedures: [shared.warning, ...checks.values(), shared.name, shared.weight],
    records: spec.items.map((item): CatalogRecord => ({
      identity: item, component: "Wondrous", transaction: 2,
      tags: [
        tag("gType","Wonder"), tag("Helper","EquipMag"), tag("Helper","CustomItem"), tag("iSchool","Enchant"),
        tag("Helper","EquipAvail"), tag("User","NoAutoName"),
      ],
      scripts: itemScripts(item, spec.procedures), editor: purchaseForm(item.form, item, spec.procedures.warning),
    })),
  });
}
