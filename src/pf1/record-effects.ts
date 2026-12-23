import type { Action } from "../adjustment";
import type { Effects } from "../compiler/effects";
import { absent, numberField } from "../compiler/expressions";
import { stopIf } from "../compiler/effects";
import { batches } from "../compiler/program";
import { tag } from "../compiler/records";
import { Context } from "./adjustment-entries";
import { timing } from "./timing";

// The checkbox label, or true to show the record's own name.
export type Toggle = string | true;

// Adjustment effects on a record that has its own activation and no input controls.
export function recordEffects(spec: { id: string; toggle?: Toggle; effects?: readonly Action[] }, { guards }: { guards: Effects }) {
  const { toggle, effects = [] } = spec;
  if (toggle !== undefined && !effects.length) throw Error("Toggle without effects: " + spec.id);
  if (toggle === "") throw Error("Empty toggle label: " + spec.id);
  const context = new Context([], spec.id);
  effects.forEach(action => context.action(action));
  const checks = [...guards, ...(toggle !== undefined ? [stopIf(absent(numberField("abilActive")))] : [])];
  return {
    fields: typeof toggle === "string" ? { actName: toggle } : {},
    tags: toggle !== undefined ? [tag("User", "Activation")] : [],
    programs: Array.from(context.scripts, ([step, blocks]) => batches(...timing[step], blocks, checks)).flat(),
  };
}
