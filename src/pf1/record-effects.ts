import type { Action, Host, Step } from "../adjustment";
import type { Effects } from "../compiler/effects";
import { absent, numberField, type Numeric, type Target } from "../compiler/expressions";
import { stopIf } from "../compiler/effects";
import { batches } from "../compiler/program";
import { tag } from "../compiler/records";
import { Context } from "./adjustment-entries";
import { timing } from "./timing";

// The checkbox label, or true to show the record's own name.
export type Toggle = string | true;
type Bound = { ref: Host; target: Target };
type Spread = { target: Target; combine: (direct: Effects, passedOn: Effects) => Effects };
// Some native checks are not ready in every phase.
type Guards = Effects | ((phase: string) => Effects);
type Options = { guards: Guards; sourceLevel?: Numeric; host?: Bound; spread?: (action: Action) => Spread | undefined };

// Adjustment effects on a record that has its own activation and no input controls.
export function recordEffects(spec: { id: string; toggle?: Toggle; effects?: readonly Action[] }, { guards, sourceLevel, host, spread }: Options) {
  const { toggle, effects = [] } = spec;
  if (toggle !== undefined && !effects.length) throw Error("Toggle without effects: " + spec.id);
  if (toggle === "") throw Error("Empty toggle label: " + spec.id);
  const context = new Context([], spec.id);
  if (sourceLevel !== undefined) context.sourceLevel = sourceLevel;
  const scripts = new Map<Step, Effects[]>();
  function compile(action: Action, target = host?.target) {
    context.scripts = new Map();
    if (host && target) context.host = { ref: host.ref, target };
    context.action(action);
    return context.scripts;
  }
  for (const action of effects) {
    const direct = compile(action), other = spread?.(action);
    const passedOn = other && compile(action, other.target);
    for (const [step, blocks] of direct) {
      const block = other ? other.combine(blocks.flat(), passedOn!.get(step)!.flat()) : blocks.flat();
      scripts.set(step, [...scripts.get(step) ?? [], block]);
    }
  }
  const checks = (phase: string) => [
    ...(typeof guards === "function" ? guards(phase) : guards),
    ...(toggle !== undefined ? [stopIf(absent(numberField("abilActive")))] : []),
  ];
  return {
    fields: typeof toggle === "string" ? { actName: toggle } : {},
    tags: toggle !== undefined ? [tag("User", "Activation")] : [],
    programs: Array.from(scripts, ([step, blocks]) => batches(...timing[step], blocks, checks(timing[step][0]))).flat(),
  };
}
