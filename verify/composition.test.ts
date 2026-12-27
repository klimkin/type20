import * as fc from "fast-check";
import assert from "node:assert/strict";
import { compile } from "type20/herolab";
import {
  activation, add, adjustment, atLeast, capAt, characterLevel, checks, choose, circumstance, floorAt,
  hero, morale, multiply, sequenceOf, set, skillBonus, when,
} from "type20/pf1";
import { pathfinder } from "../test/simulation/pathfinder";
import { property } from "./property";

const amount = fc.integer({ min: 1, max: 12 });
const skill = fc.constantFrom("skStealth", "skFly");
const common = { id: "pTrain", name: "Training" };
const child = { id: "aFocus", name: "Focus" };

property("chosen skills, activation limits and typed group bonuses compose on one hero", fc.record({
  first: skill, second: skill, a: amount, b: amount, group: amount, member: amount,
  limit: amount, level: amount, minimum: amount, active: fc.boolean(), reverse: fc.boolean(),
  stacking: fc.boolean(), base: fc.integer({ min: -5, max: 7 }),
}), ({ first, second, a, b, group, member, limit, level, minimum, active, reverse, stacking, base }) => {
  const left = choose(hero.skills), right = choose(hero.skills);
  const type = stacking ? circumstance : morale;
  const effects = [add(skillBonus(left), a), capAt(skillBonus(right), limit), add(checks.saves, type(group))];
  const grant = activation({ ...child, effects: [
    when(atLeast(characterLevel, minimum), sequenceOf(add(skillBonus(right), b), add(checks.will, type(member)))),
  ] });
  const run = pathfinder(compile(adjustment({ ...common, inputs: [left, right],
    effects: reverse ? effects.reverse() : effects, grants: [grant] })));
  for (const [on, menus] of [[true, [first, second]], [false, [first, second]], [true, ["", second]], [true, [first]]] as const) {
    const { totals } = run({ level, skills: { skFly: { base }, skStealth: { base } } },
      { id: common.id, fields: { pIsOn: Number(on) }, menus: [...menus] },
      { id: child.id, parent: common.id, fields: { abilActive: Number(active) } });
    const enabled = on && menus.length === 2 && !!menus[0];
    const focused = enabled && active && level >= minimum;
    const extra = focused ? member : 0;
    assert.equal(totals.svWill, !enabled ? 0 : stacking ? group + extra : Math.max(group, extra));
    assert.equal(totals.svFort, enabled ? group : 0);
    for (const id of ["skFly", "skStealth"]) {
      const value = enabled && id === first ? a : 0;
      const change = id === second ? Math.min(limit, value + (focused ? b : 0)) : value;
      assert.equal(totals[id], base + change, id);
    }
  }
});

property("separate bonus fields cannot escape a limit or a later replacement", fc.record({
  action: fc.constantFrom("floor", "cap", "set", "multiply"), groupFirst: fc.boolean(),
  storage: fc.constantFrom("typed", "group", "both"), value: amount, bound: amount, minimum: amount,
}), ({ action, groupFirst, storage, value, bound, minimum }) => {
  const target = groupFirst ? checks.saves : checks.will;
  const other = storage === "typed" ? target : groupFirst ? checks.will : checks.saves;
  const limit = { floor: floorAt, cap: capAt, set, multiply }[action](target, bound);
  const bonus = when(atLeast(characterLevel, minimum), add(other, storage === "group" ? value : morale(value)));
  for (const pair of [[limit, bonus], [bonus, limit]]) {
    const build = () => compile(adjustment({ ...common, effects: pair }));
    assert.throws(build, /Training .*conflicting effects/);
    const ordered = () => compile(adjustment({ ...common, effects: [sequenceOf(...pair)] }));
    if (pair[0] === limit && (action === "multiply" || action === "set")) {
      const totals = pathfinder(ordered())({ level: minimum }, { id: common.id }).totals;
      assert.equal(totals.svWill, value + (action === "set" ? bound : 0));
    } else assert.throws(ordered, /Training .*conflicting effects/);
  }
  const split = () => compile(adjustment({ ...common, effects: [limit],
    grants: [activation({ ...child, effects: [bonus] })] }));
  assert.throws(split, /Training .*conflicting effects/);
});
