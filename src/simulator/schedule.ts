import type { ScriptRecord as Element } from "./catalog";
import { declaredTags } from "./tags";
import type { Fields, Options } from "./expressions";
import { script } from "./script";
import { titlePlan } from "./titles";

// Keep the oracle independent of the compiler's stage table.
const phases = ["First", "PreLevel", "Level", "PostLevel", "PreAttr", "Attr", "PostAttr", "Final", "Validation", "Render"];

export function point(name: string, priority: number) {
  const phase = phases.indexOf(name);
  if (phase < 0 || !Number.isSafeInteger(priority))
    throw Error("Unsupported simulation schedule for " + name + "/" + priority);
  return { phase, priority, label: (name === "PreLevel" ? "Pre-levels" : name) + "/" + priority };
}

export function timing(event: Element) {
  const name = event.attr("phase");
  if (event.all("before").length || event.all("after").length)
    throw Error("Unsupported simulation schedule for " + name + "/" + event.attributes.priority);
  return point(name, Number(event.attributes.priority ?? 0));
}

type Time = ReturnType<typeof timing>;
export const chronological = (a: Time, b: Time) => a.phase - b.phase || a.priority - b.priority;

export type Evaluation = Time & { body: string };

export function evaluations(thing: Element): Evaluation[] {
  return thing.all("eval").map(event => ({ ...timing(event), body: event.text }));
}

export function program(events: Evaluation[], procedures: ReadonlyMap<string,string>,
  component: string | undefined, names: string[], index = 0, explain = false) {
  const titles = explain ? titlePlan([...events].sort(chronological), procedures) : undefined;
  return events.map(event => {
    const { body, ...time } = event;
    const run = script(body, time.label, procedures, titles?.get(event));
    const evaluate = (fields: Fields, options: Options = {}) => run(fields, {
      ...options, ...(component && { component }),
      knownTags: options.knownTags ? [...names, ...options.knownTags] : names,
    });
    return { index, ...time, evaluate, ...(titles?.usesFocus && { usesFocus: true }) };
  });
}

export function schedule(things: Element[], names = declaredTags(things)) {
  return things.flatMap((thing, index) => program(evaluations(thing), thing.procedures,
    thing.attributes.compset, names, index)).sort(chronological);
}
