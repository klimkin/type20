import { program as p } from "type20/core";
import {
  abilityId, type AbilityScore, purchaseEditor, purchaseSlot, selectionList, selectionOrdinal, uniqueSelections,
  type PurchaseForm, type SelectionList,
} from "type20/pf1";

type RankPolicy = { attribute: AbilityScore; every: number; count: number; amount: p.Numeric; mode?: "maximum" | "replace" };

export type RankFields = ReturnType<typeof rankFields>;
function rankFields(policy: RankPolicy) {
  if (!Number.isSafeInteger(policy.every) || policy.every < 1) throw Error("Invalid rank interval");
  const list = selectionList({ target: "skill",count: policy.count,sequential: false,controlPrefix: "intSkill" });
  const enabled = p.tagValue(p.self,"CalcAttr",abilityId(policy.attribute));
  const thresholds = list.fields.map((_,i) => policy.every*(i+1));
  return {
    list,disabled: p.absent(enabled),amount: policy.amount,mode: policy.mode,
    locked: thresholds.map(n => p.lt(p.state.index,n)),
    forEachSelected(apply: (skill: p.Selection) => p.Effects) {
      return p.when(p.present(enabled),list.fields.map((skill,i) =>
        p.when(p.atLeast(p.state.index,thresholds[i]!),[p.when(p.present(skill.selected),apply(skill))])));
    },
  };
}

function validations(list: SelectionList,required: string,ranks?: RankFields) {
  return [
    p.required(list.fields[0]!,required),
    p.required(purchaseSlot,"Choose item slot"),
    ...uniqueSelections(list),
    ...(ranks ? [
      ...ranks.list.fields.map((field,i) =>
        p.required(field,`Choose ${selectionOrdinal(i+1)} skill to add ranks to`,ranks.disabled,ranks.locked[i]!)),
      ...uniqueSelections(ranks.list,(_,later) => [ranks.disabled,ranks.locked[later]!]),
    ] : []),
  ];
}

export type BonusEditor = {
  form: PurchaseForm; layout?: (form: p.Form) => p.Form; required: string;
  count?: number;
} & (
  | { target: "ability"; initial: number; choices: readonly number[]; initialPick?: AbilityScore; ranks?: RankPolicy }
  | { target: "skill"; min: number; max: number }
  | { target: "custom"; label: string; controlPrefix?: string; component: string; min: number; max: number }
);

export function bonusEditor(spec: BonusEditor,list: SelectionList,warning: p.Effect) {
  const ranks = spec.target === "ability" && spec.ranks ? rankFields(spec.ranks) : undefined;
  const form = purchaseEditor(spec.form,list,{
    warning,...(spec.target === "ability" && { choices: spec.choices }),...(ranks && { extra: { list: ranks.list, disabled: ranks.disabled, locked: ranks.locked } }),
  });
  return {
    ranks,editor: spec.layout ? spec.layout(form) : form,
    validations: validations(list,spec.required,ranks),
  };
}
