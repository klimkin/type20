import { expect, test } from "bun:test";
import { compile } from "type20/herolab";
import {
  adjustment, appendDescription, chooseDefinition, chooseRace, creatureTypes, definitionCount, definitionIs,
  forEachBootstrap, nameOf, title, when,
} from "type20/pf1";
import probe from "../diagnostics/race-menu";
import { adjustments } from "./simulation/adjustments";

test("definitionCount reports matching installed races without a selection", () => {
  // docs/dsl.md, definitionCount. A non-animal stays in the catalog even for zero matches.
  const race = chooseRace({ types: [creatureTypes.animal] });
  const rule = adjustment({ id: "pCensus", name: "Census", effects: [title(definitionCount(race.input))] });
  const run = adjustments(compile(rule));
  for (const count of [0, 1, 3]) {
    const catalog = [
      { fields: { id: "other" }, tags: ["component.BaseRace"] },
      ...Array.from({ length: count }, (_, i) => ({
        fields: { id: "animal" + i }, tags: ["component.BaseRace", "HasType.tpAnimal"],
      })),
    ];
    const fields = { pIsOn: 1, livename: "Original" };
    run(rule.id, fields, { catalog });
    expect(fields.livename).toBe(String(count));
  }
});

// docs/adjustments.md: no menu choice means no effects. The simulator
// would throw on a read of the missing race, even if later overwritten.
test("an empty race menu leaves the title alone", () => {
  const race = chooseRace();
  const rule = adjustment({ id: "pNoRace", name: "No race", inputs: [race.input], effects: [title(race.name)] });
  const fields = { pIsOn: 1, livename: "Original" };
  adjustments(compile(rule))(rule.id, fields);
  expect(fields.livename).toBe("Original");
});

test("the race browser queries native definitions even before activation or selection", () => {
  const xml = compile(probe);
  const filter = "component.BaseRace & (HasType.tpAnimal | HasType.tpMagBeast) & " +
    "(RaceSize.Small11 | RaceSize.Medium0 | RaceSize.Large1) & !component.BaseComp & !Helper.Obsolete";
  expect(xml).toContain('phase="PreLevel" priority="11000"');
  expect(xml).toContain(`<![CDATA[field[pUsePicks].value = 0\nfield[pCandExpr].text = "${filter}"]]`);
  expect(xml).toContain(`foreach thing in BaseRace where "${filter}"`);
  expect(xml).toContain("field[pChosen].chosen.field[rSpeed].value");
  expect(xml).toContain("field[pChosen].chosen.isbootstrap[raPounce]");
  expect(xml).toContain('foreach bootstrap in field[pChosen].chosen where "component.BaseNatWep"');
  expect(xml).toContain('eachthing.tagnames[Value.?,"/"]');
  expect(xml).toContain('eachthing.tagnames[wMain.?,"/"]');
  expect(xml).not.toMatch(/state\.thing\[|<bootstrap|SelectHelp/);
});

test("independent definition menus can select weapons and armor", () => {
  const weapon = chooseDefinition("BaseWep");
  const armor = chooseDefinition("BaseArmor", { groups: { EquipType: ["Armor"] } });
  const xml = compile(adjustment({
    id: "pReadGear", name: "Read gear", inputs: [weapon, armor],
    effects: [title(nameOf(weapon)), when(definitionIs(armor, "mNatural"), appendDescription(nameOf(armor)))],
  }));
  expect(xml).toContain('field[pCandExpr].text = "component.BaseWep"');
  expect(xml).toContain('field[pCandExpr2].text = "component.BaseArmor & EquipType.Armor"');
  expect(xml).toContain("field[pUsePicks2].value = 0");
  expect(xml).toContain("doneif (field[pChosen2].ischosen = 0)");
  expect(xml).toContain('compare(field[pChosen2].chosen.idstring,"mNatural") = 0');
});

test("filters validate native identifiers and choices stay scoped to their owner", () => {
  const render = (race: ReturnType<typeof chooseDefinition>) => compile(adjustment({
    id: "pMenu", name: "Menu", inputs: [race], effects: [title(nameOf(race))],
  }));
  // @ts-expect-error Omit the size filter to allow every size.
  expect(() => render(chooseRace({ sizes: [] }).input)).toThrow("Empty definition filter");
  expect(() => render(chooseDefinition("BaseRace", { groups: { HasType: ["bad|tag"] } }))).toThrow("Invalid identifier");
  expect(() => render(chooseDefinition("BaseRace", { exclude: [{ group: "!", tag: "bad" }] }))).toThrow("Invalid identifier");
  const race = chooseRace({ sizes: ["diminutive", "tiny", "huge"] });
  expect(render(race.input)).toContain("(RaceSize.Dimin13 | RaceSize.Tiny12 | RaceSize.Huge2)");
  expect(() => compile(adjustment({ id: "pMenu", name: "Menu", effects: [title(race.name)] }))).toThrow("Undeclared");
  expect(() => compile(adjustment({
    id: "pMenu", name: "Menu", inputs: [race.input], effects: [
      forEachBootstrap(race.input, () => [appendDescription(definitionCount(race.input))]),
    ],
  }))).toThrow("inside a bootstrap loop");
});

test("large sets of definition checks split at action boundaries with guards on every script", () => {
  const weapon = chooseDefinition("BaseWep");
  const xml = compile(adjustment({
    id: "pReadItem", name: "Weapon", inputs: [weapon],
    effects: Array.from({ length: 131 }, (_, i) =>
      when(definitionIs(weapon, "item" + i), appendDescription("Match " + i))),
  }));
  const scripts = [...xml.matchAll(/<eval phase="PreLevel" priority="(1000\d)"[^>]*>(.*?)<\/eval>/gs)];
  expect(scripts.map(m => m[1])).toEqual(["10000", "10001", "10002"]);
  for (const [, , body] of scripts) {
    expect(body).toContain("doneif (field[pIsOn].value = 0)\ndoneif (field[pChosen].ischosen = 0)");
    expect(body!.match(/^if /gm)?.length).toBeLessThanOrEqual(60);
    expect(body!.match(/^if /gm)?.length).toBe(body!.match(/^endif/gm)?.length);
  }
  expect(xml.match(/compare\(/g)).toHaveLength(131);
});

test("the race browser never embeds a per-creature attack table", () => {
  const xml = compile(probe);
  expect(xml).not.toMatch(/Stock - |compare\(field\[pChosen\]\.chosen\.idstring|\b\d+d\d+\b/);
  expect(xml).toContain("foreach pick in hero from BaseNatWep");
});
