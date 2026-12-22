import type { Bootstrap, Thing, ThingPart } from "./document";
import type { PoolPlan } from "./pool-plan";
import { storage } from "./saved-state";

// Opt-in intermediate build only. Recreate the old pick IDs long enough for
// Classic to restore their saved fields, then copy once into the owner.
export function transfer(plan: PoolPlan) {
  const things: Thing[] = [], children: Bootstrap[] = [], scripts: ThingPart[] = [];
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
    scripts.push(["eval", { phase: "PreLevel", priority: 9899, index: 7 }, `var old as string
var counts as string
var idx as number
doneif (length(${storage}) <> 0)
old = gizmo.child[${controller}].field[pDuration].text
if (length(old) = 0) then
  old = field[pDuration].text
endif
doneif (length(old) <> ${2 * width})
for idx = 0 to ${size-1}
  doneif (pos("RAP",mid(old,idx,1)) = -1)
  doneif (pos("0123456789",mid(old,${width}+idx,1)) = -1)
next
${pools.map(p => `counts = counts & gizmo.child[${p.id}].field[pAdjust].value`).join("\n")}
doneif (length(counts) <> ${pools.length})
trustme
${choices.map((input, i) => `if (compare(gizmo.child[${first}].field[pSource].text,"${input}") = 0) then
  field[abUserVal].value = ${i+1}
endif`).join("\n")}
${storage} = "${state.version}" & counts & left(old,${size}) & mid(old,${width},${size})
if (compare(field[pDuration].text,old) = 0) then
  field[pDuration].text = ""
endif`]);
  }
  return { things, children, scripts };
}
