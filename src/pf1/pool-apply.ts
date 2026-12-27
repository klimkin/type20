import { applyOutcome } from "./modifiers";
import {
  absent, gt, local, ne, numberField, parens, present, textField,
} from "./expressions";
import { allowEdits, declare, set, stopIf, when } from "../compiler/effects";
import { indexed, length, same } from "../compiler/collections";
import { expiry } from "./pool-expiry";
import type { PoolPlan } from "./pool-plan";

export function apply(plan: PoolPlan) {
  const { state,size,consumables,ongoing,endWhen } = plan;
  const amount = local("amount"),flags = local("flags","string");
  const request = numberField("pMode"),grants = textField("abText");
  function write(pool: PoolPlan["pools"][number]) {
    const { mod, consumable, slot, index } = pool;
    const changes = applyOutcome(pool, mod, consumable ? 1 : amount);
    const eligible = consumable ? same(indexed(flags,size).at(slot),"A") : gt(amount,0);
    return [
      ...(consumable ? [] : [set(amount,parens(state.counts.at(index)))]),
      when(eligible,changes),
    ];
  }
  const persistent = ongoing.flatMap(write);
  const expires = endWhen === "allConsumed" ? expiry(plan) : undefined;
  return [
    declare(amount),declare(flags),
    when(present(request),[allowEdits,set(request,0)]),stopIf(absent(numberField("pIsOn"))),
    ...state.layout.verify,
    ...(expires ? [...expires.effects,when(absent(expires.ended),persistent)] : persistent),
    ...(size ? [stopIf(ne(length(grants),size)),set(flags,state.status.text)] : []),
    ...consumables.flatMap(write),
  ];
}
