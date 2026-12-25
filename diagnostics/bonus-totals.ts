import {
  add, adjustment, bonusOf, capAt, checks, competence, counter, join, morale,
  pickOf, records, signed, skillBonus, title, totalOf,
} from "type20/pf1";

// Repeat the four checkpoints in docs/bonus-verification.md on a disposable hero.
const stealth = skillBonus(pickOf(records.stealth));
const amount = counter({ min: -10, max: 10, initial: -2 });

export const display = adjustment({
  id: "pT20Totals", name: "Type20 totals",
  effects: [
    add(stealth, 3), capAt(stealth, 2), add(checks.will, 3), capAt(checks.will, 2),
    title(join("Stealth ", signed(bonusOf(stealth)), "/", signed(totalOf(stealth)),
      " Will ", signed(bonusOf(checks.will)), "/", signed(totalOf(checks.will)))),
  ],
});
export const groups = adjustment({
  id: "pT20Groups", name: "Type20 group bonuses",
  effects: [add(checks.skills, 7), add(checks.saves, 9)],
});
export const training = adjustment({
  id: "pT20Train", name: "Type20 competence",
  effects: [add(stealth, competence(5)), add(checks.will, competence(4))],
});
export const spirit = adjustment({
  id: "pT20Spirit", name: "Type20 morale", inputs: [amount],
  effects: [add(checks.will, morale(amount))],
});

export const outputName = "Bonus-Totals";
export default [display, groups, training, spirit];
