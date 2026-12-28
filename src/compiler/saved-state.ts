import { allocate, digits } from "./packed";

export function savedState(count: number) {
  return allocate("C1",{ counts: digits(count) });
}
