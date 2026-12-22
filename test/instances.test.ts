import { expect, test } from "bun:test";
import { compile } from "type20/herolab";
import { activations, add, adjustment, initiativeBonus } from "type20/pf1";
import probe from "../examples/instances";

test("one ability accepts independently gated parameterized bootstraps", () => {
  const xml = compile(probe);
  expect(xml.match(/<thing id="aT20Multi"/g)).toHaveLength(1);
  expect(xml.match(/<bootstrap thing="aT20Multi"/g)).toHaveLength(3);
  expect(xml.match(/fieldval:pIsOn <> 0/g)).toHaveLength(3);
  expect(xml).toContain("hero.child[Initiative].field[Bonus].value += field[abValue2].value");
  for (const n of [1, 2, 4]) {
    expect(xml).toContain(`<assignval field="abValue2" value="${n}"/>`);
    expect(xml).toContain(`<assignval field="actName" value="Initiative +${n}"/>`);
  }
});

test("instance parameters cannot escape their activation and must be distinct", () => {
  const child = activations({ id: "aThing", name: "Example", effects: n => [add(initiativeBonus, n)],
    instances: [1, 1].map(value => ({ value, label: "One" })) });
  const base = { id: "pDemo", name: "Demo" };
  expect(() => compile(adjustment({ ...base, grants: [child] }))).toThrow("distinct");
  expect(() => compile(adjustment({ ...base, effects: child.effects }))).toThrow("Unbound");
});
