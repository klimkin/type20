import { cases as branch, declare, increase, set, when } from "../compiler/effects";
import { eq, expr, format, hero, local, read, sum, tagValue, type Field } from "../compiler/expressions";
import { mid, same } from "../compiler/collections";
import { sampler,sampleNative } from "../compiler/sampling";
import type { Plan } from "../compiler/plan";

export function guard(tags: readonly string[]) {
  return tags.length ? eq(sum(...tags.map(tag => {
    const [group,id] = tag.split(".");
    return tagValue(hero,group!,id!);
  })),tags.length) : eq(1,1);
}

function table(dest: Field<string>,text: string) {
  return text.match(/.{1,60}/g)!.map((part,i) => set(dest,i ? format(dest,part) : part));
}

export function drawPlan({ mode,cases,poolSize,n,replacement,native }: Plan) {
  const input = local("buf","string"),matches = local("matches");
  const opts = local("opts","string"),modes = local("modes","string");
  const flags = local("flags","string"),out = local("outtext","string");
  const sampling = !native && mode === "sample" ? sampler({ size: poolSize,count: n,replacement }) : undefined;
  const declarations = [
    declare(input),declare(opts),declare(modes),declare(matches),
    ...(sampling?.declarations ?? []),...(mode === "sample" ? [declare(flags),declare(out)] : []),
  ];
  const resolve = [set(matches,0),...cases.map(c => {
    const choose = when(same(input,c.input),[
      ...table(opts,c.keys),...table(modes,c.flags),increase(matches,1),
    ]);
    return c.tags.length ? when(guard(c.tags),[choose]) : choose;
  })];
  const record = (i: number) => [
    set(out,format(out,mid(opts,2*i,2))),set(flags,format(flags,mid(modes,i,1))),
  ];
  const draw = native ? [
    set(out,""),set(flags,""),
    ...sampleNative({ ...native,count: n,replacement },(pick,index) => [
      ...(native.observe?.(pick,index) ?? []),
      ...(native.predicates.length ? [branch(native.predicates.map((test,i) => [test(pick),record(i)]),record(native.predicates.length))] : record(0)),
    ]),
  ] : sampling ? [
    ...sampling.fill,set(out,""),set(flags,""),
    sampling.draw(index => [
      set(out,format(out,mid(opts,expr<number>(s => "2*"+read(index,s,41)),2))),
      set(flags,format(flags,mid(modes,index,1))),
    ]),
  ] : [];
  return { input,matches,declarations,resolve,draw,result: mode === "sample" ? format(flags,out) : format(modes,opts) };
}
