import {
  assignText, declare, format, limit, local, numberField, on, present, recordId, self, set, state, tagValue, trimStart, when,
  type Form, type Numeric, type Target,
} from "../program";
import { checkOptions, ruleLabel } from "../compiler/identity";
import { identityKeys, lookup, checkReplacement, type ComponentIdentity } from "./validation";
import { tag, type CatalogRecord } from "../compiler/records";
import { bodySlots, type BodySlot } from "./catalog";
import { effectKeys, equipmentEffects, type EquipmentOptions } from "./record-effects";

export const occupies = (slot: BodySlot, item: Target = self) => tagValue(item,"Hero",lookup(bodySlots, slot, "body slot"));
export function grantSkillRanks(skill: Target, amount: Numeric, mode: "maximum" | "replace" = "maximum") {
  if (mode !== "maximum" && mode !== "replace") throw Error("Unknown skill rank mode: " + mode);
  const ranks = numberField("skItem",skill);
  return set(ranks,mode === "replace" ? amount : limit("maximum",ranks,amount));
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
  Omit<CatalogRecord,"component" | "transaction" | "editor" | "grants" | "identity"> & EquipmentOptions & {
  identity: ComponentIdentity<NoInfer<C>>; editor: Form; appearance?: ItemAppearance<C>;
}): CatalogRecord {
  const label = ruleLabel(spec.identity.id, spec.identity.name);
  checkOptions(spec, [...effectKeys, "identity", "editor", "appearance", "analysis", "uniqueness", "stacking",
    "fields", "tables", "tags", "programs", "companion", "validateCatalog"], label);
  const { appearance = { component: "Wondrous", type: "Wonder", school: "Enchant" },
    tags = [], editor, grants, ...record } = spec;
  checkOptions(record.identity, identityKeys, label);
  checkOptions(appearance, ["component", "type", "school"], label + " appearance");
  checkReplacement(appearance.component, record.identity);
  const compiled = equipmentEffects({ id: record.identity.id, name: record.identity.name, ...record, grants: grants ?? [] });
  return {
    ...record,component: appearance.component,transaction: 2, analysis: compiled.analysis,
    fields: { ...record.fields, ...compiled.fields },
    programs: [...record.programs ?? [], ...compiled.programs],
    grants: compiled.grants,
    tags: [
      tag("gType",appearance.type),tag("Helper","EquipMag"),tag("Helper","CustomItem"),tag("iSchool",appearance.school),
      tag("Helper","EquipAvail"),tag("User","NoAutoName"),...tags,...compiled.tags,
    ],
    editor: { ...editor,purchase: editor.purchase ?? magicItemPurchase() },
  };
}
