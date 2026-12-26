import { expect, test } from "bun:test";
import { compile } from "type20/herolab";
import {
  activation, add, adjustment, armorClassBonus, atLeast, below, bonusOf, capAt, checks, choose, competence,
  damageBonus, deflection, dodgeBonus, floorAt, hero, join, morale, multiply,
  pickOf, skills, resistance, sequenceOf, set, signed, skillBonus, title, totalOf, when, type Action,
} from "type20/pf1";
import { adjustments } from "./simulation/adjustments";
import { hero as simulatedHero } from "./simulation/expressions";

const stealth = skillBonus(pickOf(skills.stealth));
const base = { id: "pCheck", name: "Check" };
const build = (...effects: Action[]) => compile(adjustment({ ...base, effects }));

test("numbers, conditions and labels require explicit check reads even without tsc", () => {
  for (const effect of [
    // @ts-expect-error Bare skills are targets.
    add(checks.will, stealth),
    // @ts-expect-error Bare saves are targets.
    when(atLeast(checks.will, 1), add(stealth, 1)),
    // @ts-expect-error Notes must specify what to display.
    title(signed(stealth)),
  ]) expect(() => build(effect)).toThrow(/bonusOf.*totalOf/);
  // @ts-expect-error No individual total for all skills.
  expect(() => totalOf(checks.skills)).toThrow("individual");
  // @ts-expect-error Concentration has no additive field.
  expect(() => bonusOf(checks.concentration)).toThrow("target");
});

test("only explicit additive reads can feed earlier effects", () => {
  const xml = build(sequenceOf(add(stealth, 3), add(checks.will, bonusOf(stealth)), add(stealth, competence(5))));
  expect(xml).toContain("hero.child[svWill].field[Bonus].value += #skillbonus[skStealth]");
  expect(() => build(add(checks.will, totalOf(stealth)))).toThrow(/final total too late/);
  expect(() => build(when(atLeast(totalOf(checks.reflex), 1), add(stealth, 1)))).toThrow(/too late/);
});

test("a calculation or condition must read the additive field before a separate typed change", () => {
  const moraleWill = add(checks.will, morale(4));
  for (const [change, read] of [
    [moraleWill, add(checks.reflex, bonusOf(checks.will))],
    [moraleWill, when(atLeast(bonusOf(checks.will), 4), add(stealth, 1))],
    [add(checks.saves, resistance(2)), add(stealth, bonusOf(checks.will))],
    [add(stealth, competence(5)), add(checks.will, bonusOf(stealth))],
    [add(damageBonus, morale(-2)), add(checks.attack, damageBonus)],
  ] as const) {
    expect(() => build(read, change)).toThrow(/additive field/);
    expect(() => build(change, read)).toThrow(/additive field/);
    expect(() => build(sequenceOf(change, read))).toThrow(/additive field/);
    expect(() => build(sequenceOf(read, change))).not.toThrow();
  }
  expect(() => build(moraleWill, add(stealth, bonusOf(checks.reflex)))).not.toThrow();
  expect(() => build(sequenceOf(add(stealth, 3), add(stealth, competence(5)), add(checks.will, bonusOf(stealth)))))
    .toThrow(/Stealth.*additive field.*competence/);
});

test("a final label cannot read around a typed bonus by moving earlier", () => {
  const change = add(checks.will, morale(4));
  const label = title(signed(bonusOf(checks.will)));
  expect(() => build(sequenceOf(label, change))).toThrow(/Will.*additive field.*morale/);
  expect(() => build(sequenceOf(change, label))).toThrow(/Will.*additive field.*morale/);
  expect(() => build(change, title(signed(totalOf(checks.will))))).not.toThrow();
});

test("display reads use Hero Lab's final individual skill and save totals", () => {
  const xml = build(title(join(signed(totalOf(stealth)), " / ", signed(totalOf(checks.will)))),
    add(stealth, competence(5)), add(checks.saves, 9));
  expect(xml).toMatch(/phase="Render"[^]*skStealth\].field\[skTotal\][^]*svWill\].field\[svTotal\]/);
});

test("neither order nor a sequence can make an individual limit include other fields", () => {
  for (const [bound, change] of [
    [capAt(checks.will, 5), add(checks.saves, 9)],
    [floorAt(stealth, 2), add(checks.skills, -3)],
    [capAt(stealth, 5), add(stealth, competence(9))],
    [capAt(checks.will, 5), add(checks.will, resistance(9))],
    [capAt(armorClassBonus, 5), add(dodgeBonus, deflection(9))],
    [capAt(stealth, 5), add(checks.skills, competence(9))],
  ] as const) {
    expect(() => build(bound, change)).toThrow(/limit/);
    expect(() => build(change, bound)).toThrow(/limit/);
    expect(() => build(sequenceOf(change, bound))).toThrow(/limit/);
  }
  expect(() => build(add(checks.skills, 2), add(stealth, 1), capAt(checks.reflex, 3))).not.toThrow();
  expect(() => build(add(checks.knowledge, 2), capAt(stealth, 3))).not.toThrow();
  const selected = choose(hero.skills);
  expect(() => compile(adjustment({ ...base, inputs: [selected], effects: [
    add(checks.knowledge, 2), capAt(skillBonus(selected), 3),
  ] }))).toThrow(/limit/);
});

