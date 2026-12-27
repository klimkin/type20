import { expect, test } from "bun:test";
import { compile } from "type20/herolab";
import {
  ability, annotate, catalog, feat, gear, equal, bonusOf, abilityModifier, abilityScore, activation, add, adjustment, appendDescription, capAt, checks,
  enhancement, floorAt, join, pickOf, skills, sequenceOf, signed, skillBonus, when, below, type Action,
} from "type20/pf1";
import { explain } from "../src/explain";
import { pathfinder } from "./simulation/pathfinder";
import { parseXml } from "../tools/xml";
import { adjustments } from "./simulation/adjustments";
import { hero } from "./simulation/expressions";

const label = {id:"pLimit", name:"Limit"};
const skill = skillBonus(pickOf(skills.stealth));
const note = appendDescription(join("Stealth ",signed(bonusOf(skill))));
const apply = (...effects: Action[]) => {
  const h = hero(), fields = {pIsOn:1, DescAppend:""};
  h.sheet.skStealth = 4;
  h.sheet.svWill = 0;
  adjustments(compile(adjustment({...label, effects})))(label.id, fields, { hero: h, modifiers:{aCHA:3} });
  return { sheet:h.sheet, text:fields.DescAppend };
};

test("an external cap follows the entire sequence, including its last read", () => {
  const chain = sequenceOf(add(skill, 3), add(checks.will, bonusOf(skill)));
  const cap = capAt(skill, 5);
  for (const actions of [[cap, chain], [chain, cap]])
    expect(apply(...actions).sheet).toEqual({skStealth:5, svWill:7});
  expect(apply(sequenceOf(cap, add(skill, 3))).sheet.skStealth).toBe(7);
});

test("a note inside a sequence reads the final field and keeps its position", () => {
  const other = appendDescription("Next");
  const raise = add(skill, abilityModifier("CHA"));
  expect(apply(sequenceOf(note, raise), other).text).toBe("{br}Stealth +7{br}Next");
  expect(apply(note, other, raise, capAt(skill, 5)).text).toBe("{br}Stealth +5{br}Next");
  expect(apply(note, when(below(bonusOf(checks.will), 1), raise)).text).toBe("{br}Stealth +7");
});

test("a note tests its own guard at its sequence step and displays the final value", () => {
  const raise = add(skill, abilityModifier("CHA"));
  const guarded = when(below(bonusOf(skill), 6), appendDescription("Quiet"));
  expect(apply(sequenceOf(raise, guarded)).text).toBe("");
  expect(apply(sequenceOf(guarded, raise)).text).toBe("{br}Quiet");
  expect(apply(when(below(bonusOf(skill), 6), sequenceOf(note, add(skill, 3)))).text).toBe("{br}Stealth +7");
});

test("an outside limit follows a sequenced note's condition but precedes its displayed value", () => {
  const cap = capAt(skill, 5);
  const guarded = when(below(bonusOf(skill), 6), appendDescription("Quiet"));
  const chain = sequenceOf(add(skill, 3), guarded);
  const display = sequenceOf(add(skill, 3), note);
  for (const effects of [[chain, cap], [cap, chain]]) {
    const result = apply(...effects);
    expect(result.sheet.skStealth).toBe(5);
    expect(result.text).toBe("");
  }
  for (const effects of [[display, cap], [cap, display]])
    expect(apply(...effects).text).toBe("{br}Stealth +5");
});

test("a changing guard stays together when a sibling needs one of its steps", () => {
  const guarded = when(below(bonusOf(skill), 6), sequenceOf(add(skill, 3), add(checks.will, bonusOf(skill))));
  for (const effects of [[guarded, note], [note, guarded]]) {
    expect(apply(...effects)).toEqual({ sheet: { skStealth: 7, svWill: 7 }, text: "{br}Stealth +7" });
  }
  const depends = when(below(bonusOf(skill), 6), sequenceOf(add(skill, 3), appendDescription(signed(bonusOf(checks.will)))));
  const will = add(checks.will, 2);
  for (const effects of [[depends, will], [will, depends]]) expect(apply(...effects).text).toBe("{br}+2");
});

test("a changing guard cannot straddle an outside limit in either order", () => {
  const guarded = when(below(bonusOf(skill), 6), sequenceOf(add(skill, 3), note));
  const cap = capAt(skill, 5);
  for (const effects of [[guarded, cap], [cap, guarded]])
    expect(() => apply(...effects)).toThrow(
      /(?=.*adds 3 to Stealth)(?=.*capAt\(Stealth, 5\))(?=.*appends to the description).*(changing condition|circular dependency).*\. (Move|Remove)/,
    );
});

test("a request to display a final value before a conditional append can conflict with its guard", () => {
  const chain = sequenceOf(when(below(bonusOf(skill), 6), appendDescription("Quiet")), add(skill, 3));
  expect(apply(chain, note).text).toBe("{br}Quiet{br}Stealth +7");
  expect(() => apply(note, chain)).toThrow(/(?=.*appends to the description)(?=.*adds 3 to Stealth).*circular dependency.*Remove/);
});

test("a mutual dependency reports both calculation steps in either declaration order", () => {
  // docs/semantics.md, final ability modifiers must include every change; neither final score can depend on the other here.
  const strength = add(abilityScore("STR"), abilityModifier("DEX"));
  const dexterity = add(abilityScore("DEX"), abilityModifier("STR"));
  for (const effects of [[strength, dexterity], [dexterity, strength]]) {
    const build = () => compile(adjustment({ id: "pCycle", name: "Mutual scores", effects }));
    expect(build).toThrow(/Mutual scores.*circular dependency/);
    expect(build).toThrow(/adds .*Dexterity.* to Strength/);
    expect(build).toThrow(/adds .*Strength.* to Dexterity/);
  }
});

