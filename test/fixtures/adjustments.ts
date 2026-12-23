import {
  abilityDC, activation, add, adjustment, attackBonus, boostSkills, choose, counter, damageBonus, hero, join, signed, text, title, weaponBonus,
} from "type20/pf1";

const rival = text("Rival");
const bonus = counter({ min: 2, max: 8 });
export const duel = adjustment({
  id: "pDuel", name: "Duel", placement: "conferred", inputs: [rival],
  grants: [activation({
    id: "aDuel", name: "Duel", amount: bonus,
    effects: [
      add(attackBonus, bonus), add(damageBonus, bonus), ...boostSkills(bonus, "bluff", "senseMotive"),
      title(join("Against ", rival, " ", signed(bonus))),
    ],
  })],
});

const weapon = choose(hero.weapons);
const ability = choose(hero.classAbilities);
const amount = counter();
export const tuned = adjustment({
  id: "pTuned", name: "Tuned Weapon", inputs: [weapon, amount], effects: [add(weaponBonus(weapon), amount)],
});
export const focused = adjustment({
  id: "pFocused", name: "Focused Ability", inputs: [ability, amount], effects: [add(abilityDC(ability), amount)],
});
