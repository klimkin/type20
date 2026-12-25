import { expect, test } from "bun:test";
import { analyzeAdjustment } from "../src/pf1/analysis";
import {
  add, adjustment, bonusOf, capAt, checks, floorAt, morale, multiply, pickOf, records, sequenceOf, set,
  skillBonus, type Action,
} from "type20/pf1";

// Enumerate this small domain rather than hoping random examples hit both
// directions. Columns are same field, typed, group, unrelated. A cell lists
// valid placements of the operation relative to the addition.
const cases = [
  ["add", ["any", "any", "any", "any"]],
  ["set", ["ordered", "before", "before", "any"]],
  ["multiply", ["ordered", "before", "before", "any"]],
  ["cap", ["any", "never", "never", "any"]],
  ["floor", ["any", "never", "never", "any"]],
  ["read", ["ordered", "before", "never", "any"]],
] as const;

for (const [name, member, group] of [
  ["Will", checks.will, checks.saves],
  ["Stealth", skillBonus(pickOf(records.stealth)), checks.skills],
] as const) {
  const operations = {
    add: add(member, 1), set: set(member, 2), multiply: multiply(member, 2),
    cap: capAt(member, 3), floor: floorAt(member, 3), read: add(checks.attack, bonusOf(member)),
  };
  const changes = [add(member, 4), add(member, morale(4)), add(group, 4), add(checks.reflex, 4)];
  const accepts = (...effects: Action[]) =>
    analyzeAdjustment(adjustment({ id: "pMatrix", name: "Matrix", effects })).analysis.conflicts.size === 0;
  for (const [operation, valid] of cases) {
    test(name + " " + operation + " ordering", () => {
      const op = operations[operation];
      for (const [i, change] of changes.entries()) {
        const policy = valid[i]!;
        for (const before of [true, false]) {
          const pair = before ? [op, change] : [change, op];
          const label = ["same field", "typed", "group", "unrelated"][i] + (before ? " before" : " after");
          expect(accepts(...pair), label).toBe(policy === "any");
          expect(accepts(sequenceOf(...pair)), "sequence " + label)
            .toBe(policy !== "never" && (before || policy !== "before"));
        }
      }
    });
  }
}