test("group limits cannot constrain a separate member field, even with an explicit order", () => {
  for (const [group, member] of [
    [checks.saves, add(checks.will, 9)],
    [checks.saves, add(checks.reflex, morale(9))],
    [checks.skills, add(stealth, 9)],
    [checks.skills, add(checks.knowledge, 9)],
  ] as const) {
    for (const bound of [capAt(group, 5), floorAt(group, 1)]) {
      for (const pair of [[bound, member], [member, bound]]) {
        expect(() => build(...pair)).toThrow(/group limit/);
        expect(() => build(sequenceOf(...pair))).toThrow(/group limit/);
      }
    }
  }
  const chosen = choose(hero.skills);
  expect(() => compile(adjustment({ ...base, inputs: [chosen],
    effects: [capAt(checks.knowledge, 5), add(skillBonus(chosen), 9)],
  }))).toThrow(/group limit/);
  expect(() => build(capAt(checks.knowledge, 5), add(stealth, 9))).not.toThrow();
  expect(() => build(capAt(checks.saves, 5), add(checks.saves, 9))).not.toThrow();
});

test("damage limits cannot include separately stored bonuses or penalties", () => {
  for (const limit of [capAt(damageBonus, 5), floorAt(damageBonus, 1)]) {
    for (const change of [add(damageBonus, morale(9)), add(damageBonus, morale(-2)), add(damageBonus, competence(3))]) {
      for (const pair of [[limit, change], [change, limit]]) {
        expect(() => build(...pair)).toThrow(/Damage.*limit cannot include a separately stored/);
        expect(() => build(sequenceOf(...pair))).toThrow(/Damage.*limit cannot include a separately stored/);
      }
    }
  }
  expect(() => build(capAt(damageBonus, 5), add(damageBonus, 9), add(checks.attack, morale(2)))).not.toThrow();
});

for (const [name, operation] of [["set", set], ["multiply", multiply]] as const) {
  test(name + " must explicitly precede a contribution stored in another field", () => {
    for (const [target, change] of [
      [checks.will, add(checks.will, morale(2))],
      [checks.will, add(checks.saves, 2)],
      [checks.will, add(checks.saves, resistance(2))],
      [checks.saves, add(checks.will, 9)],
      [checks.skills, add(stealth, competence(2))],
      [checks.skills, add(checks.knowledge, 2)],
      [stealth, add(checks.skills, 2)],
      [damageBonus, add(damageBonus, morale(-2))],
    ] as const) {
      const effect = operation(target, 2);
      const advice = "sequenceOf with " + name + " first";
      expect(() => build(effect, change)).toThrow(advice);
      expect(() => build(change, effect)).toThrow(advice);
      expect(() => build(sequenceOf(change, effect))).toThrow(name === "set" ? "set cannot overwrite" : "multiply cannot scale");
      expect(() => build(sequenceOf(effect, change))).not.toThrow();
    }
    expect(() => build(operation(checks.will, 3), add(checks.reflex, morale(2)))).not.toThrow();
    expect(() => build(operation(stealth, 3), add(checks.knowledge, 2))).not.toThrow();
  });
}

test("independent group and member assignments and multipliers preserve both fields in either order", () => {
  for (const [group, svAll] of [[set(checks.saves, 3), 3], [multiply(checks.saves, 2), 8]] as const) {
    for (const [member, svWill] of [[set(checks.will, 2), 2], [multiply(checks.will, 2), 10]] as const) {
      for (const pair of [[group, member], [member, group]]) {
        for (const effects of [pair, [sequenceOf(...pair)]]) {
          const h = simulatedHero();
          h.sheet = { svAll: 4, svWill: 5 };
          adjustments(build(...effects))(base.id, { pIsOn: 1 }, { hero: h });
          expect(h.sheet).toEqual({ svAll, svWill });
        }
      }
    }
  }
  expect(() => build(set(checks.skills, 2), multiply(stealth, 3))).not.toThrow();
  expect(() => build(multiply(checks.knowledge, 2), set(checks.skills, 3))).not.toThrow();
});

