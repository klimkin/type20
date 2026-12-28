import { describeInput, integerInRange } from "./identity";
import {
  expr, read, local, eq, compareText, format, type Field, type Numeric, type Text, type Local,
} from "./expressions";
import { declare, effect, increase, renderEffects, set, when, type Effects } from "./effects";

export const length = (text: Text) => expr<number>(s => `length(${read(text,s)})`);
export const position = (text: Text,part: Text) => expr<number>(s => `pos(${read(text,s)},${read(part,s)})`);
export const left = (text: Text,n: Numeric) => expr<string>(s => `left(${read(text,s)},${read(n,s)})`);
export const right = (text: Text,n: Numeric) => expr<string>(s => `right(${read(text,s)},${read(n,s)})`);
export const mid = (text: Text,at: Numeric,n: Numeric) =>
  expr<string>(s => `mid(${read(text,s)},${read(at,s)},${read(n,s)})`);
export const code = (value: Text) => expr<number>(s => `asc(${read(value,s)})`);
export const character = (value: Numeric) => expr<string>(s => `chr(${read(value,s)})`);
export const digit = (value: Text,delta = 0) => expr<number>(s => `asc(${read(value,s)}) - ${48-delta}`,30);
export const same = (a: Text,b: Text) => eq(compareText(a,b),0);

// Gather selected counters in slot order without decoding and encoding
// every character. Adjacent counters take one slice of the source field.
export function gather(source: Text,positions: readonly number[]) {
  const spans: { start: number; length: number }[] = [];
  for (const start of positions) {
    if (!integerInRange(start,0)) throw Error("Invalid counter position");
    const last = spans.at(-1);
    if (last && start === last.start+last.length) last.length++;
    else spans.push({start,length:1});
  }
  return spans.length ? format(...spans.map(s => mid(source,s.start,s.length))) : "";
}

export function range(index: Local<number>,first: number,last: number,body: Effects) {
  if (!Number.isSafeInteger(first) || !Number.isSafeInteger(last) || first > last) throw Error("Invalid loop bounds: first " + describeInput(first) + ", last " + describeInput(last));
  return effect(s => {
    const name = s.lookup(index,true);
    s.assigned(name);
    const {code,flag} = s.loop("range",() => renderEffects(body,s));
    const lines = code.replaceAll("\n","\n  ");
    if (flag) return [
      name+" = "+first, "while ("+flag+" = 0)", "  "+lines,
      "  if ("+name+" >= "+last+") then", "    "+flag+" = 1",
      "  elseif ("+flag+" = 0) then", "    "+name+" += 1", "  endif", "loop",
    ].join("\n");
    return `for ${name} = ${first} to ${last}\n  ${lines}\nnext`;
  });
}

export function indexed(source: Text,count: number,width = 1,start = 0) {
  if (!integerInRange(count, 1) || !integerInRange(width, 1) || !integerInRange(start, 0))
    throw Error("Invalid collection layout: count " + describeInput(count) + ", width " + describeInput(width) + ", start " + describeInput(start));
  function at(i: Numeric) {
    if (typeof i === "number") {
      if (!integerInRange(i, 0, count - 1)) throw Error("Index outside collection: index " + describeInput(i) + ", count " + count);
      return mid(source,start+i*width,width);
    }
    return mid(source,expr<number>(s => (start ? start+"+" : "")+read(i,s,41)+(width === 1 ? "" : "*"+width)),width);
  }
  function each(build: (entry: Text,index: Numeric) => Effects) {
    const index = local("idx");
    return [declare(index),range(index,0,count-1,build(at(index),index))];
  }
  function total(dest: Field<number>,amount: (entry: Text,index: Numeric) => Numeric) {
    return [set(dest,0),...each((entry,index) => [increase(dest,amount(entry,index))])];
  }
  return { at,each,total,count };
}

export function replaceCell(source: Field<string>,count: number,index: Numeric,value: Text | Numeric) {
  if (!integerInRange(count, 1) ||
      (typeof index === "number" && !integerInRange(index, 0, count - 1)))
    throw Error("Invalid cell: count " + describeInput(count) + ", index " + describeInput(index));
  const tail = typeof index === "number" ? count-1-index : expr<number>(s => (count-1)+"-"+read(index,s,31));
  return set(source,format(left(source,index),value,right(source,tail)));
}

export function groups<T>(entries: readonly T[],key: (entry: T) => string) {
  const buckets = new Map<string,T[]>();
  for (const entry of entries) {
    const id = key(entry);
    const bucket = buckets.get(id) ?? [];
    bucket.push(entry);
    buckets.set(id,bucket);
  }
  return [...buckets].map(([id,items]) => ({ id,items }));
}

export function lookup<T>(input: Text,entries: readonly T[],key: (entry: T) => string,
  match: (entry: T,index: number) => Effects) {
  const ids = entries.map(key);
  if (new Set(ids).size !== entries.length) throw Error("Duplicate lookup key");
  return entries.map((entry,index) => when(same(input,ids[index]!),match(entry,index)));
}
