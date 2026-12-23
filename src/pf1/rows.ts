import { adjustmentTag } from "./placement";
import type { Thing } from "../compiler/document";
import { compilePrograms,scheduled } from "../compiler/program";
import type { Plan } from "../patterns/plan";
import { scripts } from "./scripts";

export function rowEntries(d: Plan): Thing[] {
  const { n, layout, slots: rows } = d;
  const { init, reference, show, overview, transition, apply, label } = scripts(d);
  const name = d.source.name;
  const usage =
    "Check a READY row to apply it. Uncheck to spend it. ONGOING rows stay on while enabled.";
  const help = [
      `${n} rows. Counter 0 shows live rows, 1 includes history.`,
      usage,
      d.endWhen === "manual" ? "Remove manually." : "Ends when all one-use rows are spent.",
      d.source.help,
    ]
      .filter(Boolean)
      .join(" ");
  const child = (i: number): Thing => [
    "thing",{ id: layout.childPrefix+i,name: name+" slot "+i,compset: "InPlay",description: usage },
    ["fieldval",{ field: "pSource",value: name }],["fieldval",{ field: "pIsOn",value: 0 }],
    ["tag",{ group: "Helper",tag: "NoIncr" }],["tag",{ group: "Helper",tag: "AdjInfo" }],
    ...compilePrograms([scheduled("PreLevel",9900+i,transition(i),1),scheduled("PreLevel",10000+i,apply(i),2),
      scheduled("Render",99999989+i,label(i),3)]),
  ];
  return [[
    "thing",{ id: d.id,name,compset: "InPlay",uniqueness: "useronce",description: help },
    ["fieldval",{ field: "pSource",value: name }],["fieldval",{ field: "pDuration",value: "DRAW" }],
    ["fieldval",{ field: "pMinimum",value: 0 }],["fieldval",{ field: "pMaximum",value: 1 }],
    ["fieldval",{ field: "pIsOn",value: 1 }],["tag",{ group: "Helper",tag: adjustmentTag(d.placement) }],
    ["tag",{ group: "Helper",tag: "AdjNoPlus" }],["tag",{ group: "Helper",tag: "AdjInfo" }],
    ...rows.map(i => ["tag",{ group: "Custom",tag: layout.tagPrefix+i,name: name+" row "+i }] as const),
    ...rows.map(i => ["bootstrap",{ thing: layout.childPrefix+i },
      ["containerreq",{ phase: "First",priority: 99 },"hero#Custom."+layout.tagPrefix+i],
      ["autotag",{ group: "Helper",tag: adjustmentTag(d.placement) }]] as const),
    ...compilePrograms([scheduled("First",50,show,1),scheduled("PreLevel",9900,init,2),
      ...(reference.length ? [scheduled("PreLevel",11000,reference,3)] : []),
      scheduled("Render",99999989,overview,reference.length ? 4 : 3)]),
  ],...rows.map(child)];
}
