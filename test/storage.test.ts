import { expect, test } from "bun:test";
import { companion, compile } from "type20/herolab";
import { add, adjustment, checks, counter, counterForm, gizmo, numberText, savedCounters, title } from "type20/pf1";
import { savedState } from "../src/compiler/saved-state";
import { parseXml } from "../tools/xml";
import { adjustments } from "./simulation/adjustments";
import { script } from "./simulation/script";
import { hero, type Fields } from "./simulation/expressions";
import owner from "../examples/advanced/owner-form";
import storage, { storageTrial } from "../diagnostics/storage";

test("the persistence probe cannot rewrite markers while disabled or loading", () => {
  const xml = compile(storage);
  expect(xml).toContain("doneif (state.isload <> 0)\ndoneif (field[pIsOn].value = 0)\ntrustme");
  expect(xml).toContain('field="pIsOn" value="0"');
  expect(xml).toContain("length(field[Notes].text)");
  const trial = (field: string, value: string) => compile(storageTrial({ [field]: value }));
  expect(trial("abText", "Test")).toContain('field[abText].text = "Test"');
  expect(() => trial("x]", "a")).toThrow(/Invalid/);
  expect(() => trial("abText", 'bad"')).toThrow("marker");
});

// docs/adjustment-storage.md: unreadable saved text must stop the rule.
test("corrupt labeled counters suppress every effect, including constant bonuses", () => {
  const { editor, count } = savedCounters("Camp", "Rations", "Water");
  const rule = adjustment({ id: "pWater", name: "Water", editor, effects: [
    title(numberText(count("Water"))), add(checks.will, 1),
  ] });
  const run = adjustments(compile(rule));
  for (const Notes of ["C123", "C1x3", "X123", "C12"]) {
    const h = hero(), fields = { pIsOn: 1, Notes, livename: "Water" };
    run(rule.id, fields, { hero: h });
    expect([fields.Notes, fields.livename, h.sheet.svWill ?? 0]).toEqual(
      Notes === "C123" ? [Notes, "3", 1] : [Notes, "Water", 0]);
  }
});

// Source: docs/adjustment-storage.md, damaged labeled counters display '?' instead of a saved amount.
test("labeled saved counters show an unknown value for every label when any saved text is damaged", () => {
  const { editor } = savedCounters("Camp", "Rations", "Water", "Oil");
  const document = parseXml(compile(adjustment({ id: "pCamp", name: "Supplies", editor })));
  const template = document.one("template");
  const labels = [0,1,2].map(i => script(
    template.one("portal", { id: "val" + i }).one("label").one("labeltext").text,
    "Label", document.procedures,
  ));
  const fields: Fields = { Notes: "C1123", output: "stale" };
  const read = () => labels.map(label => { label(fields); return fields.output; });
  expect(read()).toEqual(["1","2","3"]);
  for (const Notes of ["X1123", "C112", "C11234", "C1x23", "C11x3", "C112x", "Session notes"]) {
    fields.Notes = Notes;
    expect(read(), Notes).toEqual(["?","?","?"]);
    expect(fields.Notes).toBe(Notes);
  }
  fields.Notes = "C1987";
  expect(read()).toEqual(["9","8","7"]);
});

test("saved counters allocate distinct slots and reject foreign bindings", () => {
  const { editor, count } = savedCounters("Camp", "Rations", "Water");
  const rule = adjustment({ id: "pCamp", name: "Supplies", editor, effects: [title(numberText(count("Water")))] });
  const xml = compile(rule);
  const document = parseXml(xml),template = document.one("template");
  const procedures = document.procedures;
  const portal = (id: string) => template.one("portal", { id });
  const apply = adjustments(xml);
  const press = (fields: Fields, id: string) => {
    const action = portal(id).one("action");
    expect(action.attr("buttontext")).toBe(id.startsWith("inc") ? "+" : "-");
    script(action.one("trigger").text, "Trigger", procedures)(fields, { parent: fields });
    apply(rule.id, fields);
  };
  const labels = [0, 1].map(i => script(portal("val" + i).one("label").one("labeltext").text, "Label",procedures));
  expect([0, 1].map(i => portal("name" + i).one("label").attr("text"))).toEqual(["Rations", "Water"]);
  for (const [button, saved, rations, water] of [
    ["inc0", "C133", "3", "3"], ["dec0", "C113", "1", "3"],
    ["inc1", "C124", "2", "4"], ["dec1", "C122", "2", "2"],
  ] as const) {
    const fields: Fields = { pIsOn: 1, Notes: "C123" };
    press(fields, button);
    expect(fields.Notes).toBe(saved);
    expect(fields.livename).toBe(water);
    expect(labels.map(label => { label(fields); return fields.output; })).toEqual([rations, water]);
  }
  for (const Notes of ["", "Session notes", "X123", "C1x3", "C12", "C1234", "C199"]) {
    const fields: Fields = { pIsOn: 1, Notes };
    apply(rule.id, fields);
    expect(fields.Notes).toBe(Notes || "C100");
    press(fields, "inc1");
    expect(fields.Notes).toBe(Notes || "C101");
  }
  expect(xml).not.toContain("<bootstrap");
  expect(() => compile({ ...rule, editor: { ...editor } })).toThrow("Undeclared");
  expect(() => savedState(63)).toThrow("layout");
  expect(() => savedState(2).fields.counts.at(2)).toThrow("counter");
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
