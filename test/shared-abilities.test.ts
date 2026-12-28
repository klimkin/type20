import { expect, test } from "bun:test";
import { compile } from "type20/herolab";
import enchantments from "../examples/advanced/outfitter";
import { add, adjustment, catalog, checks, counter, feat } from "type20/pf1";
import shared from "../examples/shared-abilities";
import gear from "../examples/gear";
import patrol from "../examples/river-patrol";
import { pathfinder, type Entry } from "./simulation/pathfinder";
import { script, valid } from "./simulation/script";
import { hero } from "./simulation/expressions";
import { parseXml } from "../tools/xml";

const document = parseXml(compile(shared));
const hasTag = (id: string, group: string, tag: string) => document.one("thing", { id })
  .all("tag").some(value => value.attr("group") === group && value.attr("tag") === tag);

test("Scout and Watch keep their Focus switches and daily trackers independent", () => {
  // examples/shared-abilities.ts and docs/adjustments.md, shared abilities belong to each granting parent.
  const run = pathfinder(compile(shared));
  function granted(parent: string, active: number, used: number): Entry[] {
    const grants = document.one("thing", { id: parent }).all("bootstrap");
    return [{ id: parent }, ...grants.map(grant => {
      const id = grant.attr("thing");
      const fields: Entry["fields"] = id === "aT20Focus" ? { abilActive: active } : id === "tT20Focus" ? { trkUsed: used } : {};
      return { id, parent, instance: parent + "." + id, fields };
    })];
  }
  const base = { initiative: 3, skills: { skPercep: { base: 2 } } };
  for (const scoutOn of [0, 1]) for (const watchOn of [0, 1]) {
    const solo = run(base, ...granted("pT20Scout", scoutOn, 0));
    expect(solo.totals.skPercep).toBe(3);
    expect(solo.totals.Initiative).toBe(3 + 2 * scoutOn);
    expect(solo.entries["pT20Scout.tT20Focus"]).toMatchObject({ trkUsed: 0, trkMax: 3 });

    // Replay independent spending from saved entries. Classic handles the daily reset.
    for (const [scoutSpent, watchSpent] of [[1, 0], [0, 1], [1, 2]] as const) {
      const both = run(base, ...granted("pT20Scout", scoutOn, scoutSpent), ...granted("pT20Watch", watchOn, watchSpent));
      expect(both.totals.skPercep).toBe(3);
      expect(both.totals.Initiative).toBe(3 + 2 * scoutOn + 2 * watchOn);
      expect(both.entries["pT20Scout.tT20Focus"]).toMatchObject({ trkUsed: scoutSpent, trkMax: 3 });
      expect(both.entries["pT20Watch.tT20Focus"]).toMatchObject({ trkUsed: watchSpent, trkMax: 3 });
    }
  }
  for (const id of ["aT20Focus", "tT20Focus"])
    expect(document.one("thing", { id }).attributes.uniqueness).toBeUndefined();
});

test("Scout and Watch require either Perception or Survival, including both", () => {
  // examples/shared-abilities.ts, 'Requires Perception or Survival.'
  for (const parent of shared) {
    const prereq = document.one("thing", { id: parent.id }).one("prereq");
    expect(prereq.attr("message")).toBe("Requires Perception or Survival.");
    for (const skills of [[], ["skPercep"], ["skSurvival"], ["skPercep", "skSurvival"]]) {
      const character = hero();
      for (const skill of skills) character.sheet[skill] = 0;
      expect(valid(prereq.one("validate").text, {}, { hero: character })).toBe(skills.length > 0);
    }
  }
});

test("only Focus is activated, and its three daily uses have their own tracker", () => {
  // docs/property-testing.md, Shared abilities and controls, live Classic 8.9h / Pathfinder 14.19.
  expect(hasTag("aT20Aware", "Helper", "ShowSpec")).toBe(true);
  expect(hasTag("aT20Aware", "User", "Activation")).toBe(false);
  expect(hasTag("aT20Focus", "User", "Activation")).toBe(true);
  const tracker = document.one("thing", { id: "tT20Focus" });
  expect(tracker.attr("compset")).toBe("Tracker");
  expect(tracker.one("fieldval", { field: "trkMax" }).attr("value")).toBe("3");
  expect(hasTag("tT20Focus", "Usage", "Day")).toBe(true);
  expect(hasTag("tT20Focus", "User", "Tracker")).toBe(true);
});