test("group and member operations still check reads and writes to the same field", () => {
  const all = multiply(checks.saves, 2);
  const will = multiply(checks.will, 2);
  expect(() => build(set(checks.will, 3), will)).toThrow(/assignment conflicts/);
  expect(() => build(set(checks.will, 3), set(checks.saves, bonusOf(checks.will)))).toThrow(/reads Will/);
  expect(() => build(all, multiply(checks.will, bonusOf(checks.saves)))).toThrow(/reads all saves/);
  expect(() => build(will, multiply(checks.saves, bonusOf(checks.will)))).toThrow(/reads Will/);
});

test("only distinct steps of the same sequence establish that set comes first", () => {
  const assign = set(checks.will, 3), group = add(checks.saves, 2);
  const guard = atLeast(1, 1);
  expect(() => build(sequenceOf(when(guard, assign, group), add(stealth, 1)))).toThrow(/set first/);
  expect(() => build(sequenceOf(assign, add(stealth, 1)), sequenceOf(group, add(stealth, 2)))).toThrow(/set first/);
  expect(() => build(sequenceOf(when(guard, assign), group))).not.toThrow();
  expect(() => compile(adjustment({ ...base, effects: [assign],
    grants: [activation({ id: "aBrave", name: "Brave", effects: [group] })],
  }))).toThrow(/Move both effects into one group.*set first/);
});

test("set and multiply affect only the additive field at their sequence step", () => {
  const assign = set(checks.will, 3), raise = add(checks.will, 2);
  function run(...steps: Action[]) {
    const hero = simulatedHero();
    hero.sheet = { svWill: 1, svAll: 0 };
    adjustments(build(sequenceOf(...steps)))(base.id, { pIsOn: 1 }, { hero });
    return hero;
  }
  expect(run(raise, assign).sheet.svWill).toBe(3);
  expect(run(assign, raise).sheet.svWill).toBe(5);
  expect(run(assign, add(checks.saves, 2)).sheet).toEqual({ svWill: 3, svAll: 2 });
  const typed = run(assign, add(checks.will, morale(2)));
  expect(typed.sheet.svWill).toBe(3);
  expect(typed.bonuses.svWill).toEqual({ BonMorale: 2 });
  const double = multiply(checks.will, 2);
  expect(run(raise, double).sheet.svWill).toBe(6);
  expect(run(double, raise).sheet.svWill).toBe(4);
  expect(run(double, add(checks.saves, 2)).sheet).toEqual({ svWill: 2, svAll: 2 });
  const withMorale = run(double, add(checks.will, morale(2)));
  expect(withMorale.sheet.svWill).toBe(2);
  expect(withMorale.bonuses.svWill).toEqual({ BonMorale: 2 });
});

test("a group can reach a field after a read, including in an activation", () => {
  const change = add(checks.skills, 2);
  const read = when(atLeast(bonusOf(stealth), 1), add(checks.will, 1));
  expect(() => build(sequenceOf(change, read))).toThrow(/group bonus reaches Stealth later/);
  expect(() => compile(adjustment({ ...base, effects: [change],
    grants: [activation({ id: "aBonus", name: "Bonus", effects: [read] })],
  }))).toThrow(/group bonus reaches Stealth later/);
});

test("an earlier read sees the bonus before a group contribution", () => {
  const read = add(checks.reflex, bonusOf(checks.will));
  const change = add(checks.saves, 2);
  const h = simulatedHero();
  h.sheet.svWill = 4;
  adjustments(build(sequenceOf(read, change)))(base.id, { pIsOn: 1 }, { hero: h });
  expect(h.sheet.svRef).toBe(4);
  expect(h.sheet.svAll).toBe(2);
  expect(() => build(sequenceOf(change, read))).toThrow(/group bonus/);
  expect(() => build(sequenceOf(title(signed(bonusOf(checks.will))), change))).toThrow(/group bonus/);
});

test("a guard around a sequence reads once, while a new guard in a later step reads again", () => {
  const testWill = below(bonusOf(checks.will), 3);
  const next = add(checks.reflex, 1);
  for (const change of [add(checks.will, morale(2)), add(checks.saves, 2)]) {
    const run = adjustments(build(when(testWill, sequenceOf(change, next))));
    for (const value of [2, 3]) {
      const h = simulatedHero();
      h.sheet.svWill = value;
      run(base.id, { pIsOn: 1 }, { hero: h });
      expect(h.sheet.svRef ?? 0).toBe(value === 2 ? 1 : 0);
    }
    expect(() => build(when(testWill, sequenceOf(change, when(testWill, next)))))
      .toThrow(/additive field|group bonus/);
    expect(() => build(when(testWill, sequenceOf(change, add(checks.reflex, bonusOf(checks.will))))))
      .toThrow(/additive field|group bonus/);
  }
});
