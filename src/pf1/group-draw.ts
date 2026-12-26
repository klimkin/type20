import { local, lt, ne, textField } from "./expressions";
import { allowEdits, declare, set, stopIf } from "../compiler/effects";
import { indexed, length, lookup, range, replaceCell } from "../compiler/collections";
import type { PoolPlan } from "./pool-plan";

export function groupDraw({ pools,n,state }: PoolPlan) {
  const buf = local("buf","string"),counts = local("counts","string"),pair = local("pair","string");
  const index = local("idx"),amount = local("amount"),loc = local("loc");
  const grants = textField("abText"),keys = indexed(buf,n,2,n);
  return [
    ...[buf,counts,index,pair,amount,loc].map(declare),
    set(buf,grants),set(grants,""),stopIf(ne(length(buf),3*n)),
    set(counts,state.counts.initial),
    range(index,0,n-1,[
      set(pair,keys.at(index)),set(loc,-1),
      ...lookup(pair,pools,p => p.key,p => [set(loc,p.index)]),
      stopIf(lt(loc,0)),set(amount,state.codec.decode(indexed(counts,pools.length).at(loc),1)),
      replaceCell(counts,pools.length,loc,state.codec.encode(amount)),
    ]),
    allowEdits,set(state.layout.backing,state.create(counts,state.status.initial,state.spent.initial)),
  ];
}
