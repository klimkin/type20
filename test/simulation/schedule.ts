import type { Element } from "../../tools/xml";
import { script } from "./script";

// Keep the oracle independent of the compiler's stage table.
const phases = ["First", "PreLevel", "PostLevel", "PreAttr", "Attributes", "PostAttr", "Final", "Render"];

export function timing(event: Element) {
  const name = event.attr("phase");
  const phase = phases.indexOf(name);
  const priority = Number(event.attributes.priority ?? 0);
  if (phase < 0 || !Number.isSafeInteger(priority) || event.all("before").length || event.all("after").length)
    throw Error("Unsupported simulation schedule for " + name + "/" + priority);
  return { phase, priority, label: (name === "PreLevel" ? "Pre-levels" : name) + "/" + priority };
}

type Time = ReturnType<typeof timing>;
export const chronological = (a: Time, b: Time) => a.phase - b.phase || a.priority - b.priority;

export function schedule(things: Element[]) {
  return things.flatMap((thing, index) => thing.all("eval").map(event => {
    const time = timing(event);
    return { index, ...time, evaluate: script(event.text, time.label) };
  })).sort(chronological);
}
