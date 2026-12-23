import { modify } from "./macros";
import {
  absent, atLeast, child, eq, gt, le, local, multiply, ne, numberField, parens, present, subtract, textField,
} from "../compiler/expressions";
import { allowEdits, declare, decrease, increase, set, stopIf, when } from "../compiler/effects";
import { indexed, length, position, range, same } from "../compiler/collections";
import type { PoolPlan } from "./pool-plan";

export function apply({ state,size,consumables,ongoing,endWhen,policy }: PoolPlan) {
  const bonus = local("bonus"),amount = local("amount"),flags = local("flags","string");
  const request = numberField("pMode"),grants = textField("abText");
  const idx = local("idx"),remain = local("remain");
  function write({ mod,picks,consumable,slot,index,apply }: PoolPlan["pools"][number]) {
    const stacks = consumable ? 1 : amount;
    const changes = mod.operation === "program" ? mod.run(stacks) : apply ? apply(mod,stacks) : picks.map(id => {
      if (mod.operation === "maximum") return modify("bonus",mod.field,child(id),bonus,true);
      const magnitude = consumable ? Math.abs(mod.delta) : multiply(amount,Math.abs(mod.delta));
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
    ...(size ? [stopIf(ne(length(grants),size)),set(flags,state.status.text)] : []),
    ...(expires ? [
      declare(idx),declare(remain),
      range(idx,0,size-1,policy.cost > 1 ? [
        set(amount,subtract(state.read(grants,idx),state.readSpent(state.layout.backing,idx))),
        when(atLeast(amount,policy.cost),[increase(remain,1)]),
      ] : [
        increase(remain,state.read(grants,idx)),
        decrease(remain,state.readSpent(state.layout.backing,idx)),
      ]),...(policy.prepaid ? [when(eq(position(flags,"A"),-1),[stopIf(le(remain,0))])] : [stopIf(le(remain,0))]),...persistent,
    ] : []),
    ...consumables.flatMap(write),
  ];
}
