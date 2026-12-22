import { expect, test } from "bun:test";
import { companion, compile } from "type20/herolab";
import { adjustment, counter, counterForm, gizmo } from "type20/pf1";
import owner from "../examples/owner-form";
import storage from "../examples/storage";

test("the persistence probe cannot rewrite markers while disabled or loading", () => {
  const xml = compile(storage);
  expect(xml).toContain("doneif (state.isload <> 0)\ndoneif (field[pIsOn].value = 0)\ntrustme");
  expect(xml).toContain('field="pIsOn" value="0"');
  expect(xml).toContain("length(field[Notes].text)");
  const trial = (field: string, value: string) => compile(adjustment({
    id: "pStorage", name: "Trial", storageTrial: { [field]: value },
  }));
  expect(trial("abText", "Test")).toContain('field[abText].text = "Test"');
  expect(() => trial("x]", "a")).toThrow("identifier");
  expect(() => trial("abText", 'bad"')).toThrow("marker");
});

test("a dynamic template binds the owner's actual counter without a storage thing", () => {
  const xml = compile(owner);
  expect(xml.match(/<thing /g)).toHaveLength(1);
  expect(xml).toContain('<templateref template="T20OwBody" dynamic="yes"/>');
  expect(xml).toContain('<incrementer field="pAdjust"/>');
  expect(xml).toContain("field[pAdjust].value = 2");
  expect(compile(companion(owner)!)).toContain('<entity id="T20OwEnt" form="T20OwForm"/>');
  expect(() => compile({ ...owner, gizmo: gizmo("Other") })).toThrow("Conflicting");
  expect(() => compile({ ...owner, editor: counterForm("New", "Wrong", counter()) })).toThrow("Undeclared");
});
