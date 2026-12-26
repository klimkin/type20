import { digit, indexed, mid, replaceCell } from "../compiler/collections";
import { declare, set } from "../compiler/effects";
import { local, multiply, sum } from "../compiler/expressions";
import { selectCase, table, visitDraw } from "../patterns/draw";
import type { PoolPlan } from "./pool-plan";

// Resolve the target and modifier at build time. A fixed case needs no
// runtime grouping. A sample increments one cell per successful pick.
export function groupDraw(plan: PoolPlan) {
  const { pools, state, mode } = plan;
  const indexes = new Map(pools.map(p => [p.key, p.index]));
  const counts = local("counts","string"), options = local("opts","string");
  const width = String(pools.length - 1).length;
  const selection = selectCase(plan, ({ keys }) => {
    const slots = Array.from({ length: plan.poolSize }, (_, i) => indexes.get(keys.slice(i*2,i*2+2))!);
    if (mode === "sample") return table(options,slots.map(i => String(i).padStart(width,"0")).join(""));
    const totals = pools.map(() => 0);
    for (const slot of slots) totals[slot]!++;
    return table(counts,totals.map(n => state.codec.alphabet[n]).join(""));
  });
  const slot = local("slot"), amount = local("amount");
  const draw = mode === "fixed" ? [] : [
    set(counts,state.counts.initial),
    ...visitDraw(plan, index => {
      // Fixed-width decimal indexes avoid a second limit on the number
      // of distinct outcomes. The saved counters use their own codec.
      const digits = Array.from({ length: width }, (_, i) =>
        multiply(digit(mid(options,sum(multiply(index,width),i),1)),10 ** (width-i-1)));
      return [
        set(slot,sum(...digits)),
        set(amount,state.codec.decode(indexed(counts,pools.length).at(slot),1)),
        replaceCell(counts,pools.length,slot,state.codec.encode(amount)),
      ];
    }),
  ];
  return {
    ...selection, declarations: [...selection.declarations, declare(counts),
      ...(mode === "sample" ? [declare(options), declare(slot), declare(amount)] : [])],
    draw, result: state.create(counts,state.status.initial,state.spent.initial),
  };
}
