import { scheduled,type Program } from "../compiler/program";
import type { Bootstrap, Thing } from "../compiler/document";
import type { PoolPlan } from "./pool-plan";
import { absent,attached,eq,format,local,ne,numberField,present,textField } from "../compiler/expressions";
import { allowEdits,declare,set,stopIf,when } from "../compiler/effects";
import { indexed,left,length,mid,position,range,same } from "../compiler/collections";

// Classic needs the old pick IDs to restore their saved fields.
export function transfer(plan: PoolPlan) {
  const things: Thing[] = [], children: Bootstrap[] = [], scripts: Program[] = [];
  if (plan.transferLegacy) {
    const { prefix, pools, size, n, choices, state } = plan;
    const first = pools[0]!.id;
    const controller = plan.poolView === "effects" ? prefix + "Edit" : first;
    function oldPick(id: string, name: string, max: number) {
      things.push(["thing", { id, name, compset: "InPlay" },
        ["fieldval", { field: "pMinimum", value: 0 }],
        ["fieldval", { field: "pMaximum", value: max }],
        ["fieldval", { field: "pAdjust", value: 0 }]]);
      children.push(["bootstrap", { thing: id }]);
    }
    if (controller !== first) oldPick(controller, "Edit effects", 1);
    for (const p of pools) oldPick(p.id, p.label, n);
    let width = size;
    while (width * 2 === n * 3 || plan.cases.some(c => c.input.length === width * 2)) width++;
    const old = local("old","string"),counts = local("counts","string"),idx = local("idx");
    const saved = state.layout.backing,duration = textField("pDuration");
    const choice = textField("pSource",attached(first));
    scripts.push(scheduled("PreLevel",9899,[
      declare(old),declare(counts),declare(idx),stopIf(present(length(saved))),
      set(old,textField("pDuration",attached(controller))),when(absent(length(old)),[set(old,duration)]),
      stopIf(ne(length(old),2*width)),
      range(idx,0,size-1,[
        stopIf(eq(position("RAP",indexed(old,size).at(idx)),-1)),
        stopIf(eq(position("0123456789",indexed(old,size,1,width).at(idx)),-1)),
      ]),
      ...pools.map(p => set(counts,format(counts,numberField("pAdjust",attached(p.id))))),
      stopIf(ne(length(counts),pools.length)),allowEdits,
      ...choices.map((input,i) => when(same(choice,input),[set(numberField("abUserVal"),i+1)])),
      set(saved,format(state.layout.version,counts,left(old,size),mid(old,width,size))),
      when(same(duration,old),[set(duration,"")]),
    ],7));
  }
  return { things, children, scripts };
}
