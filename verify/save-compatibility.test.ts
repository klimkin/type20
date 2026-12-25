import { expect, test } from "bun:test";
import { baseline, currentSnapshot, incompatibilities } from "../tools/save-compatibility";

test("generated records preserve the released selection slots and saved layouts", async () => {
  const previous = await Bun.file(baseline).json();
  expect(incompatibilities(previous, await currentSnapshot())).toEqual([]);
});
