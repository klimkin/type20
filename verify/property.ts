import { test } from "bun:test";
import * as fc from "fast-check";

const extended = Bun.env.FC_ROTATE === "1";
if (extended && Bun.env.FC_PATH && !Bun.env.FC_SEED)
  throw Error("Replaying a shrink path requires the original FC_SEED");
const seed = Number(Bun.env.FC_SEED ?? (extended ? Math.floor(Math.random() * 2 ** 31) : 20261223));
const numRuns = Number(Bun.env.FC_RUNS ?? 1000);
const path = Bun.env.FC_PATH ?? "";
if (!Number.isInteger(seed) || !Number.isSafeInteger(numRuns) || numRuns < 1)
  throw Error("Expected integer FC_SEED and positive integer FC_RUNS");
if (extended) console.log(`Property replay: FC_SEED=${seed} FC_RUNS=${numRuns}`);

export function property<T>(name: string, inputs: fc.Arbitrary<T>, check: (input: T) => void, msPerRun = 25) {
  test(name, () => {
    return fc.assert(fc.property(inputs,check),{ seed,numRuns,path });
  },Math.max(30000,numRuns*msPerRun));
}
