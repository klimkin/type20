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

function validations(list: SelectionList,required: string,ranks?: ReturnType<typeof rankFields>) {
  return [
    p.required(list.fields[0]!,required),
    p.required(purchaseSlot,"Choose item slot"),
    ...uniqueSelections(list),
    ...(ranks ? [
      ...ranks.list.fields.map((field,i) =>
        p.required(field,`Choose ${ordinal(i+1)} skill to add ranks to`,undefined,ranks.disabled,ranks.locked[i]!)),
      ...uniqueSelections(ranks.list),
    ] : []),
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
