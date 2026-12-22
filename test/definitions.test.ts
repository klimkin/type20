import { expect, test } from "bun:test";
import { compile } from "type20/herolab";
import {
  adjustment, appendDescription, definition, definitionValue, forEachBootstrap,
  hasBootstrap, idOf, join, nameOf, signed, tagIds, title, when, type Label,
} from "type20/pf1";
import probe from "../examples/native-race";

test("profile selectors read native races without granting the race or its powers", () => {
  const xml = compile(probe);
  expect(xml.match(/compset="SelectHelp"/g)).toHaveLength(5);
  expect(xml).not.toContain("<bootstrap");
  expect(xml).not.toContain("hero.child[");
  expect(xml).toContain("doneif (field[pChosen].ischosen = 0)");
  for (const id of ["rmDiTiger", "rmLeopard", "rmEagle", "rDragonne", "rmSharkLg"]) {
    expect(xml).toContain(`state.thing[${id}].field[rSpeed].value`);
    expect(xml).toContain(`state.thing[${id}].isbootstrap[raPounce]`);
    expect(xml).toContain(`foreach thing in BaseRace where "thingid.${id}"`);
  }
  expect(xml).not.toContain("foreach bootstrap in state.thing");
  expect(xml).toContain("foreach bootstrap in eachthing");
  expect(xml).toContain('eachthing.tagids[wMain.?,"/"]');
});

test("a non-race definition can supply a title, condition and child descriptions", () => {
  const weapon = definition("wBite", "BaseWep");
  const xml = compile(adjustment({
    id: "pTestRead", name: "Weapon lookup",
    effects: [
      title(join(nameOf(weapon), " ", tagIds(weapon, "wType"))),
      when(hasBootstrap(weapon, "xScent"), appendDescription(idOf(weapon))),
      forEachBootstrap(weapon, child => [appendDescription(nameOf(child))]),
    ],
  }));
  expect(xml).toContain("state.thing[wBite].field[name].text");
  expect(xml).toContain("state.thing[wBite].isbootstrap[xScent]");
  expect(xml).toContain('foreach thing in BaseWep where "thingid.wBite"');
  expect(xml).toContain('field[DescAppend].text &= "{br}" & eachthing.field[name].text');
});

test("native lookups reject invalid identifiers and escaped loop variables", () => {
  const render = (label: Label) => compile(adjustment({ id: "pRead", name: "Read", effects: [appendDescription(label)] }));
  const weapon = definition("wBite", "BaseWep");
  expect(() => render(idOf(definition("bad]", "BaseWep")))).toThrow("Invalid identifier");
  expect(() => render(signed(definitionValue(weapon, "a.b")))).toThrow("Invalid identifier");
  expect(() => render(tagIds(weapon, "Value.?"))).toThrow("Invalid identifier");
  let leaked: Label = "";
  forEachBootstrap(weapon, item => {
    leaked = idOf(item);
    return [appendDescription(leaked)];
  });
  expect(() => render(leaked)).toThrow("outside its loop");
  const nested = forEachBootstrap(weapon, () => [forEachBootstrap(weapon, child => [title(nameOf(child))])]);
  expect(() => compile(adjustment({ id: "pRead", name: "Nested", effects: [nested] }))).toThrow("Nested bootstrap");
});
