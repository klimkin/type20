import type { Element } from "../../tools/xml";
import { declaredTags } from "./tags";
import type { Fields, Options } from "./expressions";
import { script } from "./script";

// Keep the oracle independent of the compiler's stage table.
const phases = ["First", "PreLevel", "PostLevel", "PreAttr", "Attributes", "PostAttr", "Final", "Render"];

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

export function schedule(things: Element[], names = declaredTags(things), procedures?: ReadonlyMap<string, string>) {
  return things.flatMap((thing, index) => thing.all("eval").map(event => {
    const time = timing(event);
    const run = script(event.text, time.label, procedures);
    const evaluate = (fields: Fields, options: Options = {}) => run(fields, {
      ...options, ...(thing.attributes.compset && { component: thing.attributes.compset }),
      knownTags: options.knownTags ? [...names, ...options.knownTags] : names,
    });
    return { index, ...time, evaluate };
  })).sort(chronological);
}
