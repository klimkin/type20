import * as fc from "fast-check";
import assert from "node:assert/strict";
import { compile } from "type20/herolab";
import { select } from "type20/core";
import {
  ability, activation, add, adjustment, all, any, appendDescription, catalog, characterLevel,
  checks, choose, effectPools, equal, feat, hero, knowledge, luck, skillBonus, spellAdjustment, text, when, where,
} from "type20/pf1";
import { pathfinder } from "../test/simulation/pathfinder";
import { incompatibilities, saveLayout } from "../tools/save-compatibility";
import { property } from "./property";

const identity = { id: "pStudy", name: "Study" };
const coin = fc.boolean();
const small = fc.integer({ min: 1, max: 6 });
const snapshot = (rule: Parameters<typeof saveLayout>[0]) => ({ trial: saveLayout(rule) });

property("saved skill choices still serve the same levels after a rule edit", fc.record({
  owner: fc.constantFrom("feat", "adjustment", "activation", "ability"),
  level: small, amount: small, swap: coin, rewrite: coin, reorder: coin, rebalance: coin, rename: coin,
}), ({ owner, level, amount, swap, rewrite, reorder, rebalance, rename }) => {
  // The old hero selected two different skills. The first is trained at
  // one level, the second at the next. Test those meanings after reload.
  const saved = ["skFly", "skStealth"];
  const child = { id: "aStudy", name: "Focus" };
  function version(next: boolean) {
    const first = choose(hero.skills), second = choose(hero.skills);
    const inputs = next && swap ? [second, first] as const : [first, second] as const;
    const effects = [first, second].map((menu, index) => {
      const terms = [equal(characterLevel, level + index), equal(characterLevel, 15)];
      if (next && rewrite) terms.reverse();
      return when(all(any(...terms), equal(1, 1)), add(skillBonus(menu), amount + Number(next && rebalance)));
    });
    if (next && reorder) effects.reverse();
    const spec = { ...identity, name: next && rename ? "Revised" : identity.name, inputs };
    if (owner === "feat") return catalog({ name: "Training", records: [feat({ ...spec, effects })] });
    if (owner === "adjustment") return adjustment({ ...spec, effects });
    const grant = owner === "activation" ? activation : ability;
    return adjustment({ ...spec, grants: [grant({ ...child, effects })] });
  }
  const previous = version(false), next = version(true);
  const run = pathfinder(compile(next));
  const trained = [level, level + 1].map(current => {
    const { totals } = run({ level: current, skills: { skFly: { base: 0 }, skStealth: { base: 0 } } },
      { id: identity.id, menus: saved },
      ...owner === "activation" || owner === "ability"
        ? [{ id: child.id, parent: identity.id, fields: { abilActive: 1 } }] : []);
    const winners = saved.filter(id => totals[id] === amount + Number(rebalance));
    assert.equal(winners.length, 1);
    return winners[0];
  });
  const retained = trained.every((id, i) => id === saved[i]);
  assert.equal(retained, !swap);
  assert.equal(incompatibilities(snapshot(previous), snapshot(next)).length === 0, retained);
});

const candidates = fc.constantFrom("skills", "knowledge", "weapons");
const slots = fc.array(candidates, { minLength: 0, maxLength: 2 });
property("every old menu slot keeps its candidate set and owner", fc.record({
  before: slots, after: slots, isFeat: coin, newId: coin, amount: small,
}), ({ before, after, isFeat, newId, amount }) => {
  function version(kinds: typeof before, next: boolean) {
    const menus = kinds.map(kind => kind === "knowledge" ? choose(where(hero.skills, knowledge)) : choose(hero[kind]));
    const inputs = menus.length === 2 ? [menus[0]!, menus[1]!] as const : menus.length ? [menus[0]!] as const : [] as const;
    const spec = { id: next && newId ? "pNew" : identity.id, name: next ? "Revised" : "Study",
      inputs, effects: [add(checks.will, next ? amount : 1)] };
    return snapshot(isFeat ? catalog({ name: "Training", records: [feat(spec)] }) : adjustment(spec));
  }
  const compatible = !newId && before.every((kind, slot) => after[slot] === kind);
  assert.equal(incompatibilities(version(before, false), version(after, true)).length === 0, compatible);
});

property("saved text bindings survive independent edits and detect a moved label", fc.record({
  swap: coin, reorder: coin, level: small, nested: coin,
}), ({ swap, reorder, level, nested }) => {
  function version(next: boolean) {
    const left = text(), right = text();
    const inputs = next && swap ? [right, left] : [left, right];
    const effects = [left, right].map((field, i) =>
      when(any(equal(characterLevel, level + i), equal(characterLevel, 15)), appendDescription(field)));
    if (next && reorder) effects.reverse();
    return snapshot(adjustment({ ...identity, inputs, ...(nested
      ? { grants: [ability({ id: "aStudy", name: "Study", effects })] } : { effects }) }));
  }
  assert.equal(incompatibilities(version(false), version(true)).length === 0, !swap);
});

const buttons = fc.shuffledSubarray(["NORTH", "SOUTH", "WEST", "EAST"], { minLength: 1 });
property("each saved tracker button continues to draw the original choice", fc.record({
  before: buttons, after: buttons, cost: fc.constantFrom(1, 2), changeCost: coin,
}), ({ before, after, cost, changeCost }) => {
  function version(labels: string[], uses: number) {
    const choices = labels.map(input => ({ input, tags: [], effect: luck(1).consumable() }));
    return snapshot(spellAdjustment({
      id: identity.id, source: { name: identity.name }, endWhen: "manual",
      layout: effectPools("Trial", { policy: { cost: uses } }),
      onAdd: [{ target: checks.will, effect: select(choices) }, { target: checks.will, effect: luck(1).consumable() }],
    }));
  }
  const expected = !changeCost && before.every((label, slot) => after[slot] === label);
  const errors = incompatibilities(version(before, cost), version(after, changeCost ? 3 - cost : cost));
  assert.equal(errors.length === 0, expected);
});
