import { expr, read, local, eq, format, subtract, each, focus, gt, type Filter, type Numeric, type Target } from "./expressions";
import { concentrate, declare, forEachPick, increase, set, when, type Effects, type Query } from "./effects";
import { code, left, length, mid, range, right } from "./collections";

export type Sampling = { size: number; count: number; replacement: boolean };
export const indexBase = 48;
const random = (limit: Numeric) => expr<number>(s => `random(${read(limit,s)})`);

export function sampler({ size,count,replacement }: Sampling) {
  if (!Number.isSafeInteger(size) || size < 1 || !Number.isSafeInteger(count) || count < 1 ||
    (!replacement && count > size)) throw Error("Invalid sample count");
  if (!replacement && size+indexBase > 127) throw Error("Pool exceeds printable index range");
  const bag = local("poolstr","string"),position = local("rpos"),i = local("idx"),item = local("nitem");
  const declarations = (replacement ? [i,item] : [bag,position,i,item]).map(declare);
  const fill = replacement ? [] : [
    set(bag,""),range(i,0,size-1,[
      set(bag,format(bag,expr<string>(s => `chr(${indexBase}+${read(i,s)})`))),
    ]),
  ];
  const tail = expr<number>(s => `length(${read(bag,s)})-${read(position,s)}-1`);
  const pick = replacement ? [set(item,random(size))] : [
    set(position,random(length(bag))),
    set(item,subtract(code(mid(bag,position,1)),indexBase)),
    set(bag,format(left(bag,position),right(bag,tail))),
  ];
  const draw = (visit: (index: Numeric) => Effects) => range(i,1,count,[...pick,...visit(item)]);
  return { declarations,fill,draw };
}

export function sample(options: Sampling,visit: (index: Numeric) => Effects): Effects {
  const { declarations,fill,draw } = sampler(options);
  return [...declarations,...fill,draw(visit)];
}

// Reservoir sampling keeps the choice uniform without counting the eligible picks in advance.
export function samplePick(component: Query,visit: (pick: Target) => Effects,filter?: Filter): Effects {
  const seen = local("seen");
  return [
    declare(seen),set(seen,0),
    forEachPick(component,[increase(seen,1),when(eq(random(seen),0),[concentrate(each)])],filter),
    when(gt(seen,0),visit(focus)),
  ];
}
