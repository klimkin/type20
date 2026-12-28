import study from "../examples/advanced/field-study";
import { expect, test } from "bun:test";
import { companion, compile } from "type20/herolab";
import {
  adjustment, appendDescription, beastShape, counter, forEach, polyForm, raceActor, components, procedure, record, gizmo,
} from "type20/pf1";
import probe from "../diagnostics/poly-form";

test("the diagnostic uses a separate selectable entry for each native rank", () => {
  expect(companion(probe)).toBeUndefined();
  expect(probe.map(rule => rule.id)).toEqual(["pT20Poly1", "pT20Poly2", "pT20Poly3", "pT20Poly4"]);
});

test("a different native rule may supply its own procedures and scoped weapon filter", () => {
  const form = polyForm({
    source: record(components.adjustments, "pOther"), duration: "1 round",
    procedures: { abilities: procedure("TestAllow"), modifiers: procedure("TestBonus"), eligibility: procedure("TestMenu") },
  });
  const xml = compile(adjustment({
    id: "pAir", name: "Air", polyForm: form.polyForm,
    effects: [forEach(form.naturalAttacks.ofKind("slam"), a => [appendDescription(a.summary)])],
  }));
  expect(xml).toContain("state.thing[pOther]");
  expect(xml).toContain("call TestMenu");
  expect(xml).toContain("Helper.AllwFormAb & thingid.wSlam");
  expect(xml).not.toContain("BeaSh");
});

test("native forms own their controls and their collections cannot escape", () => {
  const form = beastShape(1);
  const base = { id: "pTest", name: "Test", polyForm: form.polyForm };
  expect(compile(adjustment(base))).toContain('entity="PolyForm"');
  for (const conflict of [{ gizmo: gizmo("Other") }, { profiles: [] }, { inputs: [counter()] }, { minion: raceActor("mPet").minion }]) {
    // @ts-expect-error The native editor owns these controls.
    expect(() => compile(adjustment({ ...base, ...conflict }))).toThrow("PolyForm owns");
  }
  const effects = [forEach(form.naturalAttacks, a => [appendDescription(a.summary)])];
  expect(() => compile(adjustment({ ...base, polyForm: beastShape(2).polyForm, effects }))).toThrow("Undeclared gizmo");
  expect(() => compile(adjustment({ ...base, id: "pBeasShap1" }))).toThrow("inherit itself");
  expect(() => compile(adjustment({ ...base, polyForm: { ...form.polyForm, source: record(components.adjustments, "injected!") } }))).toThrow("Invalid Hero Lab ID");
});

test("a non-polymorph adjustment inherits native tags before its guarded programs", () => {
  const xml = compile(study);
  expect(xml).toContain('field="pIsOn" value="1"');
  const before = xml.split("doneif (field[pIsOn]")[0]!;
  expect(before).toContain('state.thing[rmLeopard].tagids[HasType.?,","]');
  expect(before).toContain('field[livename].text = "Study " & tagnames[HasType.?,"/"]');
  expect(xml).toContain('doneif (field[pIsOn].value = 0)\nfield[livename].text &= " - " & state.thing[rmLeopard].field[name].text');
  expect(xml).not.toMatch(/PolyAllow|PolyForm|AdjPolymor/);
});
