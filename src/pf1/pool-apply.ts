import { modify } from "./macros";
import {
  absent, child, gt, local, multiply, ne, numberField, parens, present, textField,
} from "../compiler/expressions";
import { allowEdits, declare, decrease, increase, set, stopIf, when } from "../compiler/effects";
import { indexed, length, same } from "../compiler/collections";
import { expiry } from "./pool-expiry";
import type { PoolPlan } from "./pool-plan";

export function apply(plan: PoolPlan) {
  const { state,size,consumables,ongoing,endWhen } = plan;
  const bonus = local("bonus"),amount = local("amount"),flags = local("flags","string");
  const request = numberField("pMode"),grants = textField("abText");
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
  const expires = endWhen === "allConsumed" ? expiry(plan) : undefined;
  return [
    declare(bonus),declare(amount),declare(flags),
    when(present(request),[allowEdits,set(request,0)]),stopIf(absent(numberField("pIsOn"))),
    state.layout.header,state.counts.verify,
    ...(expires ? [state.status.verify,state.spent.verify,...expires.effects,when(absent(expires.ended),persistent)] : persistent),
    ...(size ? [stopIf(ne(length(grants),size)),set(flags,state.status.text)] : []),
    ...consumables.flatMap(write),
  ];
}
