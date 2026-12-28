import { expect, test } from "bun:test";
import { compile } from "type20/herolab";
import {
  armorProperty, gear, innate, weapons, weaponProperty, wondrousItem,
  ability, activation, add, adjustment, appendDescription, call, chooseDefinition, component, components,
  counter, definitionIs, equal, forEach, gizmo, hasRecord, checks, inGizmo, nameOf, pickOf, prerequisite,
  procedure, record, resource, skillBonus, weaponBonus, when,
} from "type20/pf1";
import examples from "../examples/shared-abilities";
import { parseXml } from "../tools/xml";
import { valid } from "./simulation/script";
import { hero } from "./simulation/expressions";

test("native weapon grants precede weapon initialization while ordinary grants keep their schedule", () => {
  const xml = compile(adjustment({id:"pArm",name:"Arm",grants:[
    record(components.weapons,"wLongspear"), record(components.abilities,"xScent"),
  ]}));
  expect(xml).toMatch(/thing="wLongspear">\s*<containerreq phase="First" priority="400"/);
  expect(xml).toMatch(/thing="xScent">\s*<containerreq phase="First" priority="500"/);
});

test("typed records distinguish a definition, a pick, a component and a procedure", () => {
  const skill = record(components.skills, "skPercep");
  const menu = chooseDefinition(components.skills);
  const xml = compile(adjustment({
    id: "pTyped", name: "Typed", inputs: [menu],
    effects: [
      appendDescription(nameOf(skill)),
      when(definitionIs(menu, skill), appendDescription("Chosen skill")),
      when(hasRecord(skill), add(skillBonus(pickOf(skill)), 1)),
    ],
    grants: [record(components.abilities, "xScent")],
  }));
  expect(xml).toContain("component.BaseSkill");
  expect(xml).toContain('compare(field[pChosen].chosen.idstring,"skPercep")');
  expect(xml).toContain("state.thing[skPercep].field[name].text");
  expect(xml).toContain("if (hero.childlives[skPercep] <> 0) then");
  expect(xml).toContain("#skillbonus[skPercep] += 1");
  expect(xml).toContain('<bootstrap thing="xScent">');
  // @ts-expect-error Skill picks cannot receive weapon bonuses.
  expect(() => weaponBonus(pickOf(skill))).toThrow("weapon pick");
  // @ts-expect-error A skill menu cannot resolve to an armor record.
  expect(() => definitionIs(menu, record(components.armor, "mNatural"))).toThrow("skill reference");
  // @ts-expect-error A record is not a query component.
  expect(() => chooseDefinition(skill)).toThrow("component");
  // @ts-expect-error Native definitions cannot run as procedures.
  expect(() => call(skill, "checks")).toThrow("procedure");
  // @ts-expect-error A procedure is not a reference to a thing.
  expect(() => compile(adjustment({ id: "pTest", name: "Test", grants: [procedure("TestProc")] }))).toThrow("record to grant");
});

test("an independent gizmo can bootstrap native records and scope a typed collection", () => {
  const slots = component("slot", "Slot");
  const bag = gizmo("Slots", record(slots, "slotOne"));
  const rule = adjustment({ id: "pBag", name: "Bag", gizmo: bag, effects: [
    call(procedure("Refresh"), "checks"),
    forEach(inGizmo(bag, slots), item => [appendDescription(nameOf(item))]),
  ] });
  const xml = compile(rule);
  expect(xml).toContain('<child entity="Slots">');
  expect(xml).toContain('<bootstrap thing="slotOne"/>');
  expect(xml).toContain("doneif (field[pIsOn].value = 0)\ncall Refresh\nforeach pick in gizmo from Slot");
  expect(() => compile({ ...rule, gizmo: gizmo("Slots") })).toThrow("Undeclared gizmo");
  expect(() => compile({ ...rule, gizmo: gizmo("]") })).toThrow("Invalid identifier");
  expect(() => compile({ ...rule, effects: [call(procedure("bad call"), "checks")] })).toThrow("Invalid identifier");
});

test("shared abilities, trackers and validation are emitted in the proper scopes", () => {
  const xml = compile(examples);
  for (const id of ["aT20Focus", "tT20Focus"]) {
    expect(xml.split(`<thing id="${id}"`)).toHaveLength(2);
    expect(xml.split(`<bootstrap thing="${id}"`)).toHaveLength(3);
  }
  const doc = parseXml(xml);
  for (const rule of examples) {
    const condition = doc.one("thing", { id: rule.id }).one("prereq").one("validate");
    expect(valid(condition.text, {})).toBe(false);
    for (const skill of ["skSurvival", "skPercep"]) {
      const h = hero();
      h.sheet[skill] = 0;
      expect(valid(condition.text, {}, { hero: h })).toBe(true);
    }
  }
  expect(xml).toContain("doneif (root.field[pIsOn].value = 0)\n#skillbonus[skPercep]");
  expect(xml).toContain("doneif (field[abilActive].value = 0)");
  expect(xml).toContain('field="trkMax" value="3"');
  const gate = prerequisite("Requires scent", hasRecord(record(components.abilities, "xScent")));
  const common = { name: "Test", requirements: [gate] };
  const shared = ability({ ...common, id: "aCheck", effects: [add(checks.initiative, 2)] });
  const pool = resource({ ...common, id: "tCheck", daily: 1 });
  const one = adjustment({ id: "pFirst", name: "First", grants: [shared, pool] });
  const both = compile([one, { ...one, id: "pSecond" }]);
  expect(both.match(/validif \(hero.childlives\[xScent\] <> 0\)/g)).toHaveLength(2);
  expect(() => compile([one, { ...one, id: "pSecond", grants: [{ ...pool, daily: 2 }] }]))
    .toThrow("Conflicting definition");
  expect(() => compile({ ...one, requirements: [prerequisite("Invalid", equal(counter(), 1))] }))
    .toThrow("Undeclared adjustment input");
});

test("reusing a child cannot silently change its parent bindings", () => {
  const shared = activation({ id: "aTest", name: "Test", effects: [add(checks.initiative, 1)] });
  const rule = adjustment({ id: "pOne", name: "One", grants: [shared] });
  const armor = chooseDefinition(components.armor);
  const other = { ...rule, id: "pTwo", inputs: [armor] };
  // An unread slot does not change the child's eligibility. Once the
  // parent reads its selection, the shared activation must wait too.
  expect(() => compile([rule, other])).not.toThrow();
  expect(() => compile([rule, { ...other, effects: [appendDescription(nameOf(armor))] }]))
    .toThrow("Conflicting definition");
});

test("conditional grants cannot introduce weapons after initialization", () => {
  for (const target of [weapons.longspear]) {
    const spec = { id: "iLance", name: "Lance", grants: [target] };
    const item = { ...spec, cost: 1, weight: 1 };
    const property = { ...spec, price: { gold: 1 }, casterLevel: 1 };
    for (const build of [
      // @ts-expect-error Equipment status is known too late to grant weapons.
      () => gear(item), () => wondrousItem({ ...item, slot: "hands" }),
      // @ts-expect-error Properties and companion advancement also run too late.
      () => armorProperty(property), () => weaponProperty(property), () => innate.advancement(target, 2),
    ])
      expect(build).toThrow("weapons initialize before");
  }
});
