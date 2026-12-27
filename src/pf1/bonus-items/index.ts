import { integerInRange, checkShape, identityKeys, identityShape, program as p } from "type20/core";
import {
  abilityId, bindItemSlot, catalog, customMagicItem, grantSkillRanks, selectionList, sharedProcedure, whileEquipped,
  type CatalogRecord, type ItemAppearance,
} from "type20/pf1";
import { bonusEditor, type BonusEditor } from "./editor";
import { groupedNames, listNames, rankSuffix, selectedCount, type GroupNames } from "./naming";
import { price, type ItemPricing } from "./pricing";
import { itemProcedures, slotCheck, type Affinities, type Slot, type ItemProcedures } from "./slots";

export { squarePrice } from "./pricing";

type Apply = (pick: p.Target,amount: p.Numeric) => p.Effects;
type CustomItem<C extends string = string> = Parameters<typeof customMagicItem<C>>[0]["identity"] & ItemPricing & BonusEditor & {
  checkSlot: string; affinity: Affinities; appearance?: ItemAppearance<C>;
  nameEffects?: (choices: readonly p.Selection[]) => p.Effects;
  apply?: Apply; bonus?: p.Bonus;
} & (
  | { target: "ability"; naming: GroupNames }
  | { target: "skill" }
  | { target: "custom"; affinityGroup: string; apply: Apply }
);

function limits(spec: CustomItem,fields: p.Selection[]) {
  const value = p.state.index;
  if (spec.target !== "ability") {
    if (!integerInRange(spec.min, 1) || !integerInRange(spec.max, spec.min))
      throw Error("Invalid bonus limits");
    return [p.when(p.lt(value,spec.min),[p.set(value,spec.min)]),p.when(p.gt(value,spec.max),[p.set(value,spec.max)])];
  }
  if (!spec.choices.includes(spec.initial) || spec.choices.some(n => !integerInRange(n, 1)))
    throw Error("Invalid ability bonus menu");
  const edits = [p.when(p.absent(value),[p.set(value,spec.initial)])];
  if (spec.ranks) {
    const id = abilityId(spec.ranks.attribute);
    edits.push(p.when(p.present(selectedCount(fields,"IsAttr",id)),
      [p.assignTag(p.self,"CalcAttr",id)],[p.removeTag(p.self,"CalcAttr",id)]));
  }
  return edits;
}

// Keep omitted options absent. An explicitly missing replacement is a build error.
function pick<T extends object, K extends keyof T>(spec: T, ...keys: K[]): Pick<T, K> {
  return Object.fromEntries(keys.filter(k => Object.hasOwn(spec, k)).map(k => [k, spec[k]])) as Pick<T, K>;
}

function entries<T>(values: Record<string, T>, label: string) {
  if (typeof values !== "object" || !values || Array.isArray(values)) throw Error(label + " — Expected a dictionary");
  return Object.entries(values);
}

function validate(spec: CustomItem) {
  const common = {
    ...identityShape, target: "string", pricing: "value", caster: "value", form: "value", layout: "value?",
    required: "string", count: "value?", checkSlot: "string", affinity: "value", appearance: "value?",
    nameEffects: "value?", apply: "value?", bonus: "string?",
  } as const;
  if (spec.target === "ability") {
    checkShape(spec, { ...common, initial: "value", choices: "array", initialPick: "string?", ranks: "value?",
      naming: "value" }, spec.name);
    if (spec.ranks !== undefined)
      checkShape(spec.ranks, { attribute: "string", every: "value", count: "value", amount: "value" }, spec.name + " ranks");
    checkShape(spec.naming, { adjectives: "value", groups: "value" }, spec.name + " naming");
    for (const [key, text] of entries(spec.naming.adjectives, spec.name + " adjectives")) {
      if (typeof text !== "string") throw Error(spec.name + " — Expected text for " + key);
    }
    for (const [key, names] of entries(spec.naming.groups, spec.name + " groups"))
      checkShape(names, { pair: "string", trio: "string" }, spec.name + " group " + key);
  } else if (spec.target === "skill") {
    checkShape(spec, { ...common, min: "value", max: "value" }, spec.name);
  } else {
    checkShape(spec, { ...common, min: "value", max: "value", label: "string", controlPrefix: "string?",
      component: "string", affinityGroup: "string", apply: "value" }, spec.name);
  }
  checkShape(spec.pricing, { base: "value", extra: "value", offSlot: "value", formula: "value?" }, spec.name + " pricing");
  checkShape(spec.caster, { multiplier: "value", divisor: "value?", extra: "value" }, spec.name + " caster level");
  checkShape(spec.affinity, { preferred: "value", universalSlots: "array?", unrestricted: "array?" }, spec.name + " affinity");
  for (const [key, slots] of entries(spec.affinity.preferred, spec.name + " preferred slots"))
    if (!Array.isArray(slots)) throw Error(spec.name + " — Expected a list of slots for " + key);
  if (spec.layout !== undefined && typeof spec.layout !== "function") throw Error(spec.name + " — Expected a layout function");
}

