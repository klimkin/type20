import { atLeast, absent, local, ne, parens, present, subtract } from "../compiler/expressions";
import { cases, declare, increase, set, when } from "../compiler/effects";
import { position } from "../compiler/collections";
import type { PoolPlan } from "./pool-plan";

// Expiry is derived from the saved counts on every evaluation. The adjustment stays on, and restoring
// a use brings the lasting effects back. A tracker without any uses has nothing to spend and never expires.
export function expiry({ state,consumables,policy }: PoolPlan) {
  const ended = local("ended"),issued = local("issued"),payable = local("payable");
  const flags = state.status.text;
  const idle = when(absent(payable),[when(present(issued),[set(ended,1)])]);
  return {
    ended,
    effects: [
      ...[ended,issued,payable].map(declare),
      ...consumables.flatMap(({ index,slot }) => {
        const count = parens(state.counts.at(index));
        return [
          increase(issued,count),
          when(atLeast(subtract(count,parens(state.spent.at(slot))),policy.cost),[increase(payable,1)]),
        ];
      }),
      // A use paid in advance keeps the effects until it is finished, also while paused.
      policy.prepaid ? cases([
        [ne(position(flags,"A"),-1),[set(ended,0)]],
        [ne(position(flags,"P"),-1),[set(ended,0)]],
        [absent(payable),[when(present(issued),[set(ended,1)])]],
      ]) : idle,
    ],
  };
}
