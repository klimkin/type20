import {
  absent, child, eq, gt, le, local, multiply, ne, numberField, parens, present, textField,
} from "../compiler/expressions";
import { allowEdits, declare, decrease, increase, modify, set, stopIf, when } from "../compiler/effects";
import { code, indexed, length, position, range, same } from "../compiler/collections";
import type { PoolPlan } from "./pool-plan";

export function apply({ state,size,consumables,ongoing,endWhen,policy }: PoolPlan) {
  const bonus = local("bonus"),amount = local("amount"),flags = local("flags","string");
  const request = numberField("pMode"),grants = textField("abText");
  const idx = local("idx"),remain = local("remain");
  function write({ mod,picks,consumable,slot,index,apply }: PoolPlan["pools"][number]) {
    const stacks = consumable ? 1 : amount;
    const magnitude = consumable ? Math.abs(mod.delta) : multiply(amount,Math.abs(mod.delta));
    const changes = apply ? apply(mod,stacks) : picks.map(id => {
      if (mod.operation === "maximum") return modify("bonus",mod.field,child(id),bonus,true);
      const change = mod.delta < 0 ? decrease : increase;
      return change(numberField(mod.field,child(id)),magnitude);
    });
    const eligible = consumable ? same(indexed(flags,size).at(slot),"A") : gt(amount,0);
    return [
      ...(consumable ? [] : [set(amount,parens(state.counts.at(index)))]),
      when(eligible,[...(!apply && mod.operation === "maximum" ? [set(bonus,mod.delta)] : []),...changes]),
    ];
  }
  const persistent = ongoing.flatMap(write);
  const expires = endWhen === "allConsumed";
  return [
    declare(bonus),declare(amount),declare(flags),
    when(present(request),[allowEdits,set(request,0)]),stopIf(absent(numberField("pIsOn"))),
    state.layout.header,state.counts.verify,...(expires ? [] : persistent),
    stopIf(ne(length(grants),size)),set(flags,state.status.text),
    ...(expires ? [
      declare(idx),declare(remain),
      range(idx,0,size-1,[
        increase(remain,code(indexed(grants,size).at(idx))),
        decrease(remain,code(indexed(state.layout.backing,size,1,state.spent.start).at(idx))),
      ]),...(policy.prepaid ? [when(eq(position(flags,"A"),-1),[stopIf(le(remain,0))])] : [stopIf(le(remain,0))]),...persistent,
    ] : []),
    ...consumables.flatMap(write),
  ];
}
