import * as fc from "fast-check";
import assert from "node:assert/strict";
import { compile } from "type20/herolab";
import * as pf from "type20/pf1";
import { explain } from "../src/explain";
import { pathfinder, type Entry } from "../test/simulation/pathfinder";
import { property } from "./property";

const amount = fc.integer({ min: 1, max: 9 });
const owner = { id: "xScout", name: "Scout" };
const render = (record: pf.CatalogRecord) => compile(pf.catalog({ name: "Trial", records: [record] }));

property("equipped gear, active abilities, feats and adjustments agree on shared effects", fc.record({
  extra: amount, group: amount, value: amount, base: fc.integer({ min: -9, max: 9 }),
  type: fc.constantFrom("morale", "circumstance", "luck"),
}), ({ extra, group, value, base, type }) => {
  const bonus = (n: number) => type === "morale" ? pf.morale(n) : type === "luck" ? pf.luck(n) : pf.circumstance(n);
  const spec = { ...owner, effects: [
    pf.add(pf.checks.will, extra), pf.add(pf.checks.saves, bonus(group)), pf.add(pf.checks.will, bonus(value)),
  ] };
  const worn = { id: owner.id, fields: { gIsEquip: 1 } };
  const activeRecord = { id: owner.id };
  const ability = { ...activeRecord, tags: ["Helper.SpcDisable"] };
  const trials = [
    [compile(pf.adjustment(spec)), activeRecord, { ...activeRecord, fields: { pIsOn: 0 } }],
    [render(pf.feat(spec)), activeRecord, { ...activeRecord, tags: ["Helper.FtDisable"] }],
    [render(pf.racialAbility(spec)), activeRecord, ability],
    [render(pf.classAbility({ ...spec, optionFor: [pf.classes.ranger] })), activeRecord, ability],
    [render(pf.wondrousItem({ ...spec, slot: "neck" })), worn, { id: owner.id }],
    [render(pf.gear({ ...spec, cost: 1, weight: 1 })), worn, { id: owner.id }],
  ] satisfies [string, Entry, Entry][];
  const expected = base + extra + (type === "circumstance" ? group + value : Math.max(group, value));
  for (const [xml, active, inactive] of trials) {
    const run = pathfinder(xml);
    const hero = { saves: { svWill: base } };
    const on = run(hero, active).totals;
    assert.equal(on.svWill, expected);
    assert.equal(on.svRef, group);
    assert.equal(run(hero, inactive).totals.svWill, base);
  }
});

property("the same feat has the same presence and game name through every reference", fc.record({
  length: fc.integer({ min: 3, max: 17 }), n: amount, useMacro: fc.boolean(), suffix: amount,
}), ({ length, n, useMacro, suffix }) => {
  const id = ("f" + suffix).padEnd(length, "X");
  const name = "Quiet Step " + suffix;
  const feat = pf.feat({ id, name });
  const gift = render(feat);
  const condition = useMacro ? pf.hasFeat : pf.hasRecord;
  for (const ref of [feat, pf.catalogRef(feat), pf.record(pf.components.feats, id, name)]) {
    const rule = pf.adjustment({ ...owner, effects: [pf.when(condition(ref), pf.add(pf.checks.will, n))] });
    const report = explain(rule);
    assert.ok(report.includes(name) && !report.includes(id), report);
    const run = pathfinder(compile(rule), gift);
    assert.equal(run({}, { id: owner.id }).totals.svWill, 0);
    assert.equal(run({}, { id: owner.id }, { id }).totals.svWill, n);
  }
});
