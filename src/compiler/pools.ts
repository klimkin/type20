import { structureFile, type DataEntry } from "./document";
import { poolPlan } from "./pool-plan";
import { poolScripts } from "./pool-scripts";
import type { Plan } from "./plan";
import { spellReference } from "./scripts";
import { instances } from "./instances";
import { ownerEntity } from "./owner-form";
import { poolForm } from "./pool-form";
import { transfer } from "./pool-transfer";

export function poolStructure(plan: Plan) {
  return structureFile(plan.source.name, [ownerEntity(poolPlan(plan).prefix)]);
}

export function poolEntries(plan: Plan): DataEntry[] {
  const model = poolPlan(plan);
  const { n, consumables, entity, abilityId, source: { name } } = model;
  const reference = spellReference(plan);
  const { init, groupDraw, prepare, ability, apply, display } = poolScripts(model);
  const legacy = transfer(model);
  const help = [
    model.poolView === "effects" ? model.tracking?.instructions ?? "Open the wrench to review the reading or edit effects." : `Edit the ${n} grants with the wrench.`,
    "On In-Play activate for a roll, then uncheck to spend one.",
    "Uncheck the adjustment to pause.",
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
      ["tag", { group: "Helper", tag: plan.helper }],
      ...(plan.helper === "AdjSpell" ? [["tag", { group: "OthAdjCat", tag: "Spell" }] as const] : []),
      ...instances(abilityId, consumables.map(p => ({ label: p.label, value: p.slot + 1 }))),
      ...legacy.scripts,
      ["eval", { phase: "PreLevel", priority: 9900, index: 1 }, init],
      ["eval", { phase: "PreLevel", priority: 9901, index: 2 }, groupDraw],
      ["eval", { phase: "PreLevel", priority: 9902, index: 3 }, prepare],
      ["eval", { phase: "PreLevel", priority: 10001, index: 4 }, apply],
      ...(reference ? [["eval", { phase: "PreLevel", priority: 11000, index: 5 }, reference] as const] : []),
      ["eval", { phase: "Render", priority: 150000, index: 6 }, display],
      ["child", { entity }, ...legacy.children],
    ],
    ability, ...legacy.things, ...poolForm(model),
  ];
}
