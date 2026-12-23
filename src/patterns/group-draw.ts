import { local, eq, format, atLeast, lt, ne, textField } from "../compiler/expressions";
import { allowEdits, cases, declare, set, stopIf, when } from "../compiler/effects";
import { indexed, length, lookup, position, range, replaceCell, same } from "../compiler/collections";
import type { PoolPlan } from "./pool-plan";

export function groupDraw({ pools,n,size,state }: PoolPlan) {
  const buf = local("buf","string"),flags = local("flags","string"),uses = local("uses","string");
  const counts = local("counts","string"),cur = local("cur","string"),pair = local("pair","string");
  const index = local("idx"),amount = local("amount"),loc = local("loc"),slot = local("slot");
  const grants = textField("abText"),duration = textField("pDuration");
  const statuses = indexed(buf,n),keys = indexed(buf,n,2,n);
  const increment = (values: typeof counts,length: number,index: typeof loc) => [
    set(amount,state.codec.decode(indexed(values,length).at(index),1)),replaceCell(values,length,index,state.codec.encode(amount)),
  ];
  return [
    ...[buf,flags,uses,counts,index,cur,pair,amount,loc,slot].map(declare),
    set(buf,grants),set(grants,""),stopIf(ne(length(buf),3*n)),
    set(flags,state.status.initial),set(uses,state.spent.initial),set(counts,state.counts.initial),
    range(index,0,statuses.count-1,[
      set(cur,statuses.at(index)),stopIf(eq(position("RNAPX",cur),-1)),set(pair,keys.at(index)),set(loc,-1),
      ...lookup(pair,pools,p => p.key,p => [set(loc,p.index),set(slot,p.slot)]),
      stopIf(lt(loc,0)),...increment(counts,pools.length,loc),
      ...(size ? [when(atLeast(slot,0),[cases([
        [same(cur,"X"),increment(uses,size,slot)],
        [same(cur,"A"),[replaceCell(flags,size,slot,"A")]],
      ])])] : []),
    ]),
    allowEdits,when(same(duration,buf),[set(duration,"")]),
    set(state.layout.backing,state.create(counts,flags,uses)),
  ];
}
