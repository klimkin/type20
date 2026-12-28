import {
  assignText, declare, format, limit, local, numberField, on, present, recordId, self, set, state, tagValue, trimStart, when,
  type Form, type Numeric, type Target,
} from "../program";
import { checkShape, ruleLabel } from "../compiler/identity";
import { lookup, checkItemFields, checkReplacement, type ComponentIdentity } from "./validation";
import { checkIdentity, identityShape, tag, type CatalogRecord } from "../compiler/records";
import { bodySlots, type BodySlot } from "./catalog";
import { effectShape, equipmentEffects, magicItemVisibility, type EquipmentOptions } from "./record-effects";

export const occupies = (slot: BodySlot, item: Target = self) => tagValue(item,"Hero",lookup(bodySlots, slot, "body slot"));
export function grantSkillRanks(skill: Target, amount: Numeric) {
  if (arguments.length !== 2) throw Error("grantSkillRanks takes a skill and an amount");
  const ranks = numberField("skItem",skill);
  return set(ranks,limit("maximum",ranks,amount));
}

// The first three choices are available to the purchase editor's target pickers.
export const purchaseSlot = state.choice(4);
export function bindItemSlot(slot = purchaseSlot) {
  const location = local("slot","string");
  return on("initialize",[when(present(slot.selected),[
    declare(location),set(location,recordId(slot.chosen)),set(location,format("Hero.",trimStart(location,2))),
    assignText(self,location),
  ])]);
}

export type ItemAppearance<C extends string = string> = { component: C; type: string; school: string };
export const magicItemPurchase = () => ({ template: "BuyGeneral",bootstrap: "gCustMagic" });

export function customMagicItem<C extends string = "Wondrous">(spec:
  Omit<CatalogRecord,"component" | "transaction" | "editor" | "grants" | "identity" | "analysis"> & EquipmentOptions & {
  identity: ComponentIdentity<NoInfer<C>>; editor: Form; appearance?: ItemAppearance<C>;
}): CatalogRecord<C | "Wondrous"> {
  checkIdentity(spec?.identity);
  const label = ruleLabel(spec.identity.id, spec.identity.name);
  checkShape(spec, { ...effectShape, identity: "value", editor: "value", appearance: "value?", uniqueness: "string?",
    stacking: "string?", fields: "dictionary?", tables: "dictionary?", tags: "array?", programs: "array?",
    companion: "value?", validateCatalog: "function?" }, label);
  const { appearance = { component: "Wondrous", type: "Wonder", school: "Enchant" },
    tags = [], editor, grants, ...record } = spec;
  checkShape(record.identity, identityShape, label);
  checkShape<ItemAppearance>(appearance, { component: "string", type: "string", school: "string" }, label + " appearance");
  checkReplacement(appearance.component, record.identity);
  checkItemFields(record.fields, record.identity);
  const compiled = equipmentEffects({ id: record.identity.id, name: record.identity.name, ...record, grants: grants ?? [] });
  return {
    ...record,component: appearance.component,transaction: 2, analysis: compiled.analysis,
    fields: { ...record.fields, ...compiled.fields },
    programs: [...record.programs ?? [], ...compiled.programs],
    grants: compiled.grants,
    tags: [
      tag("gType",appearance.type),tag("Helper","EquipMag"),tag("Helper","CustomItem"),tag("iSchool",appearance.school),
      ...magicItemVisibility(spec, true), tag("User","NoAutoName"),...tags,...compiled.tags,
    ],
    editor: { ...editor,purchase: editor.purchase ?? magicItemPurchase() },
  };
}
