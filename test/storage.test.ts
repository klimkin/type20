import { expect, test } from "bun:test";
import { compile } from "type20/herolab";
import { adjustment } from "type20/pf1";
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
