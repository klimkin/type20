import {
  program as p, purchaseEditor, purchaseSlot, selectionList, uniqueSelections, type PurchaseForm, type SelectionList,
} from "type20/pf1";
import { ordinal } from "./slots";

type RankPolicy = { attribute: string; every: number; count: number; amount: p.Numeric; mode?: "maximum" | "replace" };

function rankFields(policy: RankPolicy) {
  if (!Number.isSafeInteger(policy.every) || policy.every < 1) throw Error("Invalid rank interval");
  const list = selectionList({ target: "skill",count: policy.count,controlPrefix: "intSkill" });
  return {
    list,disabled: p.absent(p.tagValue(p.self,"CalcAttr",policy.attribute)),
    locked: list.fields.map((_,i) => p.lt(p.state.index,policy.every*(i+1))),
  };
}

// Preserve the original purchase forms' validation IDs and document order.
function validations(list: SelectionList,required: string,ranks?: ReturnType<typeof rankFields>) {
  const chooseSlot = p.required(purchaseSlot,"Choose item slot",2);
  const choices = uniqueSelections(list,list.ability ? 3 : 9);
  const pick = p.required(list.fields[0]!,required,list.ability ? 1 : 6);
  if (!list.ability) return [...choices.slice(1),chooseSlot,pick,...choices.slice(0,1)];
  return [
    chooseSlot,...choices,
    ...(ranks ? [
      ...ranks.list.fields.map((field,i) =>
        p.required(field,`Choose ${ordinal(i+1)} skill to add ranks to`,6+i,ranks.disabled,ranks.locked[i]!)),
      ...uniqueSelections(ranks.list,9),
    ] : []),pick,
  ];
}

export type BonusEditor = {
  form: PurchaseForm; layout?: (form: p.Form) => p.Form; required: string;
  count?: number;
} & (
  | { target: "ability"; initial: number; choices: readonly number[]; initialPick?: string; ranks?: RankPolicy }
  | { target: "skill"; min: number; max: number }
  | { target: "custom"; label: string; controlPrefix?: string; component: string; min: number; max: number }
);

export function bonusEditor(spec: BonusEditor,list: SelectionList,warning: p.Effect) {
  const ranks = spec.target === "ability" && spec.ranks ? rankFields(spec.ranks) : undefined;
  const form = purchaseEditor(spec.form,list,{
    warning,...(spec.target === "ability" && { choices: spec.choices }),...(ranks && { extra: ranks }),
  });
  return {
    skills: ranks?.list.fields ?? [],editor: spec.layout ? spec.layout(form) : form,
    validations: validations(list,spec.required,ranks),
  };
}