test("separate references to one description preserve the order of appended text", () => {
  const effects = [
    appendDescription(signed(abilityModifier("CHA")), pickOf(skills.stealth)),
    appendDescription("second", pickOf(skills.stealth)),
  ];
  const entry = parseXml(compile(adjustment({ ...label, effects }))).one("thing");
  expect(entry.one("eval").text).toMatch(/attrmod[^]*second/);
});

test("final ability inputs are valid before or after an enhancement", () => {
  const read = add(checks.will, abilityModifier("CHA"));
  const change = add(abilityScore("CHA"), enhancement(2));
  for (const effects of [[read,change],[change,read]]) {
    const rule = parseXml(compile(adjustment({ ...label, effects }))).one("thing");
    expect(rule.one("eval",{phase:"PreAttr"}).text).toContain("BonEnhance");
    expect(rule.one("eval",{phase:"PostAttr"}).text).toContain("#attrmod[aCHA]");
  }
});

test("fixed contradictory bounds are errors and calculated caps win", () => {
  expect(() => apply(capAt(skill, 5), floorAt(skill, 8))).toThrow(/Limit[^]*fixed floor 8 exceeds cap 5/);
  expect(apply(capAt(skill, abilityModifier("CHA")), floorAt(skill, 8)).sheet.skStealth).toBe(3);
});

test("a parent note and cap wait for a separately scheduled activation", () => {
  const rule = adjustment({ ...label, effects:[note, capAt(skill, 5)],
    grants:[activation({id:"aBonus",name:"Bonus",effects:[add(skill,3)]})] });
  const run = adjustments(compile(rule));
  for (const abilActive of [0,1]) {
    const h = hero(), fields = {pIsOn:1,DescAppend:""};
    h.sheet.skStealth = 4;
    run(label.id, fields, {hero:h}, [{id:"aBonus",fields:{abilActive}}]);
    expect(fields.DescAppend).toBe(abilActive ? "{br}Stealth +5" : "{br}Stealth +4");
  }
});

test("an inter-entry limit follows every batch of additions", () => {
  for (const n of [60, 61, 121]) for (const parentAdds of [true, false]) {
    const adds = Array.from({ length: n }, () => when(equal(1, 1), add(checks.will, 1)));
    const limits = [capAt(checks.will, 5)];
    const xml = compile(adjustment({ ...label, effects: parentAdds ? adds : limits,
      grants: [ability({ id: "aTrial", name: "Trial", effects: parentAdds ? limits : adds })],
    }));
    const things = parseXml(xml).all("thing");
    const [parent, child] = things.map(t => t.all("eval").map(e => Number(e.attr("priority"))));
    const [before, after] = parentAdds ? [parent!, child!] : [child!, parent!];
    expect(Math.max(...before)).toBeLessThan(Math.min(...after));
    expect(pathfinder(xml)({}, { id: label.id }, { id: "aTrial", parent: label.id }).totals.svWill).toBe(5);
  }
});

test("annotations on the same skill preserve base then selected profile order", () => {
  const target = pickOf(skills.stealth);
  const rule = adjustment({ ...label, effects: [annotate(target, " general")],
    profiles: [{ id: "tStyle", name: "Style", effects: [annotate(target, " specific")] }] });
  const h = hero();
  h.abilities.skStealth = { livename: "Stealth" };
  adjustments(compile(rule))(label.id, { pIsOn: 1, name: "Limit" }, { hero: h,
    chosen: { fields: { id: "tStyle", name: "Style" }, tags: ["Custom.pLimit", "Custom.tStyle"] } });
  expect(h.abilities.skStealth.livename).toBe("Stealth general specific");
});

test("explain reports an unschedulable changing guard", () => {
  const guarded = when(below(bonusOf(skill), 6), sequenceOf(add(skill, 3), note));
  const rule = adjustment({ ...label, effects: [guarded, capAt(skill, 5)] });
  expect(explain(rule)).toMatch(/Conflict: .*changing condition/);
});

test("long sequences can be split between independent conditional steps on every record", () => {
  const effects = [sequenceOf(...Array.from({ length: 70 }, () => when(equal(1, 1), add(checks.will, 1))))];
  for (const thing of [feat({ ...label, effects }), gear({ ...label, effects, cost: 1, weight: 1 })]) {
    const xml = compile(catalog({ name: "Long", records: [thing] }));
    expect(pathfinder(xml)({}, { id: label.id, fields: { gIsEquip: 1 } }).totals.svWill).toBe(70);
  }
});

test("fixed floor and cap bounds agree in either declaration order (docs/semantics.md Limits)", () => {
  for (const [floor, cap, expected] of [[5, 3, undefined], [3, 5, 4]] as const) {
    const a = floorAt(skill, floor), b = capAt(skill, cap);
    for (const effects of [[a, b], [b, a]]) {
      if (expected === undefined) expect(() => apply(...effects)).toThrow(/fixed floor 5 exceeds cap 3/);
      else expect(apply(...effects).sheet.skStealth).toBe(expected);
    }
  }
});

test("description notes retain each requested order (docs/semantics.md Presentation order)", () => {
  for (const names of [["First", "Second"], ["Second", "First"]])
    expect(apply(...names.map(name => appendDescription(name))).text).toBe(names.map(name => "{br}" + name).join(""));
});


