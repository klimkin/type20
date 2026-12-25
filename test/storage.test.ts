import { expect, test } from "bun:test";
import { companion, compile } from "type20/herolab";
import { adjustment, counter, counterForm, gizmo, numberText, savedCounters, title } from "type20/pf1";
import { savedState } from "../src/compiler/saved-state";
import owner from "../examples/advanced/owner-form";
import storage from "../diagnostics/storage";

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

test("saved counters allocate distinct slots and reject foreign bindings", () => {
  const { editor, count } = savedCounters("Camp", "Rations", "Water");
  const rule = adjustment({ id: "pCamp", name: "Supplies", editor, effects: [title(numberText(count("Water")))] });
  const xml = compile(rule);
  expect(xml).toContain('field[Notes].text = "C100"');
  expect(xml).toContain('compare(left(field[Notes].text,2),"C1")');
  expect(xml).toContain("asc(mid(field[Notes].text,3,1))");
  expect(xml.match(/<action /g)).toHaveLength(4);
  expect(xml).not.toContain("<bootstrap");
  expect(() => compile({ ...rule, editor: { ...editor } })).toThrow("Undeclared");
  expect(() => savedState(63)).toThrow("layout");
  expect(() => savedState(2).digit(2)).toThrow("counter");
  // @ts-expect-error The counter does not exist in this editor.
  count("Fuel");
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
