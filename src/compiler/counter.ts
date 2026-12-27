import { checkShape, describeInput, integerInRange } from "./identity";
import { digit, mid, position } from "./collections";
import { sum, type Numeric, type Text } from "./expressions";

export type Counter = Readonly<{ kind: "counter"; min: number; max: number; initial: number }>;

// The adjustment and its activations can each have a counter. A direct
// build can supply either control without calling the DSL constructor.
export function checkCounter(input: Counter) {
  checkShape(input, { kind: "string", min: "value", max: "value", initial: "value" }, "Counter");
  if (input.kind !== "counter") throw Error("Expected a counter");
  for (const key of ["min", "max", "initial"] as const)
    if (!Number.isSafeInteger(input[key])) throw Error("Expected an integer counter " + key + ", received " + describeInput(input[key]));
  if (input.initial < input.min || input.initial > input.max) throw Error("Invalid counter range: min " + input.min + ", max " + input.max + ", initial " + input.initial);
  return input;
}

export function counterCodec(alphabet: string) {
  if (!/^0[1-9A-Z]+$/.test(alphabet) || new Set(alphabet).size !== alphabet.length)
    throw Error("Invalid counter alphabet, received " + describeInput(alphabet));
  const decimal = alphabet === "0123456789";
  const max = alphabet.length-1;
  function encode(value: Numeric) {
    if (typeof value === "number" && !integerInRange(value, 0, max))
      throw Error("Invalid saved value");
    return decimal ? value : mid(alphabet,value,1);
  }
  function decode(value: Text,delta = 0) {
    if (decimal) return digit(value,delta);
    const index = position(alphabet,value);
    return delta ? sum(index,delta) : index;
  }
  function segment(count = 1,initial = 0) {
    if (!integerInRange(initial, 0, max)) throw Error("Invalid initial counter");
    return { count,initial: alphabet.charAt(initial),alphabet,numeric: true } as const;
  }
  return { alphabet,max,encode,decode,segment };
}

export const decimal = counterCodec("0123456789");
export const base36 = counterCodec("0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ");
export type CounterCodec = ReturnType<typeof counterCodec>;
