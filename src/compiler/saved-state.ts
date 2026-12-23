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
  const { count } = counts;
  const init = renderEffects([layout.init]);
  const check = () => renderEffects([layout.header,counts.verify]);
  const digit = (index: number) => read(counts.at(index),new Scope());
  const buttons = (index: number,max: number) => layout.buttons("counts",index,max,String(index));
  return { count, empty, check, init, digit, buttons, version };
}
