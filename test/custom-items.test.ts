import { expect, test } from "bun:test";
import { compile, companion } from "type20/herolab";
import { program as p } from "type20/core";
import {
  weapons, bindItemSlot, catalog, customMagicItem, grantSkillRanks, hitDice, occupies, purchaseEditor,
  purchaseSlot, selectionList, senses, sharedProcedure, tag, uniqueSelections, whileEquipped,
  type CatalogRecord, type Identity,
} from "type20/pf1";
import { adjustments } from "./simulation/adjustments";
import { hero } from "./simulation/expressions";

const skill = p.state.skill(1).chosen;
function lesson(effect: p.Effect) {
  return adjustments(compile(catalog({
    name: "Tutors", records: [{
      identity: { id: "ioLesson",name: "Lesson" },component: "Wondrous",
      programs: [p.on("level",[whileEquipped([effect])])],
    }],
  })));
}

test("equipped skill rank grants keep the highest value in either order", () => {
  const apply = lesson(grantSkillRanks(skill,p.state.index));
  for (const amounts of [[10,3],[3,10],[10,10]]) {
    const skills = { gInnaSkl1: { skItem: 0 } };
    for (const usrIndex of amounts) apply("ioLesson",{ gIsEquip: 1,usrIndex },{ skills });
    expect(skills.gInnaSkl1.skItem).toBe(10);
    apply("ioLesson",{ gIsEquip: 0,usrIndex: 20 },{ skills });
    expect(skills.gInnaSkl1.skItem).toBe(10);
  }
});

test("additive item scripts can leave more ranks than a full Hit Dice grant", () => {
  const h = hero();
  h.sheet.tHitDice = 10;
  const skills = { gInnaSkl1: { skItem: 0 } };
  const run = (effect: p.Effect) => lesson(effect)("ioLesson",{ gIsEquip: 1 },{ hero: h,skills });
  run(grantSkillRanks(skill,hitDice));
  run(p.increase(p.numberField("skItem",skill),3));
  expect(skills.gInnaSkl1.skItem).toBe(13);
  run(grantSkillRanks(skill,hitDice));
  expect(skills.gInnaSkl1.skItem).toBe(13);
  // @ts-expect-error Unchecked builds must not silently ignore a third argument.
  expect(() => grantSkillRanks(skill,hitDice,"replace")).toThrow("grantSkillRanks");
});

test("direct item builds reject malformed dictionaries before merging or emitting data", () => {
  const identity = { id: "ioTest", name: "Test item" };
  const editor = purchaseEditor({ id: "Test", title: "Choose", template: "Test", panel: "Test",
    defaultSlot: "neck", excludedSlots: [] }, selectionList({ target: "skill", count: 1 }), { choices: [1, 2] });
  const raw = { identity, component: "Wondrous" };
  const render = (record: CatalogRecord) => compile(catalog({ name: "Items", records: [record] }));
  for (const invalid of [5, [1], new Map(), "bad"]) {
    for (const key of ["fields", "tables"]) {
      expect(() => customMagicItem({ identity, editor, [key]: invalid })).toThrow("Test item (ioTest) " + key);
      expect(() => render({ ...raw, [key]: invalid })).toThrow("Test item (ioTest) " + key);
    }
  }
  for (const entries of [5, [1], { bad: 2 }, { "-1": 2 }, { 1: NaN }, { 1: "2" }])
    expect(() => render({ ...raw, tables: { scores: entries as never } })).toThrow(/Test item.*scores/);
  // docs/catalogs.md, equipment prices and weights can be fractional, caster levels cannot.
  for (const [field, invalid] of [
    ["gCost", [-1, Infinity, "1"]], ["gWeight", [-1, NaN]], ["iCL", [-2, 0.5, "2"]],
    ["iPrice", [0, 0.5]], ["iPriceCash", [-1]],
  ] as const) for (const value of invalid) {
    const fields = { [field]: value };
    const problem = new RegExp("Test item.*" + field);
    expect(() => customMagicItem({ identity, editor, fields })).toThrow(problem);
    expect(() => render({ ...raw, fields })).toThrow(problem);
    expect(() => render({ ...raw, companion: { ...raw, fields } })).toThrow(problem);
  }
  expect(() => render(customMagicItem({ identity, editor, fields: { gCost: 0.5, gWeight: 0, iCL: 1 } }))).not.toThrow();
  const valid = render({ ...raw, fields: { gCost: 517 }, tables: { scores: { 0: -3 } } });
  expect(valid).toContain('field="gCost" value="517"');
  expect(valid).toContain('field="scores" index="0" value="-3"');
});

