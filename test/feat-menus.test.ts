import { expect, test } from "bun:test";
import { compile } from "type20/herolab";
import { add, bonusOf, catalog, plus, choose, counter, enhancement, feat, hero, shields, skillBonus, weaponBonus, where } from "type20/pf1";
import probe from "../diagnostics/feat-menus";
import training from "../examples/feat-menus";
import { script } from "./simulation/script";
import { parseXml } from "../tools/xml";

test("a two-menu feat uses the hero's weapons and skills in input order", () => {
  const feat = parseXml(compile(probe)).one("thing", { compset: "Feat" });
  for (const [i, component] of ["BaseWep", "BaseSkill"].entries()) {
    const slot = i + 1;
    expect(feat.one("fieldval", { field: "usrCandid" + slot }).attr("value")).toBe("component." + component);
    expect(feat.one("tag", { group: "ChooseSrc" + slot }).attr("tag")).toBe("Hero");
  }
  expect(feat.all("eval").map(e => e.attr("phase"))).toEqual(["First", "PreLevel"]);
});

function bonuses(weaponSelected: boolean, skillSelected: boolean, disabled = false) {
  const weapon = { id: "wUnarmed", Bonus: 0 }, skill = { id: "skPercep", Bonus: 0 };
  const menus = { ...(weaponSelected && { usrChosen1: weapon }), ...(skillSelected && { usrChosen2: skill }) };
  for (const evaluation of parseXml(compile(probe)).one("thing").all("eval"))
    script(evaluation.text)({}, { menus, tags: disabled ? ["Helper.FtDisable"] : [] });
  return [weapon.Bonus, skill.Bonus];
}

test("every phase waits until both menus have a selection", () => {
  expect(bonuses(false, false)).toEqual([0, 0]);
  expect(bonuses(true, false)).toEqual([0, 0]);
  expect(bonuses(false, true)).toEqual([0, 0]);
  expect(bonuses(true, true)).toEqual([1, 2]);
});

test("a disabled feat skips both bonuses even with saved choices", () => {
  expect(bonuses(true, true, true)).toEqual([0, 0]);
});

test("each standalone feat uses only its own menu", () => {
  const xml = parseXml(compile(training));
  for (const [id, bonus] of [["fT20WTrain", 1], ["fT20STrain", 2]] as const) {
    const pick = { id: "selected", Bonus: 4 };
    const run = script(xml.one("thing", { id }).one("eval").text);
    run({}, { menus: { usrChosen1: pick } });
    expect(pick.Bonus).toBe(4 + bonus);
  }
});

test("feat menu bindings do not depend on effect order", () => {
  const skill = choose(hero.skills), weapon = choose(hero.weapons);
  const xml = compile(catalog({ name: "Trial", records: [feat({
    id: "fAlternate", name: "Alternate", inputs: [skill, weapon],
    effects: [add(weaponBonus(weapon), 3), add(skillBonus(skill), 4)],
  })] }));
  expect(xml).toContain('field="usrCandid1" value="component.BaseSkill"');
  expect(xml).toContain("field[usrChosen2].chosen.field[Bonus].value += 3");
  expect(xml).toContain("field[usrChosen1].chosen.field[Bonus].value += 4");
});

test("a feat can restrict its menu to shields", () => {
  const shield = choose(where(hero.armor, shields));
  const guard = feat({ id: "fGuard", name: "Guard", inputs: [shield], effects: [add(shield, enhancement(1))] });
  const xml = compile(catalog({ name: "Trial", records: [guard] }));
  expect(xml).toContain('field="usrCandid1" value="component.BaseArmor &amp; EquipType.Shield"');
});

test("feats reject extra menus, duplicate bindings and counters before emission", () => {
  const spec = { id: "fTrial", name: "Trial" };
  const skill = choose(hero.skills);
  // @ts-expect-error Hero Lab has only two saved feat choices.
  expect(() => feat({ ...spec, inputs: [skill, choose(hero.skills), choose(hero.weapons)] }))
    .toThrow("Trial (fTrial) — Only two selections fit on a feat");
  expect(() => feat({ ...spec, inputs: [skill, skill] })).toThrow("Duplicate feat input");
  // @ts-expect-error A single-file build must reject counters even without type checking.
  expect(() => feat({ ...spec, inputs: [counter()] })).toThrow("Feat inputs only accept choose(...) menus");
});

test("a daily use calculation reads the selected skill and waits for both menus", () => {
  const skill = choose(hero.skills);
  const record = feat({ id: "fStudy", name: "Study", inputs: [choose(hero.weapons), skill],
    uses: { count: plus(2, bonusOf(skillBonus(skill))), per: "day" } });
  const xml = compile(catalog({ name: "Study", records: [record] }));
  const steps = parseXml(xml).one("thing").all("eval").map(e => script(e.text));
  for (const first of [false, true]) for (const second of [false, true]) for (const disabled of [false, true]) {
    const fields = { trkMax: 0 };
    const menus = { ...(first && { usrChosen1: { id: "wOther", Bonus: 7 } }), ...(second && { usrChosen2: { id: "skSwim", Bonus: 3 } }) };
    for (const run of steps) run(fields, { menus, tags: disabled ? ["Helper.FtDisable"] : [] });
    expect(fields.trkMax).toBe(first && second && !disabled ? 5 : 0);
  }
});
