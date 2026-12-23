import type { Portal } from "./document";

import { allocate, digits } from "./packed";
import { renderEffects } from "./effects";
import { read, Scope } from "./expressions";
import { state } from "./state";

export const storage = read(state.notes,new Scope());
export function savedState(count: number) {
  return counters(allocate("C1",{ counts: digits(count) }));
}
export function counters(layout: ReturnType<typeof allocate<{ counts: ReturnType<typeof digits> }>>) {
  const { empty,version,fields: { counts } } = layout;
  const { count,start } = counts;
  const init = renderEffects([layout.init]);
  const check = () => renderEffects([layout.header,counts.verify]);
  const digit = (index: number) => read(counts.at(index),new Scope());
  function change(index: number, delta: 1 | -1, max: number) {
    if (!Number.isInteger(max) || max < 1 || max > 9) throw Error("Invalid counter limit");
    return `var amount as number
${init}
${check()}
amount = ${digit(index)}
doneif (amount < 0)
doneif (amount > ${max})
doneif (amount = ${delta > 0 ? max : 0})
amount ${delta > 0 ? "+" : "-"}= 1
${storage} = left(${storage},${index + start}) & amount & right(${storage},${empty.length - index - start - 1})`;
  }
  function buttons(index: number, max: number): Portal[] {
    return ([-1, 1] as const).map(delta => [
      "portal", { id: (delta > 0 ? "inc" : "dec") + index, style: "actSmall" },
      ["action", { action: "trigger", buttontext: delta > 0 ? "+" : "-" }, ["trigger", {}, change(index, delta, max)]],
    ]);
  }
  return { count, empty, check, init, digit, buttons, version };
}