function prepare(spec: CustomItem,slots: readonly Slot[]) {
  validate(spec);
  const group = spec.target === "custom" ? spec.affinityGroup : spec.target === "ability" ? "AttribCat" : "ClassSkill";
  const list = selectionList(spec.target === "custom"
    ? pick(spec, "target", "count", "label", "component", "controlPrefix")
    : spec.target === "ability" ? pick(spec, "target", "count", "initialPick") : pick(spec, "target", "count"));
  return { spec,list,check: slotCheck(spec.checkSlot,group,spec.affinity,slots) };
}

function configure({ spec,list,check }: ReturnType<typeof prepare>,shared: ReturnType<typeof itemProcedures>): CatalogRecord {
  const { fields } = list;
  const { ranks,editor,validations } = bonusEditor(spec,list,shared.warning.invoke());
  const kind = spec.bonus ?? (spec.target === "ability" ? "enhancement" : "competence");
  const apply: Apply = spec.apply ?? ((target,n) => [p.bonus(kind,target,n)]);
  const { index: value,name,shortName } = p.state;
  const identity = pick(spec, ...identityKeys);
  return customMagicItem({
    identity,editor,...(spec.appearance !== undefined && { appearance: spec.appearance }),
    programs: [
      p.on("display",[
        shared.name.invoke(),...(spec.nameEffects?.(fields) ?? (spec.target === "ability" ? groupedNames(fields,spec.naming) : listNames(fields))),
        p.append(name,p.format(" +",value)),p.set(shortName,name),
        ...(ranks ? rankSuffix(ranks) : []),
      ],{ index: 3 }),
      p.on("level",[
        p.allowEdits,...limits(spec,fields),
        whileEquipped([
          ...fields.map(f => p.when(p.present(f.selected),apply(f.chosen,value))),
          ...(ranks ? [ranks.forEachSelected(f => [grantSkillRanks(f.chosen,ranks.amount)])] : []),
        ]),
        ...price(spec,fields,check),
      ],{ index: 2 }),
      bindItemSlot(),
      p.on("prepare",[shared.weight.invoke()]),
      ...validations,
    ],
  });
}


export function bonusItems<C extends string = "Wondrous">(spec: {
  name: string; author: string; procedures: ItemProcedures; warning?: (positions: string,plural: boolean) => string;
  slots: readonly Slot[]; items: readonly CustomItem<C>[];
}) {
  checkShape(spec, { name: "string", author: "string", procedures: "value", warning: "value?",
    slots: "array", items: "array" }, "Bonus items");
  checkShape(spec.procedures, { warning: "string", name: "string", weight: "string" }, "Item procedures");
  for (const slot of spec.slots) {
    checkShape(slot, { slot: "string", noun: "string", weight: "value?" }, "Item slot");
    if (slot.weight !== undefined && (!Number.isFinite(slot.weight) || slot.weight < 0)) throw Error("Invalid slot weight");
  }
  if (!spec.items.length) throw Error("Empty catalog");
  if (!spec.slots.length || new Set(spec.slots.map(s => s.slot)).size !== spec.slots.length)
    throw Error("Expected distinct item slots");
  const items = spec.items.map(item => prepare(item,spec.slots));
  const count = Math.max(...items.map(item => item.list.fields.length));
  const shared = itemProcedures(spec.procedures,spec.slots,count,spec.warning);
  const file = catalog({
    name: spec.name,author: spec.author,
    records: items.map(item => configure(item,shared)),
    procedures: [
      shared.warning.definition,...items.map(({check}) => sharedProcedure(check.definition,"slot rules")),
      shared.name.definition,shared.weight.definition,
    ],
  });
  // The incrementer's bounds live in scripts, outside the editor XML.
  const purchaseRanges = spec.items.flatMap(item => item.target === "ability" ? [] :
    [{ id: item.id, min: item.min, max: item.max }]);
  return { ...file, purchaseRanges };
}
