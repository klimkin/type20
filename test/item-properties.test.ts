import { expect, test } from "bun:test";
import { parseXml } from "../tools/xml";
import { script } from "./simulation/script";
import { compile } from "type20/herolab";
import {
  above, add, armorProperty, characterLevel, baseAttack, catalog, damageType, extraDamage, forEach, hero, checks, pickOf, skills, senses,
  appendDescription, bonusOf, join, matches, melee, nameOf, signed, skillBonus, title, weaponBonus, weaponProperty, when, type Host,
} from "type20/pf1";

const generate = (...entries: Parameters<typeof catalog>[0]["records"]) => compile(catalog({ name: "Test", records: entries }));
const frost = { id: "ipFrost", name: "Frost", price: { bonus: 1 } };

test("a weapon property reaches its own weapon or the weapons it is passed on to", () => {
  const xml = generate(weaponProperty({ ...frost, toggle: true,
    effects: weapon => [add(weaponBonus(weapon), 2), extraDamage(weapon, "+2d6 vs. Psionic")] }));
  expect(xml).toContain([
    "doneif (field[abilActive].value = 0)",
    "if (parent.tagis[component.BaseWep] <> 0) then",
    "  parent.field[Bonus].value += 2",
    "else",
    "  foreach pick in hero from BaseWep where container.child[gCustMagic].field[gWeapExpr].text",
    "    eachpick.field[Bonus].value += 2",
    "  nexteach",
    "endif",
  ].join("\n"));
  expect(xml).toContain('  #extradamage[parent,"+2d6 vs. Psionic",field[name].text]');
  expect(xml).toContain('    #extradamage[eachpick,"+2d6 vs. Psionic",field[name].text]');
  expect(xml).toContain('field="iPrice" value="1"');
  expect(xml).toContain('group="PowerType" tag="Weapon"');
  expect(xml).not.toContain("pIsOn");
});

test("hero effects on a weapon property apply once and cannot hide inside a weapon condition", () => {
  const xml = generate(weaponProperty({ ...frost, effects: weapon => [
    add(checks.initiative, 2), ...damageType(weapon, "slashing", "add"),
  ] }));
  expect(xml.match(/hero\.child\[Initiative\]/g)).toHaveLength(1);
  expect(xml).toContain("perform parent.assign[wType.S]");
  expect(xml).toContain("perform eachpick.assign[wType.S]");
  expect(() => weaponProperty({ ...frost, effects: weapon => [
    when(above(baseAttack, 5), ...damageType(weapon, "slashing", "add")),
  ] })).toThrow(/damage type additions.*base attack bonus/);
  expect(() => weaponProperty({ ...frost, effects: weapon => [
    when(above(baseAttack, 5), add(checks.initiative, 2), add(weaponBonus(weapon), 1)),
  ] })).toThrow("Separate hero effects");
  expect(() => weaponProperty({ ...frost, effects: weapon => [
    forEach(hero.skills, skill => [add(skillBonus(skill), 1), add(weaponBonus(weapon), 1)]),
  ] })).toThrow("Separate hero effects");
});

test("a passed-on weapon cannot share its loop binding with a collection member", () => {
  expect(() => weaponProperty({ ...frost, effects: weapon => [
    forEach(hero.skills, skill => [add(weaponBonus(weapon), bonusOf(skillBonus(skill)))]),
  ] })).toThrow(/forEach.*passed-on weapon/);
  expect(() => weaponProperty({ ...frost, effects: weapon => [
    when(above(baseAttack, 1), forEach(hero.skills, () => [add(weaponBonus(weapon), 1)])),
  ] })).toThrow(/forEach.*passed-on weapon/);
  const skills = forEach(hero.skills, skill => [add(skillBonus(skill), 1)]);
  expect(() => generate(weaponProperty({ ...frost, effects: weapon => [
    skills, when(matches(weapon, melee), add(weaponBonus(weapon), 2)),
  ] }))).not.toThrow();
  expect(() => generate(armorProperty({ ...frost, effects: () => [skills] }))).not.toThrow();
});

test("property text names its carrier once, even when the property can pass on", () => {
  const power = weaponProperty({ ...frost, effects: weapon => [
    title(nameOf(weapon)),
    when(above(characterLevel, 1), appendDescription(join("Carried by ", nameOf(weapon)))),
  ] });
  const evaluations = parseXml(generate(power)).one("thing").all("eval");
  for (const level of [1, 2]) {
    const fields = { name: "Frost", livename: "" };
    const carrier = { name: "- Custom / magic weapon -", DescAppend: "Existing" };
    for (const evaluation of evaluations) {
      // A custom weapon still has the editor's placeholder during calculation.
      if (evaluation.attr("phase") === "Render") carrier.name = "Longbow";
      script(evaluation.text)(fields, { carrier, level });
    }
    expect(fields.livename).toBe("Longbow");
    expect(carrier.DescAppend).toBe(level === 1 ? "Existing" : "Existing{br}Carried by Longbow");
  }
});

