import { node } from "../src/adjustment/nodes";
import { expect, test } from "bun:test";
import { compile } from "type20/herolab";
import { pathfinder } from "./simulation/pathfinder";
import {
  all, any, bonusOf, abilityModifier, abilityScore, activation, activations, counter, equal, add, adjustment, below, capAt, checks, choose,
  damageType, floorAt, forEach, hero, keen, matches, multiply, pickOf, skills, sequenceOf,
  set, skillBonus, title, weaponBonus, when, where, record, components, type Action,
} from "type20/pf1";

const base = { id:"pConflict", name:"Conflict" };
const skill = skillBonus(pickOf(skills.stealth));
const build = (...effects: Action[]) => compile(adjustment({ ...base, effects }));
const read = add(checks.will,bonusOf(skill));
const raise = add(skill,1);

function rejected(a: Action, b: Action, error: RegExp) {
  expect(() => build(a, b)).toThrow(error);
  expect(() => build(b, a)).toThrow(error);
}

test("diagnostics describe both declarations, including nested conditions and selection filters", () => {
  rejected(raise,read,/Conflict[^]*(?=.*Stealth)(?=.*Will).*sequenceOf/);
  rejected(set(skill, 2),raise,/assignment/);
  rejected(multiply(skill, 2),raise,/multiplication/);
  rejected(multiply(skill, 2),capAt(skill, 4),/multiplication/);
  rejected(title("Fallback"),title("Override"),/sets the title.*sets the title/);
  const sharp = {type:"weapon", group:"Helper", tag:"Keen"} as const;
  const change = forEach(hero.weapons, w => [keen(w)]);
  rejected(change, forEach(where(hero.weapons, sharp), w => [add(weaponBonus(w),1)]), /Keen.*sequenceOf/);
  rejected(change, forEach(hero.weapons,w => [when(matches(w,sharp),raise)]), /Keen.*sequenceOf/);
  rejected(forEach(hero.weapons,w => damageType(w,"piercing","replace")),
    forEach(hero.weapons,w => damageType(w,"slashing","replace")),/removal conflicts/);
});

test("only outside limits can follow a sequence that reads or limits their field", () => {
  const chain = sequenceOf(capAt(skill, 7), add(checks.attack, 1));
  rejected(chain, raise,/outside change/);
  rejected(sequenceOf(read, add(checks.attack,1)), raise,/reads Stealth/);
  expect(() => build(chain, capAt(skill, 4))).not.toThrow();
  expect(() => build(multiply(skill,2), multiply(skill,3))).not.toThrow();
});

test("a limit needs a shared sequence step boundary with another change", () => {
  const extra = add(checks.reflex, 1);
  const condition = below(bonusOf(checks.attack), 3);
  const change = sequenceOf(add(skill, 3), extra);
  for (const bound of [capAt(skill, 5), floorAt(skill, 5)]) {
    const limited = sequenceOf(bound, add(checks.will, 1));
    rejected(limited, change, /outside change.*sequenceOf/);
    for (const effects of [[bound, raise], [raise, bound]]) {
      expect(() => build(sequenceOf(when(condition, ...effects), extra))).toThrow(/outside change.*sequenceOf/);
    }
    expect(() => build(sequenceOf(limited, change))).not.toThrow();
    expect(() => build(sequenceOf(when(condition, sequenceOf(bound, raise)), extra))).not.toThrow();
  }
});

test("two weapon choices can refer to one weapon and need ordered replacements", () => {
  const left = choose(hero.weapons), right = choose(hero.weapons);
  const replacements = [...damageType(left, "slashing", "replace"), ...damageType(right, "piercing", "replace")];
  const weapons = (effects: Action[]) => compile(adjustment({ ...base, inputs: [left, right], effects }));
  expect(() => weapons(replacements)).toThrow(/removal conflicts/);
  expect(() => weapons([sequenceOf(...replacements)])).not.toThrow();
});

test("all six abilities reject operations on the score that would modify its bonus field", () => {
  for (const key of ["STR","DEX","CON","INT","WIS","CHA"] as const) {
    const stat = abilityScore(key);
    for (const op of [capAt,floorAt,set,multiply]) {
      // @ts-expect-error docs/semantics.md permits only additions to ability scores.
      const change = op(stat, 2);
      expect(() => build(change)).toThrow("Ability scores only accept additions");
      expect(() => build(sequenceOf(add(stat, 1), change))).toThrow("Ability scores only accept additions");
    }
  }
});

test("parent and activation cannot silently observe different bonuses", () => {
  const change = add(skill, abilityModifier("CHA"));
  for (const [parent, child] of [[change,read], [read,change]] as const) {
    expect(() => compile(adjustment({ ...base, effects:[parent],
      grants:[activation({id:"aScout", name:"Scout", effects:[child]})],
    }))).toThrow(/Conflict[^]*activation Scout.*Stealth.*separate groups/);
  }
});

// docs/semantics.md: two assignments are ambiguous whenever both can run.
// Enumerate counter values independently of how the compiler proves exclusion.
test("assignment guards cannot hide an overlapping counter value", () => {
  const n = counter({ min: 1, max: 3 });
  for (const value of [1, 2, 3]) {
    const first = when(equal(n, value), set(skill, 4));
    for (const test of [equal(n, value), equal(value, n), below(n, value + 1)]) {
      const second = when(test, set(skill, 7));
      for (const effects of [[first, second], [second, first]])
        expect(() => compile(adjustment({ ...base, inputs: [n], effects }))).toThrow(/Stealth.*assignment/);
    }
  }
});

