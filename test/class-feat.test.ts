import { expect, test } from "bun:test";
import { compile } from "type20/herolab";
import { add, catalog, checks, classes, classFeat, feat, feats, racialAbility, skills } from "type20/pf1";
import { parseXml } from "../tools/xml";
import { granted } from "./simulation/adjustments";
import { pathfinder } from "./simulation/pathfinder";

const training = feat({ id: "fTraining", name: "Training", effects: [add(checks.will, 1)] });
const spec = { id: "mTraining", class: classes.cleric, feat: training };

// A level 1 cleric kept the ordinary feat slot and got exactly one grant
// through level 3, including when multiclassed (docs/metamagic.md).
test("an automatic feat follows class membership once per hero", () => {
  const records = classFeat(spec);
  const doc = parseXml(compile(catalog({ name: "Training", records })));
  const grants = doc.all("thing").flatMap(t => t.all("bootstrap"));
  function received(...tags: string[]) {
    return grants.filter(g => granted(g.one("containerreq").text, tags)).map(g => g.attr("thing"));
  }
  expect(received()).toEqual([]);
  expect(received("Classes.Druid")).toEqual([]);
  expect(received("Classes.Cleric")).toEqual(["fTraining"]);
  expect(received("Classes.Druid", "Classes.Cleric", "Classes.Cleric", "Classes.Cleric")).toEqual(["fTraining"]);
  const gift = doc.one("thing", { id: "fTraining", compset: "Feat" });
  expect(gift.all("eval").length).toBeGreaterThan(0);
  expect(gift.one("tag", { group: "Helper" }).attr("tag")).toBe("Helper");
  expect(grants[0]!.one("containerreq").attributes).toMatchObject({ phase: "First", priority: "500" });
  const ordinary = parseXml(compile(catalog({ name: "Ordinary", records: [training] })));
  expect(ordinary.one("thing").all("tag").some(t => t.attr("tag") === "Helper")).toBe(false);
});

// The shared training rule grants +3 Reflex once to clerics or druids.
// See docs/metamagic.md for the live compiler check.
test("one training grant covers either class and a hero with both", () => {
  const gift = feat({ id: "fJoint", name: "Joint training", effects: [add(checks.reflex, 3)] });
  const records = classFeat({ id: "mJoint", classes: [classes.cleric, classes.druid], feat: gift });
  const xml = compile(catalog({ name: "Training", records }));
  const run = pathfinder(xml);
  const grants = parseXml(xml).all("thing").flatMap(t => t.all("bootstrap"));
  expect(grants).toHaveLength(1);
  function reflex(...tags: string[]) {
    const entries = grants.filter(g => granted(g.one("containerreq").text, tags))
      .map(g => ({ id: g.attr("thing") }));
    return run({ saves: { svRef: 1 } }, ...entries).totals.svRef;
  }
  expect(reflex()).toBe(1);
  expect(reflex("Classes.Rogue")).toBe(1);
  expect(reflex("Classes.Cleric")).toBe(4);
  expect(reflex("Classes.Druid")).toBe(4);
  expect(reflex("Classes.Druid", "Classes.Cleric", "Classes.Druid")).toBe(4);
});

test("grant lists are nonempty, exclusive and validate every class in direct builds", () => {
  const base = { id: "mShared", feat: training };
  // @ts-expect-error An empty literal grants to nobody.
  expect(() => classFeat({ ...base, classes: [] })).toThrow(/at least one/);
  const computed = [classes.cleric, classes.druid].filter(() => false);
  expect(() => classFeat({ ...base, classes: computed })).toThrow(/at least one/);
  // @ts-expect-error Choose one form.
  expect(() => classFeat({ ...spec, classes: [classes.druid] })).toThrow(/either class or classes/);
  // @ts-expect-error Each entry must describe a class.
  expect(() => classFeat({ ...base, classes: [classes.cleric, skills.fly] })).toThrow(/class reference/);
  // @ts-expect-error A granting class is required.
  expect(() => classFeat(base)).toThrow(/at least one/);
});

// The earlier multiclass rogue trial confirmed the level tag (docs/property-testing.md).
test("other class grants use the selected class and preserve the feat's source", () => {
  const gift = feat({ id: "fScout", name: "Scout", sources: [{ source: "ScoutBook" }] });
  const records = classFeat({ id: "mScout", class: classes.rogue, feat: gift });
  const doc = parseXml(compile(catalog({ name: "Scouting", records })));
  const rule = doc.one("thing", { compset: "Mechanics" });
  expect(rule.one("usesource").attr("source")).toBe("ScoutBook");
  const condition = rule.one("bootstrap").one("containerreq").text;
  expect(granted(condition, ["Classes.Rogue"])).toBe(true);
  expect(granted(condition, ["Classes.Cleric"])).toBe(false);
});

test("a class grant needs an authored feat and a known class", () => {
  // @ts-expect-error Cannot hide a stock feat from the manual chooser.
  expect(() => classFeat({ ...spec, feat: feats.rapidShot })).toThrow(/authored feat/);
  const ability = racialAbility({ id: "xSenses", name: "Senses" });
  // @ts-expect-error An ability isn't a feat.
  expect(() => classFeat({ ...spec, feat: ability })).toThrow(/feat reference/);
  // @ts-expect-error A skill isn't a class.
  expect(() => classFeat({ ...spec, class: skills.fly })).toThrow(/class reference/);
  // @ts-expect-error A class helper alone does not establish a level tag.
  expect(() => classFeat({ ...spec, class: classes.unchainedBarbarian })).toThrow(/granting class/);
  // @ts-expect-error Direct builds reject misspelled options.
  expect(() => classFeat({ ...spec, levels: 3 })).toThrow(/levels/);
});