test("only feats with a switch or daily uses are exposed for use in play", () => {
  // docs/property-testing.md, Shared abilities and controls, observed feat listings.
  const effects = [add(checks.will, 1)];
  const xml = parseXml(compile(catalog({ name: "Feat controls", records: [
    feat({ id: "fSwitch", name: "Switch", toggle: true, effects }),
    feat({ id: "fDaily", name: "Daily", uses: { count: 3, per: "day" }, effects }),
    feat({ id: "fPlain", name: "Plain", effects }),
  ] })));
  for (const [id, tags] of [
    ["fSwitch", ["Helper.ShowSpec", "User.Activation"]],
    ["fDaily", ["Helper.ShowSpec", "User.Tracker", "Usage.Day"]],
    ["fPlain", []],
  ] as const) {
    const actual = xml.one("thing", { id }).all("tag").map(tag => tag.attr("group") + "." + tag.attr("tag"));
    expect(actual).toEqual([...tags]);
  }
});

test("an adjustment hides increment controls unless it declares a counter", () => {
  // docs/property-testing.md, Shared abilities and controls, fixed adjustment vs AAA Count.
  const xml = parseXml(compile([
    adjustment({ id: "pFixed", name: "Fixed", effects: [add(checks.reflex, 2)] }),
    adjustment({ id: "pCount", name: "Count", inputs: [counter({ min: 0, max: 9, initial: 0 })], effects: [add(checks.reflex, 2)] }),
  ]));
  expect(xml.one("thing", { id: "pFixed" }).one("tag", { group: "Helper", tag: "NoIncr" }).attributes.tag).toBe("NoIncr");
  expect(xml.one("thing", { id: "pCount" }).all("tag")).toEqual([]);
  expect(xml.one("thing", { id: "pCount" }).one("fieldval", { field: "pAdjust" }).attr("value")).toBe("0");
});

test("the outfit and its furs produce one combined note, then the outfit's own note", () => {
  // examples/gear.ts, Cold weather outfit +5 and Furs supplement +2.
  const run = pathfinder(compile(gear));
  for (const [furs, amount] of [[1, 7], [0, 5]] as const) {
    const result = run({}, { id: "gT20Cold", fields: { gIsEquip: 1 } }, { id: "gT20Furs", fields: { gIsEquip: furs } });
    expect(result.notes).toEqual([{ target: "svFort", text: `+${amount} circumstance bonus vs. cold weather`, source: "Cold weather outfit" }]);
    expect(result.totals.svFort).toBe(0);
  }
});

test("the belt and gloves occupy their named slots and a custom magic item is wondrous", () => {
  // examples/gear.ts gives the belt a waist slot; examples/river-patrol.ts gives the gloves a hands slot.
  const belt = parseXml(compile(gear)).one("thing", { id: "ioT20Belt" });
  const gloves = parseXml(compile(patrol)).one("thing", { id: "ioPatRope" });
  expect(belt.one("tag", { group: "Hero" }).attr("tag")).toBe("EqpWaist");
  expect(gloves.one("tag", { group: "Hero" }).attr("tag")).toBe("EqpHand");
  // Outfitter offers both the default headband and a belt in its slot picker.
  const item = parseXml(compile(enchantments)).one("thing", { id: "ioPatStat" });
  const initialize = script(item.one("eval", { phase: "First" }).text, "First",item.procedures);
  for (const [id, expected] of [["isEqpHBand", "Hero.EqpHBand"], ["isEqpWaist", "Hero.EqpWaist"]] as const) {
    const tags: string[] = [];
    initialize({}, { tags, menus: { usrChosen4: { id } } });
    expect(tags).toEqual([expected]);
  }
  const tags: string[] = [];
  initialize({}, { tags });
  expect(tags).toEqual([]);
  expect(item.attr("compset")).toBe("Wondrous");
  expect(item.one("tag", { group: "gType" }).attr("tag")).toBe("Wonder");
});
