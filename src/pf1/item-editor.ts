import {
  absent, format, labelText, matchAll, set, state, without,
  type Control, type Effect, type Form, type Row, type Selection, type Test, type Visibility,
} from "../program";
import { ordinal } from "./item-policy";

export type PurchaseForm = {
  id: string; title: string; template: string; panel: string;
  defaultSlot: string; excludedSlots: readonly string[]; width?: number;
};
export type RankFields = { fields: Selection[]; disabled: Test; locked: Test[] };
export type PickList = {
  fields: Selection[]; layout?: "attributes" | "list"; prefix?: string; label: string; component: string; initial?: string;
  choices?: readonly number[]; ranks?: RankFields;
};

const caption = (id: string,label: string) => ({ id,text: "Select "+label+":",showInvalid: true });
function pickers(list: PickList,prefix: string): Control[] {
  return list.fields.map((bind,i) => {
    const n = i+1,suffix = i ? n : "";
    const ability = list.layout === "attributes";
    return {
      id: ability ? "chAbility"+suffix : prefix+n,kind: "picker",bind,component: list.component,
      caption: caption(ability ? "chAbi"+suffix+"Nam" : prefix+"Nam"+n,ordinal(n)+" "+list.label),
      ...(i === 0 && list.initial && { initial: list.initial }),
    };
  });
}

export function purchaseForm(spec: PurchaseForm,list: PickList,slot: Selection,warning: Effect): Form {
  const { choices,ranks } = list;
  const ability = list.layout === "attributes";
  const targets = pickers(list,list.prefix ?? list.label);
  const location: Control = {
    id: "chSlot",kind: "picker",bind: slot,component: "ItemSlot",initial: spec.defaultSlot,
    caption: caption("chSlotNam","item slot"),
    ...(spec.excludedSlots.length && { filter: matchAll(...spec.excludedSlots.map(id => without("thingid",id))) }),
  };
  const amount: Control = {
    id: "chBonus",bind: state.index,caption: { id: "chBonusNam",text: "Select bonus:",left: -20 },
    ...(choices ? { kind: "menu",choices: choices.map(value => ({ display: "+"+value,value })) } : { kind: "counter" }),
  };
  const skills = ranks ? pickers({ fields: ranks.fields,label: "skill",component: "BaseSkill" },"intSkill") : [];
  const name: Control = { id: "name",kind: "label",body: [set(labelText,format("Item name: ",state.name))] };
  const warn: Control = { id: "offslotWarn",kind: "label",warning: true,body: [warning] };
  const below = (ref: Control,offset: number,controls: Control[],width?: number): Row => ({
    controls,top: { relativeTo: ref.id,edge: "top",offset },left: { relativeTo: ref.id,edge: "left" },
    ...(width && { width }),
  });
  const visibility: Visibility[] = [
    { hide: [warn],when: absent(state.value()) },
    ...targets.slice(1).map((c,i) => ({ hide: [c],when: absent(list.fields[i]!.selected) })),
  ];
  if (ranks) visibility.push({ hide: skills,when: ranks.disabled },
    ...skills.map((c,i) => ({ hide: [c],when: ranks.locked[i]! })).reverse());
  return {
    ...spec,width: spec.width ?? 430,height: ranks ? 220 : 170,
    purchase: { template: "BuyGeneral",bootstrap: "gCustMagic" },
    order: [...(ability ? [location,...targets] : [...targets,location]),amount,...skills,name,warn],
    rows: [
      { controls: targets,width: ability ? 115 : 110,top: 50,left: 20,equalWidth: ability },
      below(targets[0]!,50,[location],110),
      { controls: [amount],width: choices ? 40 : 60,top: { relativeTo: location.id,edge: "top" },
        left: { relativeTo: location.id,edge: "right",offset: 60 } },
      ...(ranks ? [below(location,50,skills,110)] : []),
      below(skills[0] ?? location,30,[warn]),below(warn,25,[name]),
    ],
    visibility,
  };
}