test("a skill amulet can use the public purchase primitives without the bonus item preset", () => {
  const identity: Identity<"wondrousItem"> = { id: "ioTutor", name: "Tutor's amulet" };
  const skills = selectionList({
    target: "skill", count: 2, initialPick: "skSwim", filter: p.without("Helper","Obsolete"),
  });
  const editor = purchaseEditor({
    id: "Tutor", title: "Choose skills", template: "Tutor", panel: "Tutor's amulet",
    defaultSlot: "neck", excludedSlots: [],
  },skills,{ choices: [1,2,3] });
  // @ts-expect-error Equipment grants cannot initialize weapons in time.
  expect(() => customMagicItem({ identity, editor, grants: [weapons.longspear] }))
    .toThrow("weapons initialize before");
  const tracked = customMagicItem({ identity, editor, fields: { trkMax: 3 } });
  expect(tracked.fields?.trkMax).toBe(3);
  const item: CatalogRecord = customMagicItem({
    identity,editor,fields: { gCost: 500 },tags: [tag("Helper","NoIncr")],
    uses: { count: 2, per: "day" }, grants: [senses.tremorsense(30)],
    programs: [
      bindItemSlot(),
      p.on("level",[whileEquipped([
        p.when(p.present(occupies("neck")),skills.fields.map(skill =>
          p.when(p.present(skill.selected),[grantSkillRanks(skill.chosen,p.state.index)]))),
      ])]),
      p.required(purchaseSlot,"Choose a slot"),
      ...uniqueSelections(skills),
    ],
  });
  const file = catalog({ name: "Tutor",records: [item] });
  const xml = compile(file);
  expect(xml).toContain('compset="Wondrous" xactspecial="2"');
  expect(xml).toContain('field="gCost" value="500"');
  expect(xml).toContain('field="trkMax" value="2"');
  expect(xml).toContain('<bootstrap thing="xTremorsen">');
  expect(xml).toContain('group="Helper" tag="CustomItem"');
  expect(xml).toContain('group="Helper" tag="NoIncr"');
  expect(xml).toContain('field="usrChosen4" component="ItemSlot" defthing="isEqpNeck"');
  expect(xml).toContain("field[usrChosen4].chosen.idstring");
  expect(xml).toContain("tagis[Hero.EqpNeck]");
  expect(xml).toContain('field="gInnaSkl1" component="BaseSkill" defthing="skSwim"');
  expect(xml.match(/!Helper\.Obsolete/g)).toHaveLength(2);
  for (const i of [1,2]) {
    const ranks = `field[gInnaSkl${i}].chosen.field[skItem].value`;
    expect(xml).toContain(`${ranks} = maximum(${ranks},field[usrIndex].value)`);
  }
  expect(xml).toContain('index="2" message="2nd skill should be different from 1st one"');
  expect(xml).not.toContain("offslotWarn");
  const structure = compile(companion(file)!);
  expect(structure).toContain('id="gTutor" form="pTutor" thingbuytemplate="BuyGeneral"');
  expect(structure).toContain('<bootstrap thing="gCustMagic"/>');
});

test("selection lists check their capacity and provide one validation per pair", () => {
  const abilities = selectionList({ target: "ability",count: 3 });
  expect(uniqueSelections(abilities)).toHaveLength(3);
  expect(uniqueSelections(selectionList({ target: "skill",count: 1 }))).toHaveLength(0);
  for (const count of [0,1.5,4])
    expect(() => selectionList({ target: "ability",count })).toThrow("one to three");
  expect(() => tag("Invalid group","OK")).toThrow();
  // @ts-expect-error A missing mapping must not become the literal tag "undefined".
  expect(() => tag("Hero", undefined)).toThrow("Invalid tag");
  // @ts-expect-error Reject a missing group before regex coercion.
  expect(() => tag(undefined, "OK")).toThrow("Invalid record ID");
  expect(() => tag("Helper","invalid tag")).toThrow("Invalid tag");
});

test("catalogs share matching procedures locally and reject incompatible bodies or contexts", () => {
  const note = (value: string, context: p.Procedure["context"] = "pick") =>
    p.procedure("tutNote",{},() => [p.debug(value)],context).definition;
  const build = (...procedures: p.Procedure[]) => compile(catalog({
    name: "Tutoring",records: [{ identity: { id: "aTutor",name: "Tutor" },component: "Ability" }],procedures,
  }));
  const first = sharedProcedure(note("one"));
  expect(build(first,sharedProcedure(note("one")))).toBe(build(note("one")));
  expect(() => build(first,sharedProcedure(note("two")))).toThrow("Conflicting procedure: tutNote");
  expect(() => build(first,sharedProcedure(note("one","label")))).toThrow("Conflicting procedure: tutNote");
  expect(() => build(first,note("one"))).toThrow("Duplicate procedure");
  expect(build(sharedProcedure(note("two")))).toContain('debug "two"');
});
