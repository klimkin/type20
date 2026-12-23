import { digit, mid, position } from "./collections";
import { sum, type Numeric, type Text } from "./expressions";

export function counterCodec(alphabet: string) {
  if (!/^0[1-9A-Z]+$/.test(alphabet) || new Set(alphabet).size !== alphabet.length)
    throw Error("Invalid counter alphabet");
  const decimal = alphabet === "0123456789";
  const max = alphabet.length-1;
  function encode(value: Numeric) {
    if (typeof value === "number" && (!Number.isInteger(value) || value < 0 || value > max))
      throw Error("Invalid saved value");
    return decimal ? value : mid(alphabet,value,1);
  }
  function decode(value: Text,delta = 0) {
    if (decimal) return digit(value,delta);
    const index = position(alphabet,value);
    return delta ? sum(index,delta) : index;
  }
  function segment(count = 1,initial = 0) {
    if (!Number.isSafeInteger(initial) || initial < 0 || initial > max) throw Error("Invalid initial counter");
    return { count,initial: alphabet.charAt(initial),alphabet,numeric: true } as const;
  }
  return { alphabet,max,encode,decode,segment };
}

export const decimal = counterCodec("0123456789");
export const base36 = counterCodec("0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ");
export type CounterCodec = ReturnType<typeof counterCodec>;
