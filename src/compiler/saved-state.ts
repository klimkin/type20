import { allocate, digits } from "./packed";
import { renderEffects } from "./effects";
import { read, Scope } from "./expressions";

export function savedState(count: number) {
  const layout = allocate("C1",{ counts: digits(count) });
  const { empty,version,fields: { counts } } = layout;
  const init = renderEffects([layout.init]);
  const check = () => renderEffects([layout.header,counts.verify]);
  const digit = (index: number) => read(counts.at(index),new Scope());
  const buttons = (index: number,max: number) => layout.buttons("counts",index,max,String(index));
  return { layout, count, empty, check, init, digit, buttons, version };
}
