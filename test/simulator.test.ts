import { armor, armorClassBonus, baseLandSpeed, set, shield } from "type20/pf1";
import { expect, test } from "bun:test";
import { add, adjustment, checks, luck } from "type20/pf1";
import { buildCatalog } from "type20/simulator/build";
import { createSimulator } from "type20/simulator";

// docs/timing-verification.md, checkModifiers. The +3 wins against Foretell's +2.
const gift = (id: string, amount: number) => adjustment({
  id, name: id, effects: [add(checks.saves, luck(amount))],
});
const rules = buildCatalog("trial", [gift("pLesser", 2), gift("pGreater", 3)]);

test("A2 explains both luck sources in either order and restores the smaller bonus", () => {
  const { evaluate } = createSimulator(JSON.parse(JSON.stringify(rules)));
  const character = { saves: { svWill: 0 }, scores: { aWIS: 10 } };
  const entries = [{ id: "pLesser" }, { id: "pGreater" }];
  for (const order of [entries, [...entries].reverse()]) {
    const will = evaluate({ character, entries: order }).totals.svWill!;
    expect(will.value).toBe(3);
    expect(will.sources).toMatchObject([
      { name: "pGreater", amount: 3, applied: 3 },
      { name: "pLesser", amount: 2, applied: 0, suppressedBy: "pGreater" },
    ]);
    expect(will.sources[1]!.reason).toContain("does not stack");
  }
  expect(evaluate({ character, entries: entries.slice(0, 1) }).totals.svWill!.value).toBe(2);
});

// Core Rulebook, Combat, Armor Class and Touch Attacks. A second armor
// bonus competes with the first. A shield stacks. Neither applies to touch.
test("armor and shield bonuses apply separately, and a form can set land speed", () => {
  const rule = adjustment({ id: "pGuard", name: "Guard", effects: [
    add(armorClassBonus, armor(2)), add(armorClassBonus, armor(5)), add(armorClassBonus, shield(2)),
    set(baseLandSpeed, 40),
  ] });
  const { totals } = createSimulator(buildCatalog("guard", rule)).evaluate({
    character: { scores: { aDEX: 10 }, speed: 30 }, entries: [{ id: rule.id }],
  });
  expect([totals.ac!.value, totals.touch!.value, totals.flatFooted!.value, totals.speed!.value]).toEqual([17,10,17,40]);
  // @ts-expect-error Armor only applies to AC.
  expect(() => add(checks.reflex, armor(1))).toThrow("armor bonus");
  // @ts-expect-error A shield cannot improve a save.
  expect(() => add(checks.will, shield(1))).toThrow("shield bonus");
});
