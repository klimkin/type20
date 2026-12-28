import { type Identity, recordHeader } from "./validation";
import { checkHandle, inspect, type Choice as Menu } from "../adjustment/nodes";
import type { Choice } from "../adjustment";
import { describeInput, ruleLabel, withRuleContext } from "../compiler/identity";
import { type CatalogRecord, tag } from "../compiler/records";
import { present, self, stopIf, tagValue, type Selection } from "../program";
import { pickCriteria } from "./adjustment-entries";
import { effectShape, recordEffects, type RecordOptions } from "./record-effects";
import { state } from "./state";
import { collectMenuReads } from "../compiler/program";

type FeatMenus = readonly [] | readonly [Choice] | readonly [Choice, Choice];
export function feat(spec: Identity<"feat"> & RecordOptions & { inputs?: FeatMenus }): CatalogRecord<"Feat"> {
  const header = recordHeader("Feat", spec, { ...effectShape, inputs: "array?" });
  return withRuleContext(ruleLabel(spec.id, spec.name), () => {
    const choices = new Map<Menu, Selection>();
    const candidates: Record<string, string> = {};
    const sources = [];
    for (const input of inspect(spec.inputs ?? [])) {
      if (!input || input.kind !== "choice") throw Error("Feat inputs only accept choose(...) menus, received " + describeInput(input));
      const criteria = withRuleContext("inputs.from", () => pickCriteria(input.from));
      checkHandle(input);
      if (input.from.minion || input.from.gizmo) throw Error("Pick menus require the current hero");
      if (choices.has(input)) throw Error("Duplicate feat input");
      const slot = choices.size + 1;
      if (slot > 2) throw Error("Only two selections fit on a feat");
      choices.set(input, state.choice(slot));
      candidates["usrCandid" + slot] = criteria;
      sources.push(tag("ChooseSrc" + slot, "Hero"));
    }
    const { programs, tags, fields, grants, analysis } = recordEffects(spec, {
      guards: [stopIf(present(tagValue(self, "Helper", "FtDisable")))], choices,
    });
    if (choices.size && spec.programs) collectMenuReads(spec.programs, analysis.requiredMenus);
    return {
      ...header, fields: { ...fields, ...candidates }, grants, analysis,
      tags: [...(spec.toggle !== undefined || spec.uses ? [tag("Helper", "ShowSpec")] : []), ...tags, ...sources],
      programs,
    };
  });
}
