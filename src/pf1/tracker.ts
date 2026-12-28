import { trackerTags } from "./placement";
import { on } from "./timing";
import { compileProcedure, compilePrograms, scheduled } from "../compiler/program";
import type { DataEntry } from "../compiler/document";
import { poolPlan } from "./pool-plan";
import { poolScripts } from "./tracker-programs";
import type { PooledPlan } from "../patterns/plan";
import { spellReference } from "./scripts";
import { instances } from "./instances";
import { poolForm,poolControls } from "./pool-form";
import { counterGrid } from "./pool-grid";

export function poolEntries(plan: PooledPlan): DataEntry[] {
  const model = poolPlan(plan);
  const { consumables, entity, abilityId, source: { name } } = model;
  const reference = spellReference(plan);
  const { init, prepare, abilities, apply, display, procedures } = poolScripts(model);
  const controls = poolControls(model);
  const grid = model.tracking?.editor === "counters" ? counterGrid(model,controls) : undefined;
  const help = [
    model.tracking?.instructions ?? "Open the wrench to review or edit effects.",
    model.size && (model.policy.cost === 1 && !model.policy.prepaid ? "On In-Play activate for a roll, then uncheck to spend one." : model.instructions),
    model.policy.pause ? "Uncheck the adjustment to pause." : "Disabling clears active effects.",
    plan.endWhen === "allConsumed" ? "Effects end with the last use." : "Remove manually.",
    plan.source.help,
  ].filter(Boolean).join(" ");
  return [
    compileProcedure(model.validator),...procedures.map(compileProcedure),...controls.procedures,
    ["thing", { id: plan.id, name, compset: "InPlay", uniqueness: "useronce", description: help },
      ["fieldval", { field: "pSource", value: name }],
      ["fieldval", { field: "pIsOn", value: 1 }],
      // Older portfolios can still have the standard editor's toggle saved.
      // Keep its bounds even when the counters editor ignores the value.
      ["fieldval", { field: "pMinimum", value: 0 }],
      ["fieldval", { field: "pMaximum", value: 1 }],
      ["fieldval", { field: "pAdjust", value: 0 }],
      ["tag", { group: "Helper", tag: "NoIncr" }],
      ...trackerTags(plan.placement),
      ...(model.size ? instances(abilityId, consumables.map(p => ({ label: p.label, value: p.slot + 1 }))) : []),
      ...compilePrograms([
        ...(grid ? [scheduled("PreLevel",9899,grid.read,2)] : []),
        scheduled("PreLevel",9900,init,1),
        scheduled("PreLevel",9902,prepare,3),
        scheduled("PreLevel",10001,apply,4),
        ...(reference.length ? [on({ phase: "PreLevel",priority: 11000 },reference,{ index: 5,leadingNewline: true })] : []),
        // After Pathfinder computes trkMax, before it bounds trkUser at Render 1000.
        ...(grid ? [scheduled("Render",999,grid.publish,7)] : []),
        scheduled("Render",150000,display,6),
      ]),
      ["child", { entity }, ...grid?.children ?? []],
    ],
    ...abilities, ...grid?.entries ?? poolForm(model,controls),
  ];
}