test("armor property descriptions follow equipment and preserve fragment order", () => {
  const power = armorProperty({ ...frost, effects: armor => [
    appendDescription(nameOf(armor)), appendDescription("Frost protection"),
  ] });
  for (const gIsEquip of [0, 1]) {
    const carrier = { name: "Chain shirt", gIsEquip, DescAppend: "" };
    for (const evaluation of parseXml(generate(power)).one("thing").all("eval"))
      script(evaluation.text)({}, { carrier });
    expect(carrier.DescAppend).toBe(gIsEquip ? "{br}Chain shirt{br}Frost protection" : "");
  }
});

test("property text explains when it depends on a particular recipient weapon", () => {
  expect(() => weaponProperty({ ...frost, effects: w => [
    title(join(nameOf(w), " ", signed(weaponBonus(w)))),
  ] })).toThrow(/title.*recipient weapon/i);
  expect(() => weaponProperty({ ...frost, effects: w => [
    when(matches(w, melee), appendDescription(nameOf(w))),
  ] })).toThrow(/description.*recipient weapon/i);
  expect(() => weaponProperty({ ...frost, effects: w => [
    when(above(characterLevel, 1), title(nameOf(w)), extraDamage(w, "1d6 cold")),
  ] })).toThrow(/separate.*title.*weapon/i);
  const targeted = generate(weaponProperty({ ...frost, effects: w => [appendDescription(nameOf(w), w)] }));
  expect(targeted).toContain("eachpick.field[DescAppend]");
});

test("reading a property weapon cannot repeat a hero bonus for every recipient", () => {
  expect(() => weaponProperty({ ...frost, effects: weapon => [
    add(checks.initiative, weaponBonus(weapon)),
  ] })).toThrow(/Separate hero effects/);
  expect(() => weaponProperty({ ...frost, effects: weapon => [
    when(matches(weapon, melee), add(checks.will, 1)),
  ] })).toThrow(/Separate hero effects/);
});

test("an armor property applies while the armor is worn", () => {
  const xml = generate(armorProperty({ id: "ipGrace", name: "Grace", price: { gold: 3750 }, casterLevel: 4,
    effects: () => [add(skillBonus(pickOf(skills.perception)), 5)] }));
  expect(xml).toContain("doneif (parent.field[gIsEquip].value = 0)\n#skillbonus[skPercep] += 5");
  expect(xml).toContain('field="iPriceCash" value="3750"');
  expect(xml).toContain('group="PowerType" tag="Armor"');
});

test("a property reference stays inside its own record and kind", () => {
  let escaped: Host<"weapon"> | undefined;
  weaponProperty({ ...frost, effects: weapon => { escaped = weapon; return [add(weaponBonus(weapon), 1)]; } });
  expect(() => weaponProperty({ ...frost, effects: () => [add(weaponBonus(escaped!), 1)] })).toThrow("outside its property");
  expect(() => weaponProperty({ ...frost, effects: () => [] })).toThrow("Property without effects");
  // @ts-expect-error Armor cannot receive weapon bonuses.
  expect(() => armorProperty({ ...frost, effects: armor => [add(weaponBonus(armor), 1)] })).toThrow("weapon pick");
});

test("a property's grants follow the parent equipment state before bootstrapping", () => {
  for (const make of [armorProperty, weaponProperty]) {
    const xml = generate(make({ ...frost, grants: [senses.scent, senses.darkvision(30)] }));
    const doc = parseXml(xml);
    const power = doc.one("thing", { compset: "ItemPower" });
    const helper = doc.one("thing", { compset: "Mechanics" });
    const id = helper.attr("id");
    expect(power.all("bootstrap")).toHaveLength(0);
    expect(power.one("eval", { phase: "First", priority: "496" }).text).toContain(
      "if (parent.field[gIsEquip].value <> 0) then\n  perform hero.assign[Custom." + id + "]\nendif");
    const grants = helper.all("bootstrap");
    expect(grants.map(g => g.attr("thing"))).toEqual(["xScent", "raDarkVis"]);
    for (const grant of grants)
      expect(grant.one("containerreq", { phase: "First", priority: "500" }).text).toBe("hero#Custom." + id);
  }
});

test("two properties guard their grants independently", () => {
  const doc = parseXml(generate(
    armorProperty({ ...frost, grants: [senses.scent] }),
    weaponProperty({ ...frost, id: "ipOther", grants: [senses.blindsense(30)] }),
  ));
  const helpers = doc.all("thing").filter(t => t.attr("compset") === "Mechanics");
  expect(new Set(helpers.map(h => h.attr("id"))).size).toBe(2);
});

test("the direct and passed-on paths schedule a mixed weapon block independently", () => {
  const xml = generate(weaponProperty({ ...frost, effects: w => [
    when(above(1, 0), add(weaponBonus(w), 1), add(weaponBonus(w), characterLevel)),
  ] }));
  const rule = parseXml(xml).one("thing");
  for (const phase of ["First", "PostLevel"]) {
    const script = rule.one("eval", { phase }).text;
    for (const pick of ["parent", "eachpick"]) expect(script).toContain(pick + ".field[Bonus].value +=");
  }
});