test("only distinct profiles exclude one another's assignments", () => {
  const a = { id: "tFirst", name: "First", effects: [set(skill, 4)] };
  const b = { id: "tOther", name: "Other", effects: [set(skill, 7)] };
  expect(() => compile(adjustment({ ...base, profiles: [a,b] }))).not.toThrow();
  expect(() => compile(adjustment({ ...base, profiles: [
    { ...a, effects: [...a.effects, ...b.effects] },
  ] }))).toThrow(/Stealth.*assignment/);
});

// docs/semantics.md: compatible limits compose and run after ordinary additions.
test("a conditional cap includes additions outside its guard", () => {
  const will = checks.will;
  const change = when(equal(1, 1), capAt(will, 5), add(will, 1));
  const total = (...effects: Action[]) => pathfinder(build(...effects))(
    {}, { id: base.id, fields: { pIsOn: 1 } }).totals.svWill;
  for (const pair of [[floorAt(will, 3), floorAt(will, 5)], [floorAt(will, 5), capAt(will, 5)]]) {
    expect(total(...pair)).toBe(5);
    expect(total(...pair.reverse())).toBe(5);
  }
  // Start at 4 so that a premature cap would leave 7.
  expect(total(add(will, 4), change, add(will, 2))).toBe(5);
  expect(total(add(will, 2), change, add(will, 4))).toBe(5);
});

test("exclusive counter values require the same runtime owner", () => {
  const amount = counter({ min: 1, max: 2 });
  const first = when(equal(amount, 1), raise), second = when(equal(amount, 2), read);
  const left = { id: "aFirst", name: "First", effects: [first] };
  const right = { id: "aSecond", name: "Second", effects: [second] };
  const a = activation({ ...left, amount }), b = activation({ ...right, amount });
  for (const grants of [[a, b], [b, a]])
    expect(() => compile(adjustment({ ...base, grants }))).toThrow(/Stealth.*separate groups/);
  const instances = [{ label: "A", value: 1 }, { label: "B", value: 2 }];
  const repeated = activations({ ...left, amount, instances, effects: () => [first, second] });
  expect(() => compile(adjustment({ ...base, grants: [repeated] }))).toThrow(/another instance/);
  expect(() => compile(adjustment({ ...base, grants: [activation({ ...left, amount, effects: [first, second] })] })))
    .not.toThrow();
  expect(() => compile(adjustment({ ...base, inputs: [amount], grants: [activation(left), activation(right)] })))
    .not.toThrow();
});

test("equivalent counter guards prove exclusivity only when every branch requires the value", () => {
  const amount = counter({ min: 1, max: 2 });
  const active = equal(1, 1);
  const trial = (other: Action) => compile(adjustment({ ...base, inputs: [amount],
    effects: [when(equal(amount, 1), raise), other] }));
  for (const test of [equal(2, amount), all(active, all(equal(amount, 2), active))])
    expect(() => trial(when(test, read))).not.toThrow();
  expect(() => trial(when(any(active, equal(2, amount)), read))).toThrow(/Stealth/);
});

test("set guards on the same counter exclude both operand orders (docs/semantics.md Conditions)", () => {
  const n = counter({ min: 1, max: 2 });
  for (const compare of [(value: number) => equal(n, value), (value: number) => equal(value, n)]) {
    const a = when(compare(1), set(skill, 4)), b = when(compare(2), set(skill, 7));
    for (const effects of [[a, b], [b, a]])
      expect(() => compile(adjustment({ ...base, inputs: [n], effects }))).not.toThrow();
  }
});

test("parent and activation counters never establish mutual exclusion (docs/semantics.md Conditions)", () => {
  const parent = counter({ min: 1, max: 2 }), child = counter({ min: 1, max: 2 });
  const a = when(equal(parent, 1), set(skill, 4));
  const b = when(equal(2, child), set(skill, 7));
  for (const [effects, granted] of [[[a], [b]], [[b], [a]]] as const)
    expect(() => compile(adjustment({ ...base, inputs: [parent], effects,
      grants: [activation({ id: "aConflict", name: "Conflict", amount: child, effects: granted })] })))
      .toThrow(/assignment.*separate groups/);
});

test("Knowledge group overlap detects its member and leaves Stealth independent (docs/semantics.md)", () => {
  for (const target of [record(components.skills, "skKnowArca"), skills.stealth]) {
    const a = capAt(checks.knowledge, 5), b = add(skillBonus(pickOf(target)), 2);
    for (const effects of [[a, b], [b, a]]) {
      const build = () => compile(adjustment({ ...base, effects }));
      if (target === skills.stealth) expect(build).not.toThrow();
      else expect(build).toThrow(/Knowledge.*limit/);
    }
  }
});


test("marking and unmarking one tag require a sequence (docs/semantics.md Independent effects)", () => {
  const weapon = choose(hero.weapons);
  const mark = keen(weapon);
  const unmark: Action = node({ kind: "unmark", target: weapon, group: "Helper", tag: "Keen", step: "weaponQuality" });
  for (const effects of [[mark, unmark], [unmark, mark]]) {
    expect(() => compile(adjustment({ ...base, inputs: [weapon], effects }))).toThrow(/removal conflicts/);
    expect(() => compile(adjustment({ ...base, inputs: [weapon], effects: [sequenceOf(...effects)] }))).not.toThrow();
  }
});
