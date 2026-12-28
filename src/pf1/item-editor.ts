import { integerInRange, checkObject, checkShape } from "../compiler/identity";
import {
  absent, distinct, format, labelText, matchAll, multiply, repeat, set, state, textField, without,
  type Control, type Effect, type Filter, type Form, type Row, type Test, type Visibility,
} from "../program";
import { magicItemPurchase, purchaseSlot } from "./items";
import { bodySlots } from "./catalog";
import { abilityId, type AbilityScore } from "./checks";

const purchaseSlots = { ...bodySlots, armor: "EqpArmor", rune: "EqpPFRun" };
type PurchaseSlot = keyof typeof purchaseSlots;
function slotId(slot: PurchaseSlot) {
  if (!Object.hasOwn(purchaseSlots,slot)) throw Error("Invalid purchase slot: " + slot);
  return "is" + purchaseSlots[slot];
}

export type PurchaseForm = {
  id: string; title: string; template: string; panel: string;
  defaultSlot: PurchaseSlot; excludedSlots: readonly PurchaseSlot[]; width?: number;
};
type SelectionSpec = {
  count?: number; sequential?: boolean; controlPrefix?: string; filter?: Filter;
} & ({ target: "ability"; initialPick?: AbilityScore }
  | { target: "skill"; initialPick?: string }
  | { target: "custom"; initialPick?: string; component: string; label: string });

const caption = (id: string,label: string) => ({ id,text: "Select "+label+":",showInvalid: true });

export function selectionOrdinal(index: number) {
  const label = ["1st", "2nd", "3rd"][index - 1];
  if (!label) throw Error("Expected a selection number from one to three");
  return label;
}

export function selectionList(spec: SelectionSpec) {
  const options = { target: "string", count: "value?", sequential: "boolean?", controlPrefix: "string?",
    filter: "value?", initialPick: "string?" } as const;
  if (spec?.target === "custom") checkShape(spec, { ...options, component: "string", label: "string" }, "Purchase selections");
  else checkShape(spec, options, "Purchase selections");
  if (!["ability", "skill", "custom"].includes(spec.target)) throw Error("Unknown selection target: " + spec.target);
  const count = spec.count ?? 3;
  if (!integerInRange(count, 1, 3)) throw Error("Expected one to three item picks");
  const ability = spec.target === "ability";
  const label = spec.target === "custom" ? spec.label : spec.target;
  const component = spec.target === "custom" ? spec.component : ability ? "BaseAttr" : "BaseSkill";
  const prefix = spec.controlPrefix ?? label;
  const picks = repeat(count,spec.target === "skill" ? state.skill : state.choice);
  // Classic keeps hidden choices in the portfolio. A progressive menu
  // contributes only while every earlier menu has a selection.
  const sequential = spec.sequential ?? true;
  const fields = sequential ? picks.map((pick,i) => ({
    ...pick,selected: multiply(...picks.slice(0,i+1).map(p => p.selected)),
  })) : picks;
  const controls = fields.map((bind,i): Control => {
    const n = i+1,suffix = i ? n : "";
    const attributeId = ability && !spec.controlPrefix;
    return {
      id: attributeId ? "chAbility"+suffix : prefix+n,kind: "picker",bind,component,
      caption: caption(attributeId ? "chAbi"+suffix+"Nam" : prefix+"Nam"+n,selectionOrdinal(n)+" "+label),
      ...(i === 0 && spec.initialPick && { initial: spec.target === "ability" ? abilityId(spec.initialPick) : spec.initialPick }),
      ...(spec.filter && { filter: spec.filter }),
    };
  });
  return { fields,controls,label,ability,sequential };
}

export type SelectionList = ReturnType<typeof selectionList>;

export function uniqueSelections(list: SelectionList,unless?: (first: number,second: number) => readonly Test[]) {
  checkObject(list, "Purchase selections");
  const { fields,label,ability,sequential } = list;
  return distinct(fields,pick => textField(ability ? "aAbbr" : "name",pick),
    (a,b) => `${selectionOrdinal(b+1)} ${label} should be different from ${selectionOrdinal(a+1)} one`,
    { sequential,...(unless && { unless }) });
}

export function purchaseEditor(spec: PurchaseForm, list: SelectionList, options: {
  choices?: readonly number[];
  extra?: { list: SelectionList; disabled: Test; locked: readonly Test[] };
  warning?: Effect;
} = {}): Form {
  checkShape(spec, { id: "string", title: "string", template: "string", panel: "string", defaultSlot: "string",
    excludedSlots: "array", width: "value?" }, "Purchase form");
  checkShape(options, { choices: "array?", extra: "value?", warning: "value?" }, "Purchase editor");
  const { choices,extra,warning } = options;
  if (extra !== undefined) checkShape(extra, { list: "value", disabled: "value", locked: "array" }, "Extra selections");
  checkObject(list, "Purchase selections");
  const { ability,controls: targets,fields } = list;
  const location: Control = {
    id: "chSlot",kind: "picker",bind: purchaseSlot,component: "ItemSlot",initial: slotId(spec.defaultSlot),
    caption: caption("chSlotNam","item slot"),
    ...(spec.excludedSlots.length && { filter: matchAll(...spec.excludedSlots.map(slot => without("thingid",slotId(slot)))) }),
  };
  const amount: Control = {
    id: "chBonus",bind: state.index,caption: { id: "chBonusNam",text: "Select bonus:",left: -20 },
    ...(choices ? { kind: "menu",choices: choices.map(value => ({ display: "+"+value,value })) } : { kind: "counter" }),
  };
  const skills = extra?.list.controls ?? [];
  if (extra && skills.length !== extra.locked.length) throw Error("Expected one lock per extra selection");
  const name: Control = { id: "name",kind: "label",body: [set(labelText,format("Item name: ",state.name))] };
  const warn: Control = { id: "offslotWarn",kind: "label",warning: true,body: warning ? [warning] : [] };
  const below = (ref: Control,offset: number,controls: Control[],width?: number): Row => ({
    controls,top: { relativeTo: ref.id,edge: "top",offset },left: { relativeTo: ref.id,edge: "left" },
    ...(width && { width }),
  });
  const visibility: Visibility[] = [
    ...(warning ? [{ hide: [warn],when: absent(state.value()) }] : []),
    ...(list.sequential ? targets.slice(1) : []).map((c,i) => ({ hide: [c],when: absent(fields[i]!.selected) })),
  ];
  if (extra) visibility.push({ hide: skills,when: extra.disabled },
    ...skills.map((c,i) => ({ hide: [c],when: extra.locked[i]! })).reverse());
  return {
    id: spec.id, title: spec.title, template: spec.template, panel: spec.panel,
    width: spec.width ?? 430,height: extra ? 220 : 170,purchase: magicItemPurchase(),
    order: [...(ability ? [location,...targets] : [...targets,location]),amount,...skills,name,...(warning ? [warn] : [])],
    rows: [
      { controls: targets,width: ability ? 115 : 110,top: 50,left: 20,equalWidth: ability },
      below(targets[0]!,50,[location],110),
      { controls: [amount],width: choices ? 40 : 60,top: { relativeTo: location.id,edge: "top" },
        left: { relativeTo: location.id,edge: "right",offset: 60 } },
      ...(extra ? [below(location,50,skills,110)] : []),
      ...(warning ? [below(skills[0] ?? location,30,[warn]),below(warn,25,[name])]
        : [below(skills[0] ?? location,30,[name])]),
    ],
    visibility,
  };
}
