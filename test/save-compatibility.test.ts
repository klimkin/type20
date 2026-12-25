import { expect, test } from "bun:test";
import {
  add, adjustment, bonusOf, checks, choose, chooseDefinition, components, effectPools, hero, luck,
  savedCounters, skillBonus, spellAdjustment, type Control,
} from "type20/pf1";
import { incompatibilities, saveLayout } from "../tools/save-compatibility";

const root = { id: "pSlots", name: "Slots", effects: [add(checks.attack, 1)] };
const snapshot = (...inputs: Control[]) => saveLayout(adjustment({ ...root, inputs }));
const changes = (a: ReturnType<typeof saveLayout>, b: ReturnType<typeof saveLayout>) =>
  incompatibilities({ fixture: a }, { fixture: b }).join("\n");

test("an ID change or reordered selection cannot silently reuse a saved slot", () => {
  const skill = choose(hero.skills), weapon = choose(hero.weapons);
  expect(changes(snapshot(), saveLayout(adjustment({ ...root, id: "pOther" })))).toContain("pSlots");
  expect(changes(snapshot(weapon, skill), snapshot(skill, weapon))).toMatch(/menu 1.*YourWep.*Skill/);
  expect(changes(snapshot(skill), snapshot(chooseDefinition(components.skills)))).toContain("menu 1");
  expect(changes(snapshot(skill), snapshot(skill, weapon))).toBe("");
  expect(changes(snapshot(), saveLayout(adjustment({ ...root, name: "New label" })))).toBe("");
});

test("two identical skill menus preserve which one supplies the value", () => {
  const a = choose(hero.skills), b = choose(hero.skills);
  const effects = [add(skillBonus(b), bonusOf(skillBonus(a)))];
  const first = saveLayout(adjustment({ ...root, inputs: [a, b], effects }));
  const second = saveLayout(adjustment({ ...root, inputs: [b, a], effects }));
  expect(changes(first, second)).toContain("menu roles");
});

test("saved cells retain their meaning even when the storage length stays the same", () => {
  const counters = (...labels: string[]) =>
    saveLayout(adjustment({ ...root, editor: savedCounters("Ztest", ...labels).editor }));
  expect(changes(counters("Hit","Miss"), counters("Miss","Hit"))).toContain("counters");
  function pools(version: string, reverse = false) {
    const targets = [checks.will, checks.attack];
    if (reverse) targets.reverse();
    return saveLayout(spellAdjustment({
      id: root.id, source: { name: root.name }, endWhen: "manual",
      layout: effectPools("Ztest", { title: "Charges", instructions: "Spend", storage: { version } }),
      onAdd: targets.map(target => ({ target, effect: luck(1).consumable() })),
    }));
  }
  expect(changes(pools("P1"), pools("P2"))).toContain("storage");
  expect(changes(pools("P1"), pools("P1", true))).toContain("pools");
});
