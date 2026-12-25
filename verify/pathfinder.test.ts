import assert from "node:assert/strict";
import * as fc from "fast-check";
import { compile } from "type20/herolab";
import {
  abilityModifier, abilityScore, add, adjustment, atLeast, bonusOf, capAt, checks, competence, counter,
  damageBonus, dodgeBonus, enhancement, floorAt, floorDivide, forEach, hero, join, luck, maximum, minimum,
  morale, multiply, naturalArmorBonus, pickOf, plus, records, sequenceOf, set, signed, skillBonus, title,
  totalOf, weaponBonus, when, type Action,
} from "type20/pf1";
import { pathfinder } from "../test/simulation/pathfinder";
import { reference } from "../test/simulation/reference";
import { property } from "./property";

const n = fc.integer({ min: -10, max: 10 });
const input = fc.record({ will: n, stealth: n, value: n });
const identity = { id: "pCompare", name: "Compare" };
const control = counter();
const stealth = skillBonus(pickOf(records.stealth));
const targets = { will: checks.will, saves: checks.saves, reflex: checks.reflex, stealth, skills: checks.skills };

// The expected side consumes public actions and starting values only. The
// simulator sees compiled XML, record switches and native character fields.
function compare(effects: Action[], data: { will: number; stealth: number; value: number }) {
  const { will, stealth: base, value } = data;
  const label = title(join(signed(totalOf(checks.will)), "/", signed(totalOf(stealth))));
  const rule = adjustment({ ...identity, inputs: [control], effects: [...effects, label] });
  const run = pathfinder(compile(rule));
  for (const enabled of [true, false]) {
    const expected = reference(effects, {
      checks: { svWill: { base: will }, svRef: { base: 0 }, svFort: { base: 0 }, skStealth: { base } },
      counter: value, enabled,
    });
    const result = run({ saves: { svWill: will }, skills: { skStealth: { base } } },
      { id: identity.id, fields: { pAdjust: value, pIsOn: Number(enabled) } });
    for (const target of Object.keys(expected.totals)) {
      assert.equal(result.hero.sheet[target], expected.fields[target], target + " additive field");
      assert.equal(result.totals[target], expected.totals[target], target + " final total");
    }
    const sign = (v: number) => v >= 0 ? "+" + v : String(v);
    assert.equal(result.entries[identity.id]!.livename, enabled
      ? sign(expected.totals.svWill!) + "/" + sign(expected.totals.skStealth!) : undefined);
  }
}

const contribution = fc.record({
  target: fc.constantFrom("will", "reflex", "saves", "skills", "stealth"),
  type: fc.constantFrom("plain", "luck", "morale", "competence"),
  offset: n, threshold: fc.option(n),
});

property("shuffled contributions match independent save and skill totals",
  fc.tuple(input, fc.array(contribution, { minLength: 1, maxLength: 7 })), ([data, parts]) => {
    const effects = parts.map(({ target, type, offset, threshold }) => {
      const value = plus(control, offset);
      const action = add(targets[target], { plain: value, luck: luck(value), morale: morale(value),
        competence: competence(value) }[type]);
      return threshold === null ? action : when(atLeast(control, threshold), action);
    });
    compare(effects, data);
    if (effects.length > 1) compare(effects.reverse(), data);
  });

const operation = fc.record({
  kind: fc.constantFrom("add", "set", "multiply", "cap", "floor", "copy", "conditional"),
  amount: n, threshold: n,
});
property("ordered arithmetic, reads and conditions match direct evaluation",
  fc.tuple(input, fc.array(operation, { minLength: 2, maxLength: 8 })), ([data, parts]) => {
    const steps = parts.map(({kind, amount, threshold}) => {
      switch (kind) {
        case "add": return add(stealth, plus(control, amount));
        case "set": return set(stealth, amount);
        case "multiply": return multiply(stealth, amount);
        case "cap": return capAt(stealth, maximum(control, amount));
        case "floor": return floorAt(stealth, minimum(control, amount));
        case "copy": return add(checks.will, floorDivide(bonusOf(stealth), 2));
        case "conditional": return when(atLeast(bonusOf(stealth), threshold), add(checks.reflex, amount));
      }
    });
    compare([sequenceOf(...steps)], data);
  });

// This rule is invariant across trials. Parse it once and vary only the hero.
const combat = adjustment({ ...identity, effects: [
  add(checks.attack, abilityModifier("CHA")), add(abilityScore("CHA"), enhancement(2)),
  add(naturalArmorBonus, maximum(0, abilityModifier("CON"))), add(dodgeBonus, 2),
  add(damageBonus, 1), forEach(hero.weapons, w => [add(weaponBonus(w), 2)]),
] });
const runCombat = pathfinder(compile(combat));
const score = fc.integer({ min: 6, max: 24 });
property("a final modifier can follow a score change but cannot precede it in a sequence",
  fc.record({ ability: fc.constantFrom("STR", "DEX", "CON", "INT", "WIS", "CHA"), initial: score,
    increase: fc.integer({ min: 1, max: 8 }), typed: fc.boolean(), order: fc.constantFrom("early", "late", "independent") }),
  ({ ability, initial, increase, typed, order }) => {
    const change = add(abilityScore(ability), typed ? enhancement(increase) : increase);
    const use = add(checks.attack, abilityModifier(ability));
    const effects = order === "independent" ? [use, change] :
      [order === "early" ? sequenceOf(use, change) : sequenceOf(change, use)];
    const build = () => compile(adjustment({ ...identity, effects }));
    if (order === "early") {
      assert.throws(build, /step 2.*ability score bonuses/);
      return;
    }
    const result = pathfinder(build())({ scores: { ["a" + ability]: initial } }, { id: identity.id });
    assert.equal(result.totals.Attack, Math.floor((initial + increase - 10) / 2));
  });

property("scores, AC and weapon changes follow phase boundaries and switches",
  fc.record({ cha: score, con: score, str: score, enabled: fc.boolean(), attack: n, damage: n }),
  ({ cha, con, str, enabled, attack, damage }) => {
    const on = Number(enabled);
    const result = runCombat({ scores: { aCHA: cha, aCON: con, aSTR: str }, weapons: {
      sword: { attack, damage, attackAbility: "aSTR", damageAbility: "aSTR" },
    } }, { id: identity.id, fields: { pIsOn: on } });
    const strength = Math.floor((str - 10) / 2);
    const natural = on * Math.max(0, Math.floor((con - 10) / 2));
    const expectedAttack = on * Math.floor((cha + 2 - 10) / 2);
    assert.equal(result.scores.aCHA, cha + 2 * on);
    assert.equal(result.totals.ac, 10 + natural + 2 * on);
    assert.equal(result.totals.touch, 10 + 2 * on);
    assert.equal(result.totals.flatFooted, 10 + natural);
    assert.deepEqual(result.weapons.sword, {
      attack: attack + strength + expectedAttack + 2 * on, damage: damage + strength + 3 * on,
    });
  });
