import { allocate, digits } from "./packed";
import { read, Scope } from "./expressions";

export function savedState(count: number) {
  const layout = allocate("C1",{ counts: digits(count) });
  const { empty,version,fields: { counts } } = layout;
  const digit = (index: number) => read(counts.at(index),new Scope());
  const buttons = (index: number,max: number) => layout.buttons("counts",index,max,String(index));
  return { layout, count, empty, digit, buttons, version };
}
