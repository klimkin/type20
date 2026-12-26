import { cases as branch, declare, increase, set, when, type Effects } from "../compiler/effects";
import { eq, format, hero, local, multiply, sum, tagValue, type Field, type Numeric } from "../compiler/expressions";
import { mid, same } from "../compiler/collections";
import { sample, sampleNative } from "../compiler/sampling";
import type { Plan } from "./plan";

export function guard(tags: readonly string[]) {
  return tags.length ? eq(sum(...tags.map(tag => {
    const [group,id] = tag.split(".");
    return tagValue(hero,group!,id!);
  })),tags.length) : eq(1,1);
}

export function table(dest: Field<string>,text: string) {
  return text.match(/.{1,60}/g)!.map((part,i) => set(dest,i ? format(dest,part) : part));
}

// Rows need each outcome in draw order. A pool only needs its final counts.
// Both must use the same selector and consume exactly the same random picks.
export function selectCase({ cases }: Plan, select: (choice: Plan["cases"][number]) => Effects) {
  const input = local("buf","string"), matches = local("matches");
  const resolve = [set(matches,0), ...cases.map(c => {
    const choose = when(same(input,c.input),[...select(c), increase(matches,1)]);
    return c.tags.length ? when(guard(c.tags),[choose]) : choose;
  })];
  return { input, matches, declarations: [declare(input), declare(matches)], resolve };
}

export function visitDraw({ native,n,replacement,poolSize }: Plan, record: (i: Numeric) => Effects) {
  if (!native) return sample({ size: poolSize, count: n, replacement }, record);
  const { observe, predicates, ...query } = native;
  return sampleNative({ ...query, count: n, replacement }, (pick,index) => [
    ...(observe?.(pick,index) ?? []),
    ...(predicates.length ? [branch(predicates.map((test,i) => [test(pick),record(i)]),
      record(predicates.length))] : record(0)),
  ]);
}

export function drawPlan(plan: Plan) {
  const opts = local("opts","string"), modes = local("modes","string");
  const flags = local("flags","string"), out = local("outtext","string");
  const selection = selectCase(plan,c => [...table(opts,c.keys), ...table(modes,c.flags)]);
  const sampled = plan.mode === "sample";
  const declarations = [...selection.declarations, declare(opts), declare(modes),
    ...(sampled ? [declare(flags),declare(out)] : [])];
  const draw = sampled ? [
    set(out,""), set(flags,""),
    ...visitDraw(plan,index => [
      set(out,format(out,mid(opts,typeof index === "number" ? 2*index : multiply(2,index),2))),
      set(flags,format(flags,mid(modes,index,1))),
    ]),
  ] : [];
  return { ...selection, declarations, draw, result: sampled ? format(flags,out) : format(modes,opts) };
}
