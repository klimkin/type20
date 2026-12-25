import { expect, test } from "bun:test";
import { compile } from "type20/herolab";
import { activations, add, adjustment, checks } from "type20/pf1";
import { hero } from "./simulation/expressions";
import { adjustments } from "./simulation/adjustments";
import { parseXml } from "../tools/xml";
import probe from "../diagnostics/instances";

test("one ability accepts independently gated parameterized bootstraps", () => {
  const xml = compile(probe);
  const doc = parseXml(xml);
  const ability = doc.one("thing", { compset: "Ability" });
  const actions = doc.one("thing", { id: probe.id }).all("bootstrap").map(boot => {
    expect(boot.attr("thing")).toBe(ability.attr("id"));
    expect(boot.one("containerreq").text).toBe("fieldval:pIsOn <> 0");
    const get = (field: string) => boot.one("assignval", { field }).attr("value");
    return { id: ability.attr("id"), fields: {
      actName: get("actName"), abValue2: Number(get("abValue2")), abilActive: 0,
    } };
  });
  expect(actions).toHaveLength(3);
  const apply = adjustments(xml);
  // Observed on a disposable hero in docs/adjustment-storage.md.
  for (const [label, expected] of [["+2", 2], ["+4", 6], ["+2", 4], ["+1", 5]] as const) {
    const action = actions.find(a => a.fields.actName === "Initiative " + label)!;
    action.fields.abilActive = 1 - action.fields.abilActive;
    for (const pIsOn of [0, 1]) {
      const h = hero();
      apply(probe.id, { pIsOn }, { hero: h }, actions);
      expect(h.sheet.Initiative ?? 0).toBe(pIsOn ? expected : 0);
    }
  }
});

test("instance parameters cannot escape their activation and must be distinct", () => {
  const child = activations({ id: "aThing", name: "Example", effects: n => [add(checks.initiative, n)],
    instances: [1, 1].map(value => ({ value, label: "One" })) });
  const base = { id: "pDemo", name: "Demo" };
  expect(() => compile(adjustment({ ...base, grants: [child] }))).toThrow("distinct");
  expect(() => compile(adjustment({ ...base, effects: child.effects }))).toThrow("Unbound");
});
