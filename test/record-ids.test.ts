import { expect, test } from "bun:test";
import { compile, dataFile } from "type20/herolab";
import * as pf from "type20/pf1";
import { parseXml } from "../tools/xml";
import { pathfinder } from "./simulation/pathfinder";

const identity = { id: "pTrial", name: "Trial" };
const long = "fT20LongABCDEFGHI";

test("the live 17-character feat is granted once and both predicates see it", () => {
  const gift = pf.feat({ id: long, name: "Training", effects: [
    pf.add(pf.checks.saves, pf.circumstance(2)), pf.add(pf.checks.saves, pf.morale(2)),
  ] });
  const owner = pf.feat({ ...identity, grants: [gift], effects: [
    pf.when(pf.hasRecord(gift), pf.add(pf.checks.will, pf.circumstance(3))),
    pf.when(pf.hasFeat(gift), pf.add(pf.checks.reflex, pf.morale(3))),
    pf.when(pf.hasRecord(pf.archetypes.firstWorldCaller), pf.add(pf.checks.fortitude, 10)),
  ] });
  const xml = compile(pf.catalog({ name: "Trial", records: [owner, gift] }));
  expect(parseXml(xml).one("thing", { id: identity.id }).one("bootstrap").attr("thing")).toBe(long);
  // The simulator requires explicit entries for the two picks.
  const run = pathfinder(xml);
  expect(run({}, { id: identity.id }, { id: long }).totals).toMatchObject({ svFort: 4, svRef: 5, svWill: 7 });
});

test("record definitions, menu tags and references share the Hero Lab ID limit", () => {
  for (const length of [10, 11, 17, 18, 19, 20, 21]) {
    const id = long.padEnd(length, "Z").slice(0, length);
    const ref = pf.record(pf.components.feats, id);
    const weapon = pf.choose(pf.where(pf.hero.weapons, pf.melee));
    const catalog = (record: pf.CatalogRecord) => compile(pf.catalog({ name: "Trial", records: [record] }));
    for (const build of [
      () => catalog(pf.feat({ ...identity, id })),
      () => catalog(pf.feat({ ...identity, replaces: ref })),
      () => catalog(pf.feat({ ...identity, grants: [ref] })),
      () => compile(pf.adjustment({ ...identity, grants: [ref] })),
      () => compile(pf.adjustment({ ...identity, id, effects: [pf.title("Active")] })),
      // docs/adjustments.md, live profile and filtered menu trials.
      () => compile(pf.adjustment({ ...identity, id, profiles: [
        { id: "tTrial", name: "Trial", effects: [pf.add(pf.checks.reflex, 1)] },
      ] })),
      () => compile(pf.adjustment({ ...identity, id, inputs: [weapon], effects: [pf.add(pf.weaponBonus(weapon), 1)] })),
      () => compile(pf.adjustment({ ...identity, effects: [pf.when(pf.hasRecord(ref), pf.title("Found"))] })),
      () => compile(pf.adjustment({ ...identity, effects: [pf.when(pf.hasFeat(ref), pf.title("Found"))] })),
      () => compile(dataFile("Trial", [["thing", { ...identity, compset: "Feat" }, ["bootstrap", { thing: id }]]])),
    ]) {
      if (length <= 17) expect(build()).toContain(id);
      else expect(build).toThrow(/17 characters/);
    }
  }
});
