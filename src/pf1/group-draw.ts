import { digit, indexed, mid, replaceCell } from "../compiler/collections";
import { base36, decimal } from "../compiler/counter";
import { declare, set } from "../compiler/effects";
import { local, multiply, sum, type Numeric, type Text } from "../compiler/expressions";
import { selectCase, table, visitDraw } from "../patterns/draw";
import type { PoolPlan } from "./pool-plan";

// Only the lookup table uses these indexes. The saved counts retain
// their own alphabet regardless of how many outcomes the draw has.
function slotTable(count: number) {
  const codec = count <= decimal.alphabet.length ? decimal : base36;
  if (count <= codec.alphabet.length) return {
    encode: (slot: number) => codec.alphabet[slot]!,
    read: (table: Text, index: Numeric) => codec.decode(mid(table,index,1)),
  };
  const width = String(count-1).length;
  return {
    encode: (slot: number) => String(slot).padStart(width,"0"),
    read: (table: Text, index: Numeric) => sum(...Array.from({ length: width }, (_, i) =>
      multiply(digit(mid(table,sum(multiply(index,width),i),1)),10 ** (width-i-1)))),
  };
}

// Resolve the target and modifier at build time. A fixed case needs no
// runtime grouping. A sample increments one cell per successful pick.
export function groupDraw(plan: PoolPlan) {
  const { pools, state, mode } = plan;
  const indexes = new Map(pools.map(p => [p.key, p.index]));
  const counts = local("counts","string"), options = local("opts","string");
  const slotIds = slotTable(pools.length);
  const selection = selectCase(plan, ({ keys }) => {
    const slots = Array.from({ length: plan.poolSize }, (_, i) => indexes.get(keys.slice(i*2,i*2+2))!);
    if (mode === "sample") return table(options,slots.map(slotIds.encode).join(""));
    const totals = pools.map(() => 0);
    for (const slot of slots) totals[slot]!++;
    return table(counts,totals.map(n => state.codec.alphabet[n]).join(""));
  });
  const slot = local("slot"), amount = local("amount");
  const draw = mode === "fixed" ? [] : [
    set(counts,state.counts.initial),
    ...visitDraw(plan, index => [
      set(slot,slotIds.read(options,index)),
      set(amount,state.codec.decode(indexed(counts,pools.length).at(slot),1)),
      replaceCell(counts,pools.length,slot,state.codec.encode(amount)),
    ]),
  ];
  return {
    ...selection, declarations: [...selection.declarations, declare(counts),
      ...(mode === "sample" ? [declare(options), declare(slot), declare(amount)] : [])],
    draw, result: state.create(counts,state.status.initial,state.spent.initial),
  };
}
