import { expect, test } from "bun:test";
import { compile } from "type20/herolab";
import { add, adjustment, fighterGroup, maneuverBonus, maneuverDefense, weaponProficiency, type Action } from "type20/pf1";

const generate = (...effects: Action[]) => compile(adjustment({ id: "pTest", name: "Test", effects }));

test("maneuver bonuses separate attack from defense", () => {
  const xml = generate(add(maneuverBonus("grapple"), 2), add(maneuverDefense("trip"), 4));
  expect(xml).toContain("hero.child[manGrapple].field[manCMB].value += 2");
  expect(xml).toContain("hero.child[manTrip].field[manCMD].value += 4");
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
