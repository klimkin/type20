import { adjustmentTag } from "./placement";
import { on } from "./timing";
import { compilePrograms, scheduled } from "../compiler/program";
import { structureFile, type DataEntry } from "../compiler/document";
import { poolPlan } from "./pool-plan";
import { poolScripts } from "./tracker-programs";
import type { Plan } from "../patterns/plan";
import { spellReference } from "./scripts";
import { instances } from "./instances";
import { ownerEntity } from "./owner-form";
import { poolForm } from "./pool-form";
import { transfer } from "./tracker-transfer";

export function poolStructure(plan: Plan) {
  return structureFile(plan.source.name, [ownerEntity(poolPlan(plan).prefix)]);
}

export function poolEntries(plan: Plan): DataEntry[] {
  const model = poolPlan(plan);
  const { n, consumables, entity, abilityId, source: { name } } = model;
  const reference = spellReference(plan);
  const { init, groupDraw, prepare, abilities, apply, display } = poolScripts(model);
  const legacy = transfer(model);
  const help = [
    model.poolView === "effects" ? model.tracking?.instructions ?? "Open the wrench to review the reading or edit effects." : `Edit the ${n} grants with the wrench.`,
    model.size && (model.policy.cost === 1 && !model.policy.prepaid ? "On In-Play activate for a roll, then uncheck to spend one." : model.instructions),
    model.policy.pause ? "Uncheck the adjustment to pause." : "Disabling clears active effects.",
    plan.endWhen === "allConsumed" ? "Effects end with the last use." : "Remove manually.",
    plan.source.help,
  ].filter(Boolean).join(" ");
  return [
    ["thing", { id: plan.id, name, compset: "InPlay", uniqueness: "useronce", description: help },
      ["fieldval", { field: "pSource", value: name }],
      ["fieldval", { field: "pIsOn", value: 1 }],
      ["fieldval", { field: "pMinimum", value: 0 }],
      ["fieldval", { field: "pMaximum", value: 1 }],
      ["fieldval", { field: "pAdjust", value: 0 }],
      ["tag", { group: "Helper", tag: "NoIncr" }],
      ["tag", { group: "Helper", tag: adjustmentTag(plan.placement) }],
      ...(adjustmentTag(plan.placement) === "AdjSpell" ? [["tag", { group: "OthAdjCat", tag: "Spell" }] as const] : []),
      ...(model.size ? instances(abilityId, consumables.map(p => ({ label: p.label, value: p.slot + 1 }))) : []),
      ...compilePrograms([
        ...legacy.scripts,scheduled("PreLevel",9900,init,1),scheduled("PreLevel",9901,groupDraw,2),
        scheduled("PreLevel",9902,prepare,3),scheduled("PreLevel",10001,apply,4),
        ...(reference.length ? [on({ phase: "PreLevel",priority: 11000 },reference,{ index: 5,leadingNewline: true })] : []),scheduled("Render",150000,display,6),
      ]),
      ["child", { entity }, ...legacy.children],
    ],
    ...abilities, ...legacy.things, ...poolForm(model),
  ];
}
