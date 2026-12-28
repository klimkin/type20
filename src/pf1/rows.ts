import { adjustmentTag, trackerTags } from "./placement";
import type { DataEntry,Thing } from "../compiler/document";
import { procedure,type Effects } from "../compiler/effects";
import type { Numeric } from "./expressions";
import { callsProcedure,compileProcedure,compilePrograms,scheduled } from "../compiler/program";
import type { RowPlan } from "../patterns/plan";
import { scripts } from "./scripts";

export function rowEntries(d: RowPlan): DataEntry[] {
  const { n, layout, slots: rows } = d;
  const { init, reference, show, display, ...steps } = scripts(d);
  // The bootstraps and priorities identify individual rows. Each script
  // reads the same parent value at a different one-based slot.
  const procedures: DataEntry[] = [];
  function perRow(suffix: string,build: (slot: Numeric) => Effects) {
    if (n === 1) return build;
    const action = procedure(layout.childPrefix+suffix,{ rowIndex:"number" },({rowIndex}) => build(rowIndex));
    const body = compileProcedure(action.definition);
    if (callsProcedure(body[2])) return build;
    procedures.push(body);
    return (rowIndex: number) => [action.invoke({rowIndex})];
  }
  const transition = perRow("T",steps.transition),apply = perRow("A",steps.apply);
  const presentation = procedure(layout.childPrefix+"L",{ rowIndex:"number" },({rowIndex}) => display(rowIndex));
  procedures.push(compileProcedure(presentation.definition));
  const label = (rowIndex: number) => [presentation.invoke({rowIndex})];
  const name = d.source.name;
  const usage =
    "Check a READY row to apply it. Uncheck to spend it. ONGOING rows stay on while enabled.";
  const help = [
      `${n} ${n === 1 ? "row" : "rows"}. Counter 0 shows live rows, 1 includes history.`,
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
  return [...procedures,[
    "thing",{ id: d.id,name,compset: "InPlay",uniqueness: "useronce",description: help },
    ["fieldval",{ field: "pSource",value: name }],["fieldval",{ field: "pDuration",value: "DRAW" }],
    ["fieldval",{ field: "pMinimum",value: 0 }],["fieldval",{ field: "pMaximum",value: 1 }],
    ["fieldval",{ field: "pIsOn",value: 1 }],...trackerTags(d.placement),
    ["tag",{ group: "Helper",tag: "AdjNoPlus" }],["tag",{ group: "Helper",tag: "AdjInfo" }],
    ...rows.map(i => ["tag",{ group: "Custom",tag: layout.tagPrefix+i,name: name+" row "+i }] as const),
    ...rows.map(i => ["bootstrap",{ thing: layout.childPrefix+i },
      ["containerreq",{ phase: "First",priority: 99 },"hero#Custom."+layout.tagPrefix+i],
      ["autotag",{ group: "Helper",tag: adjustmentTag(d.placement) }]] as const),
    ...compilePrograms([scheduled("First",50,show,1),scheduled("PreLevel",9900,init,2),
      ...(reference.length ? [scheduled("PreLevel",11000,reference,3)] : []),
      scheduled("Render",99999989,label(0),reference.length ? 4 : 3)]),
  ],...rows.map(child)];
}
