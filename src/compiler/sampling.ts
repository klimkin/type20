import { integerInRange, checkShape, describeInput } from "./identity";
import { expr, read, local, eq, format, subtract, each, eachThing, focus, gt, lt, absent, type Filter, type Numeric, type Target } from "./expressions";
import { concentrate, declare, decrease, exitLoop, forEachThing, forEachPick, sequence, stop, increase, set, when, type Effects, type Query } from "./effects";
import { character, code, left, length, mid, position, range, right } from "./collections";

export type Sampling = { size: number; count: number; replacement: boolean };
const indexBase = 48;
const random = (limit: Numeric) => expr<number>(s => `random(${read(limit,s)})`);

// Indexes 48 through 126 are printable. The backslash must stay out
// of script literals, so emit that one character via Hero Lab's chr().
function initialPool(size: number) {
  const pool = Array.from({ length:size },(_,i) => String.fromCharCode(indexBase+i)).join("");
  const [before,after] = pool.split("\\");
  return after === undefined ? pool : format(before!,character(92),after);
}

function sampler({ size,count,replacement }: Sampling) {
  if (!integerInRange(size, 1)) throw Error("Invalid sample count: size, received " + describeInput(size));
  if (!integerInRange(count, 1) || (!replacement && count > size))
    throw Error("Invalid sample count: count, received " + describeInput(count) + " for size " + size);
  if (!replacement && size+indexBase > 127) {
    const current = local("ordinal");
    return {
      declarations: [declare(current)],fill: [],
      draw: (visit: (index: Numeric) => Effects) => sequence(orderedSample(size,count,false,
        body => range(current,0,size-1,body),() => visit(current))),
    };
  }
  const bag = local("poolstr","string"),position = local("rpos"),i = local("idx"),item = local("nitem");
  const declarations = (replacement ? [i,item] : [bag,position,i,item]).map(declare);
  const fill = replacement ? [] : [set(bag,initialPool(size))];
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
  checkShape(options, { size: "value", count: "value", replacement: "boolean" }, "Sample");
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

export type NativeQuery = { source: Query; from: "definitions" | "picks"; filter?: Filter };
type Visit = (target: Target,index: Numeric) => Effects;
export type NativeSample = NativeQuery & { count: number; replacement: boolean; insufficient?: Effects };

// Select the k-th remaining member by ordinal. Identical items on a hero are distinct picks.
function orderedSample(size: Numeric,count: number,replacement: boolean,
  scan: (body: Effects) => import("./effects").Effect,visit: (index: Numeric) => Effects) {
  const draw = local("drawidx"),remaining = local("remain"),skip = local("skipnum"),index = local("itemidx");
  const selected = local("selected","string"),token = local("token","string");
  const choose = [
    ...(replacement ? [] : [set(selected,format(selected,index,"|")),decrease(remaining,1)]),
    ...visit(draw),
  ];
  const eligible = [when(absent(skip),choose),decrease(skip,1)];
  return [
    ...[draw,remaining,skip,index].map(declare),set(remaining,size),
    ...(replacement ? [] : [declare(selected),declare(token),set(selected,"|")]),
    range(draw,0,count-1,[
      set(skip,random(remaining)),set(index,0),
      scan([
        ...(replacement ? eligible : [
          set(token,format("|",index,"|")),when(eq(position(selected,token),-1),eligible),
        ]),
        increase(index,1),
      ]),
    ]),
  ];
}

export function sampleNative(options: NativeSample,visit: Visit): Effects {
  checkShape(options, { source: "value", from: "string", filter: "value?", count: "value", replacement: "boolean",
    insufficient: "array?" }, "Native sample");
  const { count,replacement,source,from,filter,insufficient } = options;
  if (from !== "definitions" && from !== "picks") throw Error("Unknown sampling source: " + from);
  if (!integerInRange(count, 1)) throw Error("Invalid native sample count, received " + describeInput(count));
  const definitions = from === "definitions";
  const scan = (body: Effects) => (definitions ? forEachThing : forEachPick)(source,body,filter);
  const size = local("eligible");
  const required = replacement ? 1 : count;
  return [
    declare(size),set(size,0),scan([increase(size,1)]),
    when(lt(size,required),insufficient ?? [stop],orderedSample(size,count,replacement,scan,
      index => [...visit(definitions ? eachThing : each,index),exitLoop])),
  ];
}
