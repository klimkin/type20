import { expect, test } from "bun:test";
import { compile } from "type20/herolab";
import {
  abilityModifier, abilityScore, activation, add, adjustment, appendDescription, capAt, checks,
  enhancement, floorAt, join, pickOf, records, sequenceOf, signed, skillBonus, when, below, type Action,
} from "type20/pf1";
import { parseXml } from "../tools/xml";
import { adjustments } from "./simulation/adjustments";
import { hero } from "./simulation/expressions";

const label = {id:"pLimit", name:"Limit"};
const skill = skillBonus(pickOf(records.stealth));
const note = appendDescription(join("Stealth ",signed(skill)));
const apply = (...effects: Action[]) => {
  const h = hero(), fields = {pIsOn:1, DescAppend:""};
  h.sheet.skStealth = 4;
  h.sheet.svWill = 0;
  adjustments(compile(adjustment({...label, effects})))(label.id, fields, { hero: h, modifiers:{aCHA:3} });
  return { sheet:h.sheet, text:fields.DescAppend };
};

test("an external cap follows the entire sequence, including its last read", () => {
  const chain = sequenceOf(add(skill, 3), add(checks.will, skill));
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
  expect(apply(note, when(below(checks.will, 1), raise)).text).toBe("{br}Stealth +7");
});

test("a note tests its own guard at its sequence step and displays the final value", () => {
  const raise = add(skill, abilityModifier("CHA"));
  const guarded = when(below(skill, 6), appendDescription("Quiet"));
  expect(apply(sequenceOf(raise, guarded)).text).toBe("");
  expect(apply(sequenceOf(guarded, raise)).text).toBe("{br}Quiet");
  expect(apply(when(below(skill, 6), sequenceOf(note, add(skill, 3)))).text).toBe("{br}Stealth +7");
});

test("separate references to one description preserve the order of appended text", () => {
  const effects = [
    appendDescription(signed(abilityModifier("CHA")), pickOf(records.stealth)),
    appendDescription("second", pickOf(records.stealth)),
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
  expect(() => apply(capAt(skill, 5), floorAt(skill, 8))).toThrow(/pLimit[^]*fixed floor 8 exceeds cap 5/);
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
