import { test } from "bun:test";
import * as fc from "fast-check";

const seed = Number(Bun.env.FC_SEED ?? 20261223);
const numRuns = Number(Bun.env.FC_RUNS ?? 1000);
const path = Bun.env.FC_PATH ?? "";
if (!Number.isInteger(seed) || !Number.isSafeInteger(numRuns) || numRuns < 1)
  throw Error("Expected integer FC_SEED and positive integer FC_RUNS");

export function property<T>(name: string, inputs: fc.Arbitrary<T>, check: (input: T) => void) {
  test(name, () => {
    return fc.assert(fc.property(inputs,check),{ seed,numRuns,path });
  },Math.max(30000,numRuns*25));
}
