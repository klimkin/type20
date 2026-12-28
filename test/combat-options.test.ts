import { expect, test } from "bun:test";
import { compile } from "type20/herolab";
import { add, adjustment, components, fighterGroup, maneuverBonus, maneuverDefense, weaponProficiency, type Action } from "type20/pf1";

const generate = (...effects: Action[]) => compile(adjustment({ id: "pTest", name: "Test", effects }));

test("each combat maneuver reaches its own native attack and defense fields", () => {
  // Native record IDs are part of the Hero Lab interface.
  for (const [maneuver, id] of [
    ["bullRush", "manBullRus"], ["dirtyTrick", "manDirtTri"], ["disarm", "manDisarm"],
    ["drag", "manDrag"], ["grapple", "manGrapple"], ["overrun", "manOverrun"],
    ["reposition", "manReposit"], ["steal", "manSteal"], ["sunder", "manSunder"], ["trip", "manTrip"],
  ] as const) {
    const xml = generate(add(maneuverBonus(maneuver), 2), add(maneuverDefense(maneuver), 4));
    expect(xml).toContain("hero.child[" + id + "].field[manCMB].value += 2");
    expect(xml).toContain("hero.child[" + id + "].field[manCMD].value += 4");
  }
});

test("a missing filter cannot grant proficiency with every weapon", () => {
  // @ts-expect-error direct builds can omit the required filter
  expect(() => weaponProficiency()).toThrow(/at least one weapon filter/);
  // @ts-expect-error Untyped callers can still supply malformed actions.
  expect(() => generate({ kind: "proficiency", weapons: components.weapons })).toThrow(/at least one weapon filter/);
});

test("proficiency collects the tags of every matching weapon", () => {
  const xml = generate(weaponProficiency(fighterGroup("crossbows"), { type: "weapon", group: "wProfReq", tag: "Exotic", exclude: true }));
  expect(xml).toContain([
    'foreach thing in BaseWep where "wFtrGroup.Crossbows & !wProfReq.Exotic"',
    "  perform eachthing.pulltags[WepProf.?]",
    "nexteach",
    "perform hero.pushtags[WepProf.?]",
  ].join("\n"));
  expect(xml).toContain('phase="First" priority="20000"');
});
